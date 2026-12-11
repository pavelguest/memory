import "./style.css";
import { PAIRS } from "./pairs.js";

const CARD_COUNTS = [16, 24, 36, 48];
const DEFAULT_CARD_COUNT = 16;
const FLIP_BACK_DELAY = 900;
const RESULT_DELAY = 550;
const MAX_CARD_SIZE = 120;
const MIN_CARD_SIZE = 24;

const appEl = document.getElementById("app");
const timeEl = document.getElementById("time");
const pairsEl = document.getElementById("pairs");
const boardAreaEl = document.getElementById("board-area");
const boardEl = document.getElementById("board");
const startScreenEl = document.getElementById("start-screen");
const countOptionsEl = document.getElementById("count-options");
const startButtonEl = document.getElementById("start-button");
const pauseButtonEl = document.getElementById("pause-button");
const pauseScreenEl = document.getElementById("pause-screen");
const pauseTimeEl = document.getElementById("pause-time");
const pausePairsEl = document.getElementById("pause-pairs");
const pauseResumeEl = document.getElementById("pause-resume");
const pauseRestartEl = document.getElementById("pause-restart");
const pauseChangeEl = document.getElementById("pause-change");
const resultScreenEl = document.getElementById("result-screen");
const resultTimeEl = document.getElementById("result-time");
const resultMetaEl = document.getElementById("result-meta");
const resultRestartEl = document.getElementById("result-restart");
const resultChangeEl = document.getElementById("result-change");

const state = {
  cards: [],
  firstCard: null,
  matchedPairs: 0,
  totalPairs: DEFAULT_CARD_COUNT / 2,
  moves: 0,
  selectedCount: DEFAULT_CARD_COUNT,
  active: false,
  paused: false,
  lock: false,
  gameId: 0,
  elapsedMs: 0,
  lastTick: 0,
  timerId: null,
  flipTimeoutId: null,
  resultTimeoutId: null,
};

let layoutRafId = null;

