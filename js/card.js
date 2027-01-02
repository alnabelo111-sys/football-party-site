// A match drawn like a scoreboard: the teams, the score (or a question mark) and the cup it was in.
import { rich, bare } from './bank.js';
import { esc } from './text.js';

const small = u => (/^https:\/\/a\.espncdn\.com\/i\//.test(u || '') ? `https://a.espncdn.com/combiner/i?img=${u.slice('https://a.espncdn.com'.length)}&w=96&h=96` : u);
// logos: name -> address, or the two addresses in order
export function matchCard(p, logos, cls = '') {
  const [x, y] = String(p.score).split('–');
  const logo = i => (Array.isArray(logos) ? logos[i] : logos[bare(i ? p.b : p.a)]);
  const team = (n, i) => `<span class="mc-team">${logo(i) ? `<img src="${esc(small(logo(i)))}" alt="" referrerpolicy="no-referrer" decoding="sync" draggable="false">` : ''}<b dir="auto">${esc(bare(n))}</b></span>`;
  return `<div class="match-q ${cls}"><p class="mc-where">${rich(p.where)}</p>
      <div class="mc-row">${team(p.a, 0)}<span class="mc-score">${p.score === '?' ? '<b>?</b>' : `<b>${esc(x)}</b><i>–</i><b>${esc(y)}</b>`}</span>${team(p.b, 1)}</div>
      ${p.ground ? `<p class="mc-ground">على ملعب ${rich(p.ground)}</p>` : ''}</div>`;
}
