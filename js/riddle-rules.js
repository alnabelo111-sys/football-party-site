// The riddle of the day: one well-known player, five clues from hard to easy, six names. Pure: the page builder
// (scripts/auto-pages.mjs) and a phone whose page is a few minutes behind work out the same riddle for the same day.
import { rng } from './engine.js';
import { cluesFor, fits, shuffle, clubName } from './questions.js';

export const RIDDLE = { clues: 5, opts: 6, slips: 3 };
const LINE = { gk: 'حارس مرمى', df: 'مدافع', mf: 'لاعب وسط', fw: 'مهاجم' };
export const isDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !Number.isNaN(Date.parse(d));

// each clue: what it says, and the facts that decide who it rules out
function cluesOf(content, p) {
  const all = cluesFor(content, p), of = t => all.filter(c => c.t === t);
  const places = of('place'), decade = of('decade')[0], country = of('country')[0];
  const clubs = of('club').map(c => ({ ...c, fame: content.clubById.get(c.v)?.fame || 0 })).sort((a, b) => a.fame - b.fame);
  if (!decade || !country || clubs.length < 2 || !places.length) return null;
  const pos = p.lines ? null : of('pos')[0], names = places.slice(0, 3).map(c => c.text.replace('لعب لنادي في ', ''));
  return [
    { text: `${pos ? LINE[pos.v] + '، ' : ''}${decade.text}`, facts: [decade, ...(pos ? [pos] : [])] },
    { text: names.length === 1 ? `لعب لأندية في ${names[0]}` : `لعب في ${names.join('، وفي ')}`, facts: places.slice(0, 3) },
    { text: country.text, facts: [country] },
    { text: `لعب في {${clubName(content.clubById.get(clubs[0].v).nameEn)}}`, facts: [clubs[0]] },
    { text: `ولعب في {${clubName(content.clubById.get(clubs.at(-1).v).nameEn)}}`, facts: [clubs.at(-1)] },
  ];
}
const judge = (content, p, clue) => { const v = clue.facts.map(f => fits(content, p, f)); return v.includes(false) ? false : v.includes(null) ? null : true; };

export function riddleFor(content, day) {
  const stars = content.players.filter(p => p.img && !p.mgr && !p.w && !p.far).slice(0, 320);
  const pool = stars.slice(0, 260).filter(p => cluesOf(content, p));
  const n = Math.floor(Date.parse(day) / 864e5), turn = Math.floor(n / pool.length); // everyone once before anyone comes again
  const order = shuffle(warm(rng(7001 + turn * 97)), pool), r = warm(rng(n * 31 + 5));
  for (let k = 0; k < pool.length; k++) {
    const p = order[(n + k * 53) % pool.length], clues = cluesOf(content, p);
    // a wrong name fits the clues up to some point, and a clue after that rules it out
    const outAt = clues.map(() => []);
    for (const x of stars) {
      if (x.id === p.id || x.nameEn === p.nameEn) continue;
      const at = clues.findIndex(c => judge(content, x, c) === false);
      if (at >= 0) outAt[at].push(x);
    }
    const lists = outAt.map(l => shuffle(r, l)), wrong = [];
    for (const l of lists) if (l.length && wrong.length < RIDDLE.opts - 1) wrong.push(l.pop());
    for (const at of [2, 3, 1, 4, 0]) while (wrong.length < RIDDLE.opts - 1 && lists[at].length) wrong.push(lists[at].pop());
    if (wrong.length < RIDDLE.opts - 1) continue;
    const opts = shuffle(r, [p, ...wrong].map(x => x.nameEn));
    return { day, pid: p.id, clues: clues.map(c => c.text), opts, ans: opts.indexOf(p.nameEn), name: p.nameEn, img: p.img, credit: p.credit || null };
  }
  return null;
}
function warm(r) { for (let i = 0; i < 8; i++) r(); return r; }

// how it went: { open: clues seen, slips: wrong names, done, won }
export const newRiddle = () => ({ open: 1, out: [], done: false, won: false });
export function openClue(s) { if (!s.done && s.open < RIDDLE.clues) s.open++; return s; }
export function pickName(s, rd, i) {
  if (s.done || s.out.includes(i)) return s;
  if (i === rd.ans) { s.done = s.won = true; return s; }
  s.out.push(i);
  if (s.out.length >= RIDDLE.slips) s.done = true; else openClue(s);
  return s;
}
const TH = ['أول', 'ثاني', 'ثالث', 'رابع', 'خامس'];
export const resultLine = s => (s.won ? `عرفته من ${TH[s.open - 1]} تلميح` : 'ما عرفته هالمرة') + (s.won && s.out.length ? (s.out.length === 1 ? '، بغلطة وحدة' : '، بغلطتين') : '');
