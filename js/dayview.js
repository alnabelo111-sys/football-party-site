// The first screen of the pages that make themselves (riddle, two clubs, one club). Pure: the page builder puts it in the
// HTML, so visitors see it at once, and js/day.js makes it work.
import { icon } from './icons.js';
import { esc } from './text.js';

export const longDay = (d, year = true) => new Date(d + 'T12:00:00Z').toLocaleDateString('ar-u-nu-latn', { day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });
const rich = s => esc(s).replace(/\{([^}]*)\}/g, '<b dir="ltr">$1</b>');
export const small = (u, px = 160) => (/^https:\/\/a\.espncdn\.com\/i\//.test(u || '') ? `https://a.espncdn.com/combiner/i?img=${u.slice(21)}&w=${px}&h=${px}` : u);

export function riddleBody(rd, s) {
  return `<ol class="rd-clues">${rd.clues.map((c, i) => (i < s.open || s.done ? `<li class="${i < s.open ? 'on' : 'late'}"><i>${i + 1}</i><span>${rich(c)}</span></li>` : `<li class="off"><i>${i + 1}</i><span aria-hidden="true"></span></li>`)).join('')}</ol>
      ${s.done ? '' : `<button class="btn btn-ghost rd-more" id="rdMore" type="button" ${s.open >= rd.clues.length ? 'disabled' : ''}>${icon('plus')}تلميح ثاني</button>
      <div class="rd-opts">${rd.opts.map((o, i) => `<button class="opt ${s.out.includes(i) ? 'gone' : ''}" type="button" data-pick="${i}" ${s.out.includes(i) ? 'disabled' : ''}><span dir="ltr">${esc(o)}</span></button>`).join('')}</div>`}`;
}
export const riddleShell = (rd, { today }) => `<section class="rd" data-riddle="${esc(JSON.stringify(rd))}">
      <header class="rd-head"><h1>مين هو اللاعب؟</h1><span class="daily-date">${icon('calendar')}${today ? 'لغز اليوم، ' : ''}${longDay(rd.day, !today)}</span></header>
      <div id="rdBody">${riddleBody(rd, { open: 1, out: [], done: false })}</div>
    </section>`;

export const quizShell = q => `<section class="mode-start m-quiz" data-quiz="${esc(JSON.stringify({ ids: q.ids, path: q.path, title: q.title }))}">
      <div class="ms-card"><div class="qz-crests">${q.crests.map(c => `<img src="${esc(small(c))}" alt="" width="84" height="84" referrerpolicy="no-referrer">`).join('<i aria-hidden="true">ضد</i>')}</div><h1>${esc(q.title)}</h1>
        ${q.next ? `<p class="qz-next">${icon('calendar')}الماتش الجاي: ${esc(q.next[0])}، ${esc(q.next[1])}</p>` : ''}
        <p class="ms-target" id="qzTarget" hidden></p>
        <button class="btn btn-mode" id="quizGo" type="button">${icon('play')}<span>10 أسئلة، ابدأ</span></button>
        ${q.rec ? `<div class="qz-rec"><div class="qz-bar" aria-hidden="true">${q.rec.n.map((n, i) => (n ? `<i class="r${i}" style="flex:${n}"></i>` : '')).join('')}</div><dl><div><dt>فاز ${esc(q.rec.names[0])}</dt><dd>${q.rec.n[0]}</dd></div><div><dt>تعادل</dt><dd>${q.rec.n[1]}</dd></div><div><dt>فاز ${esc(q.rec.names[1])}</dt><dd>${q.rec.n[2]}</dd></div></dl></div>` : ''}</div>
    </section>`;
