import { ball, cellCount, center, letters, patterns, rankCards, validCard, validNumber } from './odds.js';
import { attachScanner } from './scanner.js';

const byId = id => document.getElementById(id);
const storeKey = 'bingo-lens-game-v1';
const formatPercent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 2 });
const sampleCards = [
  [2, 17, 31, 47, 61, 6, 22, 35, 50, 64, 8, 24, 0, 54, 69, 12, 27, 41, 57, 72, 15, 30, 44, 59, 75],
  [1, 16, 33, 46, 62, 5, 19, 36, 49, 65, 9, 23, 0, 52, 68, 11, 26, 40, 56, 71, 14, 29, 45, 60, 74],
];

function loadGame() {
  const game = { cards: [], calls: [], pattern: 'line', horizon: 10 };
  try {
    const saved = JSON.parse(localStorage.getItem(storeKey));
    if (!saved) return game;
    if (Array.isArray(saved.cards)) {
      game.cards = saved.cards.filter(card => card && typeof card.id === 'string' &&
        typeof card.name === 'string' && validCard(card.values));
    }
    if (Array.isArray(saved.calls)) {
      game.calls = [...new Set(saved.calls.filter(n => Number.isInteger(n) && n >= 1 && n <= 75))];
    }
    if (Object.hasOwn(patterns, saved.pattern)) game.pattern = saved.pattern;
    if (Number.isInteger(saved.horizon) && saved.horizon >= 1 && saved.horizon <= 75) game.horizon = saved.horizon;
  } catch { /* Keep a usable session when browser storage is unavailable. */ }
  return game;
}

const game = loadGame();
const callButtons = new Map();
const patternPicker = byId('pattern');
const horizonPicker = byId('horizon');
const rankedCards = byId('ranks');
const rankStatus = byId('rank-status');
const cardDialog = byId('card-dialog');
const callsDialog = byId('calls-dialog');
const editorGrid = byId('editor-grid');
let editorCard = null;
let editorFromPhoto = false;
let rankWorker;
let version = 0;
let rankTimer;

