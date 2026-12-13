export const letters = 'BINGO';
export const cellCount = 25;
export const center = 12;
const axis = [0, 1, 2, 3, 4];
export const patterns = {
  line: [...axis.map(row => axis.map(col => 5 * row + col)),
    ...axis.map(col => axis.map(row => 5 * row + col)),
    axis.map(i => 6 * i), axis.map(i => 4 * (i + 1))],
  corners: [[0, 4, 20, 24]],
  blackout: [Array.from({ length: cellCount }, (_, i) => i)],
};

export function validNumber(value, column) {
  return Number.isInteger(value) && value > column * 15 && value <= column * 15 + 15;
}

export function validCard(values) {
  return Array.isArray(values) && values.length === cellCount && values[center] === 0 &&
    new Set(values).size === cellCount && values.every((value, i) => i === center || validNumber(value, i % 5));
}

export function ball(number) {
  return letters[Math.floor((number - 1) / 15)] + number;
}

function bitCount(bits) {
  let count = 0;
  while (bits) {
    bits &= bits - 1;
    count++;
  }
  return count;
}

export function finishOdds(masks, remaining, draws) {
  if (masks.includes(0) || draws >= remaining) return 1;
  if (draws <= 0) return 0;
  const unions = new Uint32Array(1 << masks.length);
  const coefficients = new Int32Array(cellCount);
  for (let i = 1; i < unions.length; i++) {
    const bit = i & -i;
    unions[i] = unions[i ^ bit] | masks[31 - Math.clz32(bit)];
    coefficients[bitCount(unions[i])] += bitCount(i) % 2 ? 1 : -1;
  }
  let chance = 0;
  let allDrawn = 1;
  for (let i = 1; i <= draws && i < coefficients.length; i++) {
    allDrawn *= (draws - i + 1) / (remaining - i + 1);
    chance += coefficients[i] * allDrawn;
  }
  return Math.min(1, Math.max(0, chance));
}

function firstDraw(requirements, positions) {
  let earliest = 76;
  for (const numbers of requirements) {
    let end = 0;
    for (const number of numbers) end = Math.max(end, positions[number]);
    earliest = Math.min(earliest, end);
  }
  return earliest;
}

function creditWinners(requirements, positions, shares, winners) {
  let earliest = 76;
  let count = 0;
  for (let i = 0; i < requirements.length; i++) {
    const finish = firstDraw(requirements[i], positions);
    if (finish < earliest) {
      earliest = finish;
      count = 0;
    }
    if (finish === earliest) winners[count++] = i;
  }
  if (earliest !== 76) for (let i = 0; i < count; i++) shares[winners[i]] += 1 / count;
}

function firstPlace(requirements, pending, callOrder, complete) {
  const shares = requirements.map(() => 0);
  const positions = new Uint8Array(76).fill(76);
  const winners = new Uint32Array(requirements.length);
  if (complete) {
    callOrder.forEach((number, i) => { positions[number] = i + 1; });
    creditWinners(requirements, positions, shares, winners);
    return shares;
  }

  const trials = 24000;
  let seed = 75931;
  for (let trial = 0; trial < trials; trial++) {
    for (let i = pending.length - 1; i >= 0; i--) {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      const j = Math.floor((seed >>> 0) / 4294967296 * (i + 1));
      [pending[i], pending[j]] = [pending[j], pending[i]];
      positions[pending[i]] = i + 1;
    }
    creditWinners(requirements, positions, shares, winners);
  }
  return shares.map(share => share / trials);
}

export function rankCards(cards, callOrder, pattern, horizon) {
  const called = new Set(callOrder);
  const pending = Array.from({ length: 75 }, (_, i) => i + 1).filter(n => !called.has(n));
  const lines = patterns[pattern];
  const masks = cards.map(card => lines.map(cells => cells.reduce((mask, cell) => {
    const n = card.values[cell];
    return n && !called.has(n) ? mask | (1 << cell) : mask;
  }, 0)));
  const showFirst = callOrder.length > 0 && cards.length > 1;
  const complete = masks.some(card => card.includes(0));
  let firstShares = cards.map(() => 0);
  if (showFirst) {
    const requirements = cards.map(card => lines.map(cells => cells.map(cell => card.values[cell])
      .filter(number => number && (complete || !called.has(number)))));
    firstShares = firstPlace(requirements, pending.slice(), callOrder, complete);
  }
  return cards.map((card, i) => ({ card, needed: Math.min(...masks[i].map(bitCount)),
    finish: finishOdds(masks[i], pending.length, Math.min(horizon, pending.length)), first: firstShares[i] }))
    .sort((a, b) => b.first - a.first || b.finish - a.finish);
}
