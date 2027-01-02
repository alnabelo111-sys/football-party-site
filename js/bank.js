// The question bank: football events (goals, scores, champions, dates, records, Arab football, general knowledge),
// made from real results by scripts/build-bank.mjs. Pure: no DOM, no network.
//   a question = { key, game, fame, text, right, wrong: [], about }
//   text: {braces} hold names, scores and seasons, which are written left to right. A question about a match has parts:
//   where|team|score|team|whose ground (or empty)|question
import { esc } from './text.js';

export const EVENT_TYPES = ['know', 'scorer', 'champ', 'score', 'when', 'record', 'arab'];

export function openBank(raw) {
  if (!raw?.q) return null;
  const logos = Object.fromEntries(Object.entries(raw.logos).map(([n, u]) => [n, /^https?:/.test(u) ? u : 'https://a.espncdn.com/i/teamlogos/' + u]));
  const by = Object.fromEntries(raw.games.map(g => [g, []]));
  for (const [g, fame, text, right, wrong, about] of raw.q) {
    const game = raw.games[g];
    by[game].push({ key: keyOf(text), game, fame, text, right: raw.names[right], wrong: wrong.map(i => raw.names[i]), about: 'e' + about });
  }
  return { by, logos, lists: raw.lists, events: raw.events };
}
function keyOf(s) { let h = 0x811c9dc5, k = 5381; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h = Math.imul(h ^ c, 0x01000193); k = (Math.imul(k, 33) + c) | 0; } return (h >>> 0).toString(36) + ((k >>> 0) % 1296).toString(36); }

// ---------- words ----------
export const rich = s => esc(s).replace(/\{([^}]*)\}/g, '<b dir="ltr">$1</b>');
export const bare = s => String(s).replace(/[{}]/g, '');
export function partsOf(text) {
  const p = text.split('|');
  return p.length === 6 ? { where: p[0], a: p[1], score: p[2], b: p[3], ground: p[4], ask: p[5] } : { ask: text };
}
// one plain sentence, for pages, sharing and screen readers
export function plain(text) {
  const p = partsOf(text);
  if (!p.a) return bare(p.ask);
  return bare(`${p.where}: ${p.a} ${p.score === '?' ? 'ضد' : p.score} ${p.b}${p.ground ? ` على ملعب ${p.ground}` : ''}. ${p.ask}`);
}
