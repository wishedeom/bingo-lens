import { rankCards } from './odds.js';

self.onmessage = ({ data }) => {
  const { version, cards, calls, pattern, horizon } = data;
  self.postMessage({ version, ranks: rankCards(cards, calls, pattern, horizon) });
};
