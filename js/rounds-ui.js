// How a question looks: the clue, the choices, the answer and the photo credits. The same drawing is used in the
// rooms, on the stream screen, in the daily challenge and in the solo games.
import { CAREER_SPAN, CLEAR_SPAN, TILES } from './questions.js';
import { kitSVG } from './icons.js';
import { esc, ar, clean, icon } from './ui.js';
import { matchCard } from './card.js';
import { EVENT_TYPES, rich, partsOf } from './bank.js';

// crests and flags in the size they are shown (the originals are 500px)
export const small = (url, px) => /^https:\/\/a\.espncdn\.com\/i\//.test(url || '') ? `https://a.espncdn.com/combiner/i?img=${url.slice('https://a.espncdn.com'.length)}&w=${px}&h=${px}` : url;
const crestImg = (url, px = 96, cls = 'crest') => `<img class="${cls}" src="${esc(small(url, px))}" alt="" referrerpolicy="no-referrer" decoding="sync" draggable="false">`;
export const clubBadge = (c, px = 96) => c.logo ? crestImg(c.logo, px) : `<span class="kit-mini">${kitSVG(c.colours || ['#8A94A6', '#D9DEE7'])}</span>`;
const face = (src, cls = '') => `<img class="${cls}" src="${esc(src)}" alt="" decoding="sync" draggable="false">`;
const en = s => `<b dir="ltr">${esc(s)}</b>`;