function el(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function appendLetters(container) {
  for (const letter of letters) container.append(el('span', 'column-letter', letter));
}

function update() {
  try {
    localStorage.setItem(storeKey, JSON.stringify(game));
  } catch { /* This game remains usable in memory. */ }
  renderControls();
  scheduleRanking();
}

function renderControls() {
  const called = new Set(game.calls);
  const remaining = 75 - called.size;
  const summary = `${called.size} of 75 called${called.size ? ` · Last ${ball(game.calls.at(-1))}` : ''}`;
  byId('call-summary').textContent = summary;
  byId('dialog-call-summary').textContent = `${summary}. Tap a ball to mark or remove it.`;
  byId('undo').disabled = called.size === 0;
  byId('reset').disabled = called.size === 0;
  for (const [number, button] of callButtons) button.setAttribute('aria-pressed', String(called.has(number)));
  patternPicker.value = game.pattern;
  const draws = Math.min(game.horizon, remaining);
  const choices = [...new Set([1, 5, 10, 20, 30, 50, draws].filter(n => n > 0 && n < remaining))]
    .sort((a, b) => a - b);
  horizonPicker.replaceChildren(...choices.map(n => new Option(n === 1 ? 'Next call' : `Next ${n} calls`, n)),
    new Option(remaining ? `All ${remaining} remaining` : 'Draw complete', remaining));
  horizonPicker.value = draws;
  horizonPicker.disabled = remaining === 0;
}

function scheduleRanking() {
  const requestVersion = ++version;
  clearTimeout(rankTimer);
  byId('empty').hidden = game.cards.length > 0;
  rankStatus.hidden = game.cards.length === 0;
  if (!game.cards.length) {
    rankedCards.replaceChildren();
    return;
  }
  rankStatus.textContent = 'Calculating odds…';
  rankTimer = setTimeout(() => {
    if (rankWorker === undefined) {
      try {
        rankWorker = new Worker('./rank-worker.js', { type: 'module' });
        rankWorker.onmessage = ({ data }) => { if (data.version === version) renderRankings(data.ranks); };
        rankWorker.onerror = () => {
          rankWorker.terminate();
          rankWorker = null;
          scheduleRanking();
        };
      } catch { rankWorker = null; }
    }
    if (rankWorker) rankWorker.postMessage({ version: requestVersion, ...game });
    else renderRankings(rankCards(game.cards, game.calls, game.pattern, game.horizon));
  }, 55);
}

function metric(label, value) {
  const item = el('div', 'metric');
  let percent = formatPercent.format(value);
  if (value > 0 && value < 0.0001) percent = `<${formatPercent.format(0.0001)}`;
  else if (value < 1 && value > 0.9999) percent = `>${formatPercent.format(0.9999)}`;
  item.append(el('span', 'metric-label', label), el('strong', 'metric-value', percent));
  return item;
}

function renderRankings(ranks) {
  const called = new Set(game.calls);
  const compare = called.size > 0 && ranks.length > 1;
  const lead = compare && ranks[0].first - ranks[1].first >= 0.01;
  rankStatus.textContent = compare ? 'Ranked by first-place odds among your saved cards. Same-call ties split evenly.'
    : called.size === 0 ? 'Before any calls, standard cards have equal finish odds.' : 'Finish odds are per card.';
  rankedCards.replaceChildren(...ranks.map(({ card, needed, finish, first }, i) => {
    const isLeader = i === 0 && lead;
    const article = el('article', `panel rank-card${isLeader ? ' lead' : ''}`);
    if (isLeader) article.append(el('span', 'leader-label', needed === 0 ? 'First to bingo' : 'Estimated leader'));
    const header = el('header');
    const name = el('div');
    name.append(el('h3', 'card-name', card.name), el('p', 'muted card-status', needed === 0
      ? 'Bingo! Pattern complete' : `${needed} ${needed === 1 ? 'number' : 'numbers'} from bingo`));
    const edit = el('button', 'button soft', 'Edit');
    edit.setAttribute('aria-label', `Edit ${card.name}`);
    edit.onclick = () => openEditor(card);
    header.append(name, edit);
    const metrics = el('div', 'metrics');
    if (compare) metrics.append(metric('First place', first));
    metrics.append(metric('Finish odds', finish));
    const grid = el('div', 'number-grid');
    appendLetters(grid);
    for (const number of card.values) {
      const hit = number === 0 || called.has(number);
      const tile = el('span', `tile${hit ? ' hit' : ''}`, number || 'FREE');
      if (number) tile.setAttribute('aria-label', `${ball(number)}${hit ? ', called' : ''}`);
      grid.append(tile);
    }
    article.append(header, metrics, grid);
    return article;
  }));
}

function nextName() {
  const taken = new Set(game.cards.map(card => card.name));
  let number = 1;
  while (taken.has(`Card ${number}`)) number++;
  return `Card ${number}`;
}

function newId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function openEditor(card, scanned) {
  editorCard = card;
  editorFromPhoto = Boolean(scanned);
  byId('edit-title').textContent = card ? 'Edit card' : scanned ? 'Verify your scan' : 'Add a card';
  byId('card-name').value = card?.name ?? nextName();
  byId('delete').hidden = !card;
  byId('adjust').hidden = !scanned;
  const values = card?.values ?? scanned ?? [];
  const text = scanned ? `${scanned.filter(Boolean).length} of 24 numbers read. Check each value before saving.`
    : 'Fill in the printed numbers using the BINGO columns.';
  const status = byId('editor-status');
  status.textContent = text;
  status.classList.remove('error');
  editorGrid.replaceChildren();
  appendLetters(editorGrid);
  for (let cell = 0; cell < cellCount; cell++) {
    if (cell === center) {
      editorGrid.append(el('span', 'tile hit', 'FREE'));
      continue;
    }
    const field = el('input', `field cell-input${scanned && !values[cell] ? ' missing' : ''}`);
    field.setAttribute('aria-label', `Column ${letters[cell % 5]}, row ${Math.floor(cell / 5) + 1}`);
    field.inputMode = 'numeric';
    field.maxLength = 2;
    field.autocomplete = 'off';
    field.dataset.cell = cell;
    field.value = values[cell] || '';
    field.placeholder = '–';
    field.addEventListener('focus', () => field.select());
    field.addEventListener('input', () => field.removeAttribute('aria-invalid'));
    editorGrid.append(field);
  }
  cardDialog.showModal();
}

function editorError(field, message) {
  field.setAttribute('aria-invalid', 'true');
  field.focus();
  byId('editor-status').textContent = message;
  byId('editor-status').classList.add('error');
}

byId('card-form').addEventListener('submit', event => {
  event.preventDefault();
  const values = Array(cellCount).fill(0);
  const used = new Set();
  for (const field of editorGrid.querySelectorAll('input')) {
    const cell = Number(field.dataset.cell);
    const column = cell % 5;
    const number = /^\d{1,2}$/.test(field.value.trim()) ? Number(field.value) : 0;
    if (!validNumber(number, column)) {
      editorError(field, `Enter a number from ${15 * column + 1} to ${15 * (column + 1)} in column ${letters[column]}.`);
      return;
    }
    if (used.has(number)) {
      editorError(field, `Use ${number} only once per card.`);
      return;
    }
    used.add(number);
    values[cell] = number;
  }
  const card = { id: editorCard?.id ?? newId(), name: byId('card-name').value.trim() || nextName(), values };
  const index = game.cards.findIndex(entry => entry.id === card.id);
  if (index === -1) game.cards.push(card);
  else game.cards[index] = card;
  cardDialog.close();
  if (editorFromPhoto) scanner.discard();
  update();
});

byId('manual').onclick = () => openEditor(null);
byId('delete').onclick = () => {
  if (!editorCard || !window.confirm(`Delete ${editorCard.name}?`)) return;
  game.cards = game.cards.filter(card => card.id !== editorCard.id);
  cardDialog.close();
  update();
};
byId('adjust').onclick = () => {
  cardDialog.close();
  scanner.reopen();
};
byId('samples').onclick = () => {
  sampleCards.forEach((values, i) => game.cards.push({ id: newId(), name: `Sample ${i ? 'B' : 'A'}`, values }));
  update();
};

const ballGrid = byId('ball-grid');
appendLetters(ballGrid);
for (let row = 1; row <= 15; row++) {
  for (let column = 0; column < 5; column++) {
    const number = row + column * 15;
    const button = el('button', 'ball', number);
    button.setAttribute('aria-label', ball(number));
    button.onclick = () => {
      const position = game.calls.indexOf(number);
      if (position < 0) game.calls.push(number);
      else game.calls.splice(position, 1);
      update();
    };
    callButtons.set(number, button);
    ballGrid.append(button);
  }
}

byId('log-calls').onclick = () => callsDialog.showModal();
byId('undo').onclick = () => { game.calls.pop(); update(); };
byId('reset').onclick = () => {
  if (!window.confirm('Clear the called numbers for a new round?')) return;
  game.calls = [];
  update();
};
patternPicker.onchange = () => { game.pattern = patternPicker.value; update(); };
horizonPicker.onchange = () => { game.horizon = Number(horizonPicker.value); update(); };
byId('help').onclick = () => byId('help-dialog').showModal();
for (const button of document.querySelectorAll('dialog .close, dialog .close-action')) {
  button.onclick = () => button.closest('dialog').close();
}

const scanner = attachScanner(values => openEditor(null, values));
let installPrompt;
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event;
  byId('install').hidden = false;
});
byId('install').onclick = async () => {
  if (!installPrompt) return;
  await installPrompt.prompt();
  installPrompt = null;
  byId('install').hidden = true;
};
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
renderControls();
scheduleRanking();