function plural(value, one, few, many) {
  const mod10 = value % 10;
  const mod100 = value % 100;

  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function formatTime(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function updateTimeDisplay() {
  timeEl.textContent = formatTime(state.elapsedMs);
}

function updatePairsDisplay() {
  pairsEl.textContent = `${state.matchedPairs} / ${state.totalPairs}`;
}

function shuffle(items) {
  const result = [...items];

  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }

  return result;
}

function buildDeck(cardCount) {
  const pairCount = cardCount / 2;
  const selectedPairs = shuffle(PAIRS).slice(0, pairCount);
  const deck = [];

  for (const pair of selectedPairs) {
    deck.push({ pair, matched: false, flipped: false, el: null });
    deck.push({ pair, matched: false, flipped: false, el: null });
  }

  return shuffle(deck);
}

function createCountOptions() {
  for (const count of CARD_COUNTS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "count-option";
    button.dataset.count = String(count);
    button.setAttribute("role", "radio");
    button.setAttribute("aria-checked", "false");

    const value = document.createElement("span");
    value.className = "count-value";
    value.textContent = String(count);

    const label = document.createElement("span");
    label.className = "count-pairs";
    label.textContent = `${count / 2} пар`;

    button.append(value, label);
    button.addEventListener("click", () => selectCount(count));
    countOptionsEl.appendChild(button);
  }
}

function selectCount(count) {
  state.selectedCount = count;
  state.totalPairs = count / 2;

  for (const button of countOptionsEl.children) {
    const selected = Number(button.dataset.count) === count;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-checked", selected ? "true" : "false");
  }

  updatePairsDisplay();
}

function preloadImages() {
  for (const pair of PAIRS) {
    const image = new Image();
    image.src = pair.image;
  }
}

function showOverlay(overlay, focusTarget) {
  overlay.classList.remove("hidden");
  overlay.setAttribute("aria-hidden", "false");
  appEl.inert = true;

  if (focusTarget) {
    requestAnimationFrame(() => focusTarget.focus({ preventScroll: true }));
  }
}

function hideOverlay(overlay) {
  overlay.classList.add("hidden");
  overlay.setAttribute("aria-hidden", "true");
  appEl.inert = false;
}

function clearPendingActions() {
  if (state.flipTimeoutId !== null) {
    clearTimeout(state.flipTimeoutId);
    state.flipTimeoutId = null;
  }

  if (state.resultTimeoutId !== null) {
    clearTimeout(state.resultTimeoutId);
    state.resultTimeoutId = null;
  }

  state.lock = false;
}

function startGame(cardCount) {
  clearPendingActions();
  state.gameId += 1;
  state.selectedCount = cardCount;
  state.cards = buildDeck(cardCount);
  state.firstCard = null;
  state.matchedPairs = 0;
  state.totalPairs = cardCount / 2;
  state.moves = 0;
  state.elapsedMs = 0;
  state.active = true;
  state.paused = false;

  hideOverlay(startScreenEl);
  hideOverlay(resultScreenEl);
  hideOverlay(pauseScreenEl);
  renderBoard();
  selectCount(cardCount);
  updateTimeDisplay();

  state.lastTick = performance.now();
  startTimer();

  requestAnimationFrame(() => {
    layoutBoard();
  });
}

function renderBoard() {
  boardEl.replaceChildren();

  const fragment = document.createDocumentFragment();

  state.cards.forEach((card, index) => {
    const position = index + 1;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "card";
    button.setAttribute("aria-label", `Закрытая карта ${position}`);
    button.setAttribute("aria-pressed", "false");

    const inner = document.createElement("span");
    inner.className = "card-inner";

    const back = document.createElement("span");
    back.className = "card-face card-back";
    back.setAttribute("aria-hidden", "true");

    const front = document.createElement("span");
    front.className = "card-face card-front";

    const image = document.createElement("img");
    image.src = card.pair.image;
    image.alt = "";
    image.draggable = false;

    front.appendChild(image);
    inner.append(back, front);
    button.appendChild(inner);
    button.addEventListener("click", () => handleCardClick(card));

    card.el = button;
    card.position = position;
    fragment.appendChild(button);
  });

  boardEl.appendChild(fragment);
}

function flipCard(card, flipped) {
  card.flipped = flipped;
  card.el.classList.toggle("flipped", flipped);
  card.el.setAttribute("aria-pressed", flipped ? "true" : "false");
  card.el.setAttribute(
    "aria-label",
    flipped
      ? `Карта ${card.position}: ${card.pair.name}`
      : `Закрытая карта ${card.position}`,
  );
}

function handleCardClick(card) {
  if (
    !state.active ||
    state.paused ||
    state.lock ||
    card.matched ||
    card.flipped
  ) {
    return;
  }

  flipCard(card, true);

  if (!state.firstCard) {
    state.firstCard = card;
    return;
  }

  const firstCard = state.firstCard;
  state.firstCard = null;
  state.moves += 1;

  if (firstCard.pair.id === card.pair.id) {
    firstCard.matched = true;
    card.matched = true;
    firstCard.el.classList.add("matched");
    card.el.classList.add("matched");
    firstCard.el.disabled = true;
    card.el.disabled = true;
    state.matchedPairs += 1;
    updatePairsDisplay();

    if (state.matchedPairs === state.totalPairs) {
      finishGame();
    }

    return;
  }

  state.lock = true;

  const gameId = state.gameId;
  state.flipTimeoutId = window.setTimeout(() => {
    state.flipTimeoutId = null;

    if (gameId !== state.gameId) return;

    flipCard(firstCard, false);
    flipCard(card, false);
    state.lock = false;
  }, FLIP_BACK_DELAY);
}

function startTimer() {
  stopTimer();
  state.lastTick = performance.now();

  state.timerId = window.setInterval(() => {
    if (!state.active) return;

    const now = performance.now();

    if (!document.hidden) {
      state.elapsedMs += Math.min(now - state.lastTick, 1000);
    }

    state.lastTick = now;
    updateTimeDisplay();
  }, 200);
}

function stopTimer() {
  if (state.timerId !== null) {
    window.clearInterval(state.timerId);
    state.timerId = null;
  }
}

function pauseGame() {
  if (!state.active || state.paused || state.cards.length === 0) return;

  const now = performance.now();

  if (!document.hidden) {
    state.elapsedMs += Math.min(now - state.lastTick, 1000);
  }

  state.lastTick = now;
  state.paused = true;
  stopTimer();
  updateTimeDisplay();

  pauseTimeEl.textContent = formatTime(state.elapsedMs);
  pausePairsEl.textContent = `${state.matchedPairs} / ${state.totalPairs}`;
  showOverlay(pauseScreenEl, pauseResumeEl);
}

function resumeGame() {
  if (!state.paused) return;

  state.paused = false;
  hideOverlay(pauseScreenEl);
  startTimer();
}

function finishGame() {
  const now = performance.now();

  if (!document.hidden) {
    state.elapsedMs += Math.min(now - state.lastTick, 1000);
  }

  state.lastTick = now;
  state.active = false;
  stopTimer();
  updateTimeDisplay();

  const gameId = state.gameId;
  state.resultTimeoutId = window.setTimeout(() => {
    state.resultTimeoutId = null;

    if (gameId !== state.gameId) return;

    resultTimeEl.textContent = formatTime(state.elapsedMs);
    resultMetaEl.textContent = `${state.totalPairs} ${plural(
      state.totalPairs,
      "пара",
      "пары",
      "пар",
    )} · ${state.moves} ${plural(state.moves, "ход", "хода", "ходов")}`;
    showOverlay(resultScreenEl, resultRestartEl);
  }, RESULT_DELAY);
}

function layoutBoard() {
  const cardCount = state.cards.length;

  if (!cardCount) return;

  const areaRect = boardAreaEl.getBoundingClientRect();
  const width = Math.max(0, areaRect.width - 8);
  const height = Math.max(0, areaRect.height - 14);

  if (width < MIN_CARD_SIZE || height < MIN_CARD_SIZE) return;

  const areaRatio = width / height;
  let best = null;

  for (let cols = 1; cols <= cardCount; cols++) {
    if (cardCount % cols !== 0) continue;

    const rows = cardCount / cols;
    let gap = 8;
    let size = Math.min(
      (width - gap * (cols - 1)) / cols,
      (height - gap * (rows - 1)) / rows,
      MAX_CARD_SIZE,
    );

    if (size < 50) {
      gap = 6;
      size = Math.min(
        (width - gap * (cols - 1)) / cols,
        (height - gap * (rows - 1)) / rows,
        MAX_CARD_SIZE,
      );
    }

    if (size < 36) {
      gap = 4;
      size = Math.min(
        (width - gap * (cols - 1)) / cols,
        (height - gap * (rows - 1)) / rows,
        MAX_CARD_SIZE,
      );
    }

    const ratioPenalty = Math.abs(Math.log(cols / rows / areaRatio));

    if (
      !best ||
      size > best.size + 0.5 ||
      (Math.abs(size - best.size) <= 0.5 && ratioPenalty < best.ratioPenalty)
    ) {
      best = { cols, rows, gap, size, ratioPenalty };
    }
  }

  if (!best) return;

  const size = Math.max(1, Math.floor(best.size));

  boardEl.style.setProperty("--card-size", `${size}px`);
  boardEl.style.gridTemplateColumns = `repeat(${best.cols}, ${size}px)`;
  boardEl.style.gridAutoRows = `${size}px`;
  boardEl.style.gap = `${best.gap}px`;
}

function scheduleLayout() {
  if (layoutRafId !== null) return;

  layoutRafId = requestAnimationFrame(() => {
    layoutRafId = null;
    layoutBoard();
  });
}

function openStartScreen() {
  state.gameId += 1;
  state.active = false;
  state.paused = false;
  state.matchedPairs = 0;
  state.totalPairs = state.selectedCount / 2;
  state.firstCard = null;
  state.elapsedMs = 0;
  stopTimer();
  clearPendingActions();
  selectCount(state.selectedCount);
  updateTimeDisplay();
  hideOverlay(pauseScreenEl);
  hideOverlay(resultScreenEl);
  showOverlay(startScreenEl, startButtonEl);
}

createCountOptions();
preloadImages();
selectCount(DEFAULT_CARD_COUNT);
updateTimeDisplay();

document.documentElement.classList.remove("app-loading");
showOverlay(startScreenEl);

startButtonEl.addEventListener("click", () => {
  startGame(state.selectedCount);
});

pauseButtonEl.addEventListener("click", pauseGame);
pauseResumeEl.addEventListener("click", resumeGame);
pauseRestartEl.addEventListener("click", () => {
  startGame(state.selectedCount);
});
pauseChangeEl.addEventListener("click", openStartScreen);

resultRestartEl.addEventListener("click", () => {
  startGame(state.selectedCount);
});

resultChangeEl.addEventListener("click", openStartScreen);

window.addEventListener("resize", scheduleLayout);
window.addEventListener("orientationchange", () => {
  window.setTimeout(scheduleLayout, 100);
});

document.addEventListener("visibilitychange", () => {
  state.lastTick = performance.now();
  scheduleLayout();
});

if ("ResizeObserver" in window) {
  const resizeObserver = new ResizeObserver(scheduleLayout);
  resizeObserver.observe(boardAreaEl);
}