// how wide a text is, in em (a little more than the real width). The style sheet makes a name smaller when its longest
// word does not fit its button or card, instead of cutting it or pushing the page wider
const textWidth = s => [...String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '')].reduce((n, ch) => n + (/[mw]/i.test(ch) ? .98 : /[iljtfrI.' ]/.test(ch) ? .43 : /[A-ZØ]/.test(ch) ? .77 : .67), 0);
const wordWidth = s => Math.max(...String(s).split(/[\s-]+/).map(textWidth));
// the same for a name that has two lines at most: "Paris Saint- / Germain"
const twoLineWidth = s => { const w = String(s).match(/[^\s-]+[\s-]*/g) || ['']; return Math.min(...w.map((_, i) => Math.max(textWidth(w.slice(0, i + 1).join('').trim()), textWidth(w.slice(i + 1).join('').trim())))); };
// "Z. Ibrahimović" on a small picture, as in a line-up. Korean names ("Son Heung-min") start with the family name: left alone
const lineupName = s => (textWidth(s) > 7.4 && !/-[a-z]/.test(s) ? s.replace(/^(\p{L})\S*\s+(?=\S)/u, '$1. ') : s);
const photoTag = s => { const t = lineupName(String(s)); return `<small dir="ltr" style="--w:${textWidth(t).toFixed(1)}">${esc(t)}</small>`; };
const nameTag = (s, width = wordWidth) => `<small dir="ltr" style="--w:${width(s).toFixed(1)}">${esc(s)}</small>`;

export const isEvent = rd => EVENT_TYPES.includes(rd.k);
export function question(rd) {
  if (isEvent(rd)) return rich(partsOf(rd.text).ask);
  switch (rd.k) {
    case 'photo': return 'مين هذا اللاعب؟';
    case 'crest': return 'شعار أي نادي؟';
    case 'ground': return 'ملعب أي نادي؟';
    case 'career': return 'مسيرة مين هذي؟';
    case 'guess': return 'مين أنا؟';
    case 'grid': return 'مين لعب للناديين؟';
    case 'missing': return 'أي نادي ناقص من مسيرته؟';
    case 'odd': return rd.club ? `مين فيهم ما لعب في ${en(rd.club.name)}؟` : 'مين فيهم ما لعب للنادي؟';
    case 'flag': return 'من أي بلد؟';
    case 'older': return 'مين فيهم انولد أول؟';
    case 'story': return 'أي ماتش هذا؟';
    default: return 'مين قال هالجملة؟';
  }
}

// Clues that open little by little follow the room's clock: "elapsed" is how long the question has been open, so a
// redraw (or a phone that joined late) shows the same moment, never the whole picture. Clues marked data-at are
// switched on by tickClues().
export function clueHTML(rd, revealed, elapsed = 0) {
  if (isEvent(rd)) { // a match gets its scoreboard (with the score once the answer is out); other questions stand alone
    const p = partsOf(rd.text);
    return p.a ? matchCard(revealed && p.score === '?' && rd.rv ? { ...p, score: rd.rv.name } : p, rd.tl || []) : '';
  }
  const from = `--from:${-Math.round(Math.max(0, elapsed))}ms`;
  if (rd.k === 'photo') {
    return `<figure class="clear-photo ${revealed ? 'done' : ''}" style="--span:${Math.round(rd.ms * CLEAR_SPAN)}ms;${from}">${face(rd.img)}</figure>`;
  }
  if (rd.k === 'crest') {
    const step = (rd.ms * CLEAR_SPAN) / (TILES - 1);
    return `<div class="hidden-crest ${revealed ? 'done' : ''}" style="${from}">${crestImg(rd.logo, 300, 'big-crest')}<span class="tiles" aria-hidden="true">${Array.from({ length: TILES }, (_, i) => `<i style="--d:${Math.round(rd.order.indexOf(i) * step)}ms"></i>`).join('')}</span></div>`;
  }
  if (rd.k === 'ground') return `<figure class="ground-photo">${face(rd.img)}${revealed && rd.rv?.ground ? `<figcaption dir="ltr">${esc(rd.rv.ground)}</figcaption>` : ''}</figure>`;
  if (rd.k === 'grid') {
    const b = rd.board;
    const filled = new Map(b.filled.map(f => [f.r + ':' + f.c, f]));
    const cell = (i, j) => {
      const f = filled.get(i + ':' + j);
      const target = rd.cell[0] === i && rd.cell[1] === j;
      if (f) return `<span class="g-cell done">${face(f.img)}${photoTag(f.name)}</span>`;
      if (target && revealed) return `<span class="g-cell target done">${face(rd.rv.img)}${photoTag(rd.rv.name)}</span>`;
      return `<span class="g-cell ${target ? 'target' : ''}">${target ? '?' : ''}</span>`;
    };
    return `<div class="g-board" style="--cols:${b.cols.length}"><span class="g-corner">${icon('grid')}</span>
      ${b.cols.map(c => `<span class="g-h">${clubBadge(c)}${nameTag(c.name, twoLineWidth)}</span>`).join('')}
      ${b.rows.map((r, i) => `<span class="g-h row">${clubBadge(r)}${nameTag(r.name, twoLineWidth)}</span>${b.cols.map((_, j) => cell(i, j)).join('')}`).join('')}</div>
      <p class="g-ask">لعب في ${en(b.rows[rd.cell[0]].name)} و ${en(b.cols[rd.cell[1]].name)}</p>`;
  }
  if (rd.k === 'guess') {
    return `<ol class="clues">${rd.clues.map((c, i) => `<li ${revealed ? '' : `data-at="${rd.clueAt[i]}"`} class="${revealed || elapsed >= rd.clueAt[i] ? 'on' : ''}"><span class="n">${ar(i + 1)}</span>${esc(c)}</li>`).join('')}</ol>`;
  }
  if (rd.k === 'career') {
    const step = (rd.ms * CAREER_SPAN) / Math.max(1, rd.clubs.length - 1);
    return `<ol class="path">${rd.clubs.map((c, i) => `<li ${revealed ? '' : `data-at="${Math.round(i * step)}"`} class="${revealed || elapsed >= Math.round(i * step) ? 'on' : ''}"><span class="pc">${clubBadge(c)}</span>${nameTag(c.name)}</li>`).join('')}</ol>`;
  }
  if (rd.k === 'missing') {
    return `<div class="who">${face(rd.player.img)}${en(rd.player.name)}</div>
      <ol class="path">${rd.clubs.map((c, i) => (i === rd.hole
        ? `<li class="on hole ${revealed ? 'found' : ''}"><span class="pc">${revealed && rd.rv?.club ? clubBadge(rd.rv.club) : '<b class="q">?</b>'}</span>${revealed ? nameTag(rd.rv?.name) : '<small>&nbsp;</small>'}</li>`
        : `<li class="on"><span class="pc">${clubBadge(c)}</span>${nameTag(c.name)}</li>`)).join('')}</ol>`;
  }
  if (rd.k === 'odd') return `<div class="about-club">${clubBadge(rd.club, 160)}</div>`;
  if (rd.k === 'flag') return `<div class="who big">${face(rd.player.img)}${en(rd.player.name)}</div>`;
  if (rd.k === 'older') return '';
  if (rd.k === 'story') return `<blockquote class="story-card">${icon('story', 'ic qmark')}<p>${esc(rd.text)}</p>${revealed && rd.rv?.score ? `<b class="score" dir="ltr">${esc(rd.rv.score)}</b>` : ''}</blockquote>`;
  return `<blockquote class="story-card quote">${icon('quote', 'ic qmark')}<p>${esc(rd.text)}</p></blockquote>`;
}
export function tickClues(root, elapsed) { root.querySelectorAll('[data-at]').forEach(el => el.classList.toggle('on', elapsed >= +el.dataset.at)); }

// "Portugal vs France · Euro 2016 final": the teams, and the cup under them
const optText = (rd, o) => { const [teams, cup] = rd.k === 'story' ? o.split(' · ') : [o]; return esc(teams) + (cup ? `<i class="cup">${esc(cup)}</i>` : ''); };

// m: { stage, mine, last: { picks }, removed: [] }. Big face cards when the faces are the question itself.
export function optionsHTML(rd, m, interactive) {
  const revealed = m.stage === 'reveal';
  const total = revealed ? (m.last?.picks || []).reduce((a, b) => a + b, 0) : 0;
  const pics = rd.optImg?.length === rd.opts.length, logos = rd.optLogo?.length === rd.opts.length;
  const kind = pics ? (rd.k === 'odd' || rd.k === 'older' ? 'with-pics faces' : 'with-pics') : logos ? 'with-logos' : '';
  return `<div class="options ${kind} n${rd.opts.length}">${rd.opts.map((o, i) => {
    const gone = m.removed?.includes(i);
    const cls = revealed ? (i === rd.ans ? 'right' : (m.mine === i ? 'wrong' : 'dim')) : gone ? 'gone' : '';
    const n = revealed ? m.last?.picks?.[i] || 0 : 0;
    const year = revealed && rd.rv?.years?.[i];
    return `<button class="opt ${cls}" type="button" ${interactive && !gone ? `data-answer="${i}"` : ''} aria-pressed="${m.mine === i}" ${!interactive || m.mine != null || revealed || gone ? 'disabled' : ''}>
      ${revealed && i === rd.ans && isEvent(rd) && rd.rv?.img && !logos ? face(rd.rv.img, 'opt-face') : ''}${pics ? face(rd.optImg[i]) : logos ? crestImg(rd.optLogo[i], 96, 'opt-logo') : ''}<span dir="auto" style="--w:${wordWidth(o).toFixed(1)}">${optText(rd, o)}${year ? `<em>${year}</em>` : ''}</span>${revealed && total ? `<small class="picks">${ar(n)}</small>` : ''}</button>`;
  }).join('')}</div>`;
}

// the answer in a box: a photo, a crest or a flag with the name
export function answerHTML(rd) {
  const pic = rd.rv?.img ? face(rd.rv.img) : rd.rv?.logo ? crestImg(rd.rv.logo, 128, 'opt-logo') : '';
  return `<div class="answer-reveal">${pic}<span><small>الجواب</small><b dir="auto">${esc(rd.rv?.name)}</b></span></div>`;
}
// photo credits (shown with the answer: the credit link would name the player)
export function creditHTML(rd) {
  const list = (rd.rv?.credits || (rd.rv?.credit ? [rd.rv.credit] : [])).filter(Boolean);
  if (!list.length) return '';
  return `<p class="credit">الصور من Wikimedia Commons: ${list.map(c => `<a href="${esc(c.src)}" target="_blank" rel="noopener" dir="ltr">${esc(clean(c.by))}</a> <span dir="ltr">(${esc(c.lic)})</span>`).join('، ')}</p>`;
}
// clue and choices side by side on a computer, one under the other on a phone
export function questionHTML(rd, m, { interactive, elapsed = 0, below = '' }) {
  const revealed = m.stage === 'reveal';
  const clue = clueHTML(rd, revealed, elapsed);
  return `<div class="q-grid ${clue ? '' : 'alone'} k-${rd.k}"><p class="q-h">${question(rd)}</p>${clue ? `<div class="q-clue">${clue}</div>` : ''}<div class="q-opts">${optionsHTML(rd, m, interactive)}${below}</div></div>`;
}

// the pictures of a question, so they are ready before the clock starts
export function roundImages(rd) {
  const crests = [...(rd.clubs || []), rd.club, ...(rd.board?.rows || []), ...(rd.board?.cols || [])].filter(c => c?.logo).map(c => small(c.logo, rd.k === 'odd' ? 160 : 96));
  return [...new Set([rd.img, rd.logo && small(rd.logo, 300), rd.player?.img, ...(rd.tl || []).map(u => u && small(u, 96)), ...(rd.optImg || []), ...(rd.optLogo || []).map(u => small(u, 96)), ...crests].filter(Boolean))];
}
export function preload(urls, max = 4000) {
  const one = u => new Promise(res => {
    const i = new Image();
    if (/^https:/.test(u)) i.referrerPolicy = 'no-referrer';
    i.onload = i.onerror = () => res(); i.src = u;
  });
  return Promise.race([Promise.all(urls.map(one)), new Promise(res => setTimeout(res, max))]);
}
