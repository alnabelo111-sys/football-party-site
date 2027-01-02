// The challenges: other ways to play the same questions. Pure: no DOM, no network, no clock (tests/modes.test.js).
//   duel     - two players; the question is written word by word, the first to press the buzzer answers
//   board    - two teams and a board of categories and points
//   sprint   - true or false, as many as you can in 60 seconds
//   ladder   - questions from every game, harder and harder, until the third mistake
//   pick     - 12 names, 6 are right: find them with 3 mistakes at most
//   timeline - put four events in order
// Everything is made from a seed, so a challenge link gives a friend the same questions.
import { EVENT_TYPES, bare } from './bank.js';
import { index, eventRound, buildQuestion, shuffle, clubName, TYPES, ROUND_TYPES, questionsFrom, subjectData } from './questions.js';
import { stagePool, answerPool, GAMES } from './solo.js';
import { rng } from './engine.js';

export const MODE_INFO = {
  duel: { name: 'الأسرع يجاوب', icon: 'whistle', short: 'اثنين، وزر لكل واحد', how: 'تعرف الجواب؟ اضغط زرك قبل خصمك.' },
  board: { name: 'لوحة الفريقين', icon: 'grid', short: 'فريقين و6 فئات', how: 'اختاروا فئة ونقاط، وجاوبوا قبل ما يخطفها الفريق الثاني.' },
  sprint: { name: '60 ثانية', icon: 'clock', short: 'صح لو غلط بسرعة', how: 'الجواب المكتوب صح لو غلط؟' },
  ladder: { name: 'لآخر نفس', icon: 'trend', short: '3 غلطات وتخلص', how: 'جاوب لحد ما تغلط 3 مرات.' },
  pick: { name: 'لقّطهم كلهم', icon: 'check', short: '6 صح من 12 اسم', how: 'لقّط الـ6 الصح من 12 اسم.' },
  timeline: { name: 'رتّب الزمن', icon: 'calendar', short: '4 أحداث بالترتيب', how: 'اضغط الأحداث من الأقدم للأحدث.' },
};
export const MODES = Object.keys(MODE_INFO);

function hash(s) { let h = 2166136261; for (const ch of s) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
export function seeded(name, seed) { const r = rng(hash(name + '/' + (seed >>> 0))); for (let i = 0; i < 6; i++) r(); return r; }
export const newSeed = () => Math.floor(Math.random() * 0x7fffffff);

// ---------- one question of a game at a stage (1-9), never about the same thing twice ----------
export function oneQuestion(content, game, stage, { r, n = 4, shown = new Set(), avoid = new Set() }) {
  index(content);
  const pool = stagePool(content, game, stage), { players, clubs } = answerPool(content);
  const list = shuffle(r, pool), order = [...list.filter(q => !avoid.has(q.key)), ...list.filter(q => avoid.has(q.key))];
  for (const q of order) {
    const about = [q.key, q.player?.id, q.club?.id, q.ev?.about].filter(Boolean);
    if (about.some(a => shown.has(a))) continue;
    const round = buildQuestion(content, game, q, { r, n, diff: stage <= 3 ? 'easy' : stage <= 6 ? 'medium' : 'hard', players, clubs });
    if (!round || (round.pid && shown.has(round.pid))) continue;
    for (const a of [...about, round.pid]) if (a) shown.add(a);
    delete round.pid; delete round.cid;
    return round;
  }
  return null;
}

// ================= the duel =================
export const DUEL = { n: 10, extra: 5, word: 260, wait: 8000, pick: 7000, steal: 8000 };
export function duelRounds(content, seed, { avoid = new Set(), level = 'mid' } = {}) {
  const r = seeded('duel', seed), shown = new Set(), out = [];
  const base = { easy: 1, mid: 2, hard: 4 }[level] || 2;
  let kinds = [];
  for (let i = 0; i < DUEL.n + DUEL.extra; i++) {
    if (!kinds.length) kinds = shuffle(r, EVENT_TYPES);
    const q = oneQuestion(content, kinds.pop(), Math.min(9, base + Math.floor(i / 3)), { r, shown, avoid });
    if (q) out.push(q);
  }
  return out;
}
export const wordsOf = rd => (rd.text.split('|').pop().match(/\{[^}]*\}[^\s{]*|[^\s{]+(?:\{[^}]*\}\S*)?/g) || []);
export const readMs = rd => (rd.text.includes('|') ? 900 : 0) + wordsOf(rd).length * DUEL.word;

export function newDuel(rounds, t) { return { rounds, i: 0, phase: 'read', at: t, score: [0, 0], by: null, tried: [], out: [], pick: null, winner: null, log: [] }; }
const cur = s => s.rounds[s.i];
export function duelLimit(s) { return s.phase === 'read' ? readMs(cur(s)) + DUEL.wait : s.phase === 'pick' ? DUEL.pick : s.phase === 'steal' ? DUEL.steal : Infinity; }
function reveal(s, winner, t) { s.phase = 'reveal'; s.at = t; s.winner = winner; s.log.push(winner); if (winner != null) s.score[winner]++; }
export function duelBuzz(s, p, t) {
  if (s.phase !== 'read' || (p !== 0 && p !== 1)) return false;
  s.phase = 'pick'; s.by = p; s.at = t; return true;
}
export function duelAnswer(s, p, v, t) {
  if ((s.phase !== 'pick' && s.phase !== 'steal') || s.by !== p || (v != null && (!(v in cur(s).opts) || s.out.includes(v)))) return false;
  s.pick = v;
  if (v === cur(s).ans) { reveal(s, p, t); return true; }
  s.tried.push(p);
  if (v != null) s.out.push(v);
  if (s.phase === 'pick') { s.phase = 'steal'; s.by = 1 - p; s.at = t; } else reveal(s, null, t);
  return true;
}
export function duelTick(s, t) {
  if (t - s.at < duelLimit(s)) return false;
  if (s.phase === 'read') reveal(s, null, t); else duelAnswer(s, s.by, null, t);
  return true;
}
export const duelGolden = s => s.i >= DUEL.n;
export function duelNext(s, t) {
  if (s.phase !== 'reveal') return false;
  const left = s.i + 1 < s.rounds.length, level = s.score[0] === s.score[1];
  if (!left || (s.i + 1 >= DUEL.n && !level)) { s.phase = 'end'; s.at = t; return true; }
  s.i++; s.phase = 'read'; s.at = t; s.by = null; s.tried = []; s.out = []; s.pick = null; s.winner = null;
  return true;
}
// what the other phone may know: no choices before someone presses, no answer before the end of the question
export function duelView(s, t) {
  const rd = cur(s), open = s.phase === 'reveal' || s.phase === 'end';
  const q = { k: rd.k, text: rd.text, tl: rd.tl };
  if (s.phase !== 'read') { q.opts = rd.opts; q.optLogo = rd.optLogo; }
  if (open) { q.ans = rd.ans; q.rv = rd.rv; }
  return { i: s.i, phase: s.phase, ms: t - s.at, score: s.score, by: s.by, out: s.out, pick: s.pick, winner: s.winner, log: s.log, q, extra: duelGolden(s) };
}
// the computer: when it presses and whether it knows
export const CPU = { easy: { name: 'سهل', know: 0.5, from: 1.25, spread: 0.9 }, mid: { name: 'متوسط', know: 0.68, from: 0.95, spread: 0.8 }, hard: { name: 'صعب', know: 0.85, from: 0.7, spread: 0.5 } };
export function cpuPlan(rd, level, random = Math.random) {
  const c = CPU[level] || CPU.mid, knows = random() < c.know;
  return { buzz: knows || random() < 0.25 ? readMs(rd) * (c.from + random() * c.spread) + 400 : Infinity, knows, think: 1100 + random() * 1500 };
}
export function cpuPick(rd, knows, out, random = Math.random) {
  if (knows) return rd.ans;
  const open = rd.opts.map((_, i) => i).filter(i => !out.includes(i));
  return open[Math.floor(random() * open.length)];
}

// ================= the board =================
export const BOARD = { points: [100, 200, 300], stages: [[1, 2], [4, 5], [7, 8]], time: 30000, steal: 12000, cats: 6 };
export const BOARD_CATS = GAMES.filter(g => g !== 'mix' && g !== 'grid');
export function boardCats(r = Math.random) { // a varied six: three about events, three with pictures and players
  const ev = shuffle(r, EVENT_TYPES).slice(0, 3), other = shuffle(r, BOARD_CATS.filter(c => !EVENT_TYPES.includes(c))).slice(0, 3);
  return shuffle(r, [...ev, ...other]);
}
export function newBoard(content, { cats, teams, seed, avoid = new Set() }) {
  const r = seeded('board', seed), shown = new Set();
  const cells = cats.map(k => BOARD.stages.map(st => {
    const q = oneQuestion(content, k, st[Math.floor(r() * st.length)], { r, shown, avoid });
    if (q) { q.ms = BOARD.time; if (q.k === 'guess') q.clueAt = [0, 7000, 14000]; }
    return q;
  }));
  if (cells.some(c => c.some(q => !q))) return null;
  return { v: 1, cats, cells, teams, score: [0, 0], turn: 0, used: [], help: [{ cut: 1, x2: 1 }, { cut: 1, x2: 1 }], open: null };
}
export function boardOpen(b, c, l) { if (b.open || b.used.includes(c + ':' + l) || !b.cells[c]?.[l]) return false; b.open = { c, l, by: b.turn, first: b.turn, x2: false, out: [], phase: 'q', pick: null, won: null }; return true; }
export const boardQuestion = b => b.cells[b.open.c][b.open.l];
export const boardWorth = b => { const o = b.open, p = BOARD.points[o.l] * (o.x2 ? 2 : 1); return o.phase === 'steal' ? BOARD.points[o.l] / 2 : p; };
export function boardHelp(b, what, random = Math.random) {
  const o = b.open, h = b.help[b.turn];
  if (!o || o.phase !== 'q' || !h[what]) return false;
  h[what] = 0;
  if (what === 'x2') o.x2 = true;
  else o.out = shuffle(random, boardQuestion(b).opts.map((_, i) => i).filter(i => i !== boardQuestion(b).ans)).slice(0, 2);
  return true;
}
export function boardAnswer(b, v) { // v = null: the time is over
  const o = b.open, q = o && boardQuestion(b);
  if (!o || !['q', 'steal'].includes(o.phase) || o.out.includes(v)) return false;
  o.pick = v;
  if (v === q.ans) { b.score[o.by] += boardWorth(b); o.gain = boardWorth(b); o.won = o.by; o.phase = 'reveal'; } else if (o.phase === 'q' && o.out.length < 2) { if (v != null) o.out.push(v); o.by = 1 - o.by; o.phase = 'steal'; } else o.phase = 'reveal';
  return true;
}
export function boardClose(b) {
  if (b.open?.phase !== 'reveal') return false;
  b.used.push(b.open.c + ':' + b.open.l); b.turn = 1 - b.open.first; b.open = null; return true;
}
export const boardDone = b => b.used.length === b.cats.length * BOARD.points.length;

// ================= 60 seconds =================
export const SPRINT = { ms: 60000, slip: 3000 };
export function sprintItems(content, seed, n = 90) {
  const r = seeded('sprint', seed), by = content.bank.by, out = [], about = new Set();
  const all = EVENT_TYPES.flatMap(t => by[t]).filter(q => !q.text.includes('|') && bare(q.text).length < 75 && q.right.length < 32 && !/^أي نا|ناديين/.test(q.text)).sort((a, b) => b.fame - a.fame || (a.key < b.key ? -1 : 1));
  const band = Math.floor(all.length / 3), bands = [0, 1, 2].map(i => shuffle(r, all.slice(i * band, (i + 1) * band)));
  while (out.length < n) {
    const q = bands[out.length < 14 ? 0 : out.length < 30 ? 1 : 2].pop();
    if (!q) break;
    if (about.has(q.about)) continue;
    about.add(q.about);
    const ok = r() < 0.5;
    out.push({ key: q.key, text: q.text, claim: ok ? q.right : q.wrong[Math.floor(r() * 3)], ok, right: q.right });
  }
  return out;
}

// ================= until the last breath =================
export const LADDER = { lives: 3, per: 4 };
export function ladder(content, seed) { // -> next(): the next question, a little harder every 4
  const r = seeded('ladder', seed), shown = new Set();
  let i = 0, kinds = [];
  return () => {
    for (let t = 0; t < 40; t++) {
      if (!kinds.length) kinds = shuffle(r, BOARD_CATS);
      const stage = Math.min(9, 1 + Math.floor(i / LADDER.per)), k = kinds.pop();
      const q = oneQuestion(content, k, stage, { r, shown, n: stage >= 8 && k !== 'story' ? 6 : 4 });
      if (q) { i++; q.stage = stage; q.ms = TYPES[k].ms; return q; }
    }
    return null;
  };
}

// ================= find them all =================
export const PICK = { boards: 3, right: 6, all: 12, slips: 3 };
let pickCache = { content: null };
export function pickLists(content) {
  if (pickCache.content === content) return pickCache.lists;
  index(content);
  const { players } = answerPool(content), lists = content.bank.lists.map(l => ({ t: l.t, r: l.r, n: l.n, w: l.w * 10 }));
  const known = players.slice(0, 330).filter(p => !p.mgr && !p.w), name = p => p.nameEn;
  for (const c of content.clubs) { // who played for this club?
    if (!c.logo) continue;
    const yes = known.filter(p => p.clubs.includes(c.id));
    if (yes.length < PICK.right) continue;
    lists.push({ t: `لاعبين لعبوا في {${clubName(c.nameEn)}}`, r: yes.map(name), n: known.filter(p => !p.clubs.includes(c.id)).slice(0, 150).map(name), w: Math.min(900, c.fame * 2.4), faces: true, logo: c.logo });
  }
  for (const [id, c] of Object.entries(content.countries)) { // who plays for this country?
    const yes = known.filter(p => p.country?.id === id);
    if (yes.length < PICK.right) continue;
    const near = known.filter(p => p.country?.id !== id && !p.also?.includes(id) && content.countries[p.country?.id]?.zone === c.zone);
    lists.push({ t: `لاعبين من ${c.ar}`, r: yes.map(name), n: (near.length >= 12 ? near : known.filter(p => p.country && p.country.id !== id && !p.also?.includes(id))).map(name), w: Math.min(800, yes.length * 30), faces: true, logo: c.flag });
    const clubs = content.clubs.filter(x => x.logo && x.country?.id === id && x.fame >= 40).map(x => clubName(x.nameEn));
    if (clubs.length >= PICK.right) lists.push({ t: `أندية من ${c.ar}`, r: clubs, n: content.clubs.filter(x => x.logo && x.country && x.country.id !== id && x.fame >= 70).map(x => clubName(x.nameEn)), w: 420, logo: c.flag });
  }
  pickCache = { content, lists: lists.filter(l => l.r.length >= 5 && new Set([...l.r, ...l.n]).size >= 9).sort((a, b) => b.w - a.w || (a.t < b.t ? -1 : 1)) };
  return pickCache.lists;
}
export function pickBoards(content, seed) {
  const r = seeded('pick', seed), all = pickLists(content), third = Math.ceil(all.length / 3), L = content.bank.logos, seen = new Set(), out = [];
  for (let i = 0; i < PICK.boards; i++) {
    const list = shuffle(r, all.slice(i * third, (i + 1) * third)).find(l => !seen.has(l.logo || l.t));
    seen.add(list.logo || list.t);
    const right = shuffle(r, [...new Set(list.r)]).slice(0, PICK.right), wrong = shuffle(r, [...new Set(list.n)].filter(x => !list.r.includes(x))).slice(0, PICK.all - right.length);
    const tile = (n, ok) => { const p = list.faces && content.playerByName.get(n); return { n, ok, ...(p?.img ? { img: 'data/img/' + p.img, credit: p.credit } : L[n] ? { logo: L[n] } : {}) }; };
    out.push({ t: list.t, logo: list.logo || null, tiles: shuffle(r, [...right.map(n => tile(n, true)), ...wrong.map(n => tile(n, false))]), right: right.length });
  }
  return out;
}

// ================= the timeline =================
export const TIME = { rounds: 5, items: 4 };
export function timelineRounds(content, seed) {
  const r = seeded('timeline', seed), used = new Set(), out = [];
  for (let i = 0; i < TIME.rounds; i++) {
    const gap = [7, 5, 4, 3, 2][i], floor = [1998, 1994, 1986, 1978, 1978][i], pickd = [];
    for (const e of shuffle(r, content.bank.events)) {
      if (pickd.length === TIME.items) break;
      if (e[0] < floor || used.has(e[1]) || pickd.some(x => Math.abs(x[0] - e[0]) < gap)) continue;
      pickd.push(e);
    }
    if (pickd.length < TIME.items) { i--; if (used.size > 90) break; used.add('try' + used.size); continue; }
    for (const e of pickd) used.add(e[1]);
    out.push(shuffle(r, pickd).map(([y, t]) => ({ y, t })));
  }
  return out;
}
// how many stand in their right place
export const timelineRight = (items, order) => { const sorted = [...items].sort((a, b) => a.y - b.y); return order.filter((x, i) => items[x] === sorted[i]).length; };

// ================= ten questions about one club, or about two clubs that meet =================
export const QUIZ = { n: 10, meet: 4 };
export function clubQuiz(content, ids, seed, { avoid = new Set() } = {}) {
  const r = seeded('quiz' + ids.join(), seed), out = [], taken = new Set();
  // two clubs: first what happened between them
  if (ids.length === 2) {
    const names = ids.map(id => clubName(content.clubById?.get(id)?.nameEn || content.clubs.find(c => c.id === id).nameEn)).map(n => (n === 'Inter' ? 'Inter Milan' : n));
    const d = subjectData(content, { ids }), met = EVENT_TYPES.flatMap(k => content.bank.by[k].filter(q => names.every(n => q.text.includes('{' + n + '}'))).map(q => [k, { key: 'e' + q.key, ev: q, fame: q.fame }]));
    const list = shuffle(r, met), { players, clubs } = answerPool(content);
    for (const [k, q] of [...list.filter(x => !avoid.has(x[1].key)), ...list.filter(x => avoid.has(x[1].key))]) {
      if (out.length >= QUIZ.meet) break;
      if (taken.has(q.ev.about)) continue;
      const rd = buildQuestion(content, k, q, { r, n: 4, diff: 'medium', players, clubs });
      if (rd) { taken.add(q.ev.about); taken.add(q.key); out.push(rd); }
    }
  }
  // then every kind of question in turn (not the crest or the ground: the page is about that club)
  const cand = questionsFrom(content, subjectData(content, { ids })), kinds = ROUND_TYPES.filter(t => !['grid', 'older', 'crest', 'ground'].includes(t) && cand[t].length);
  const { d } = cand, players = d.players.length >= 40 ? d.players : content.players.slice(0, 250), withCrest = d.clubs.filter(c => c.logo), clubs = withCrest.length >= 14 ? withCrest : content.clubs.slice(0, 90);
  const order = Object.fromEntries(kinds.map(t => { const l = [...cand[t]].sort((a, b) => b.fame - a.fame), top = Math.max(12, Math.ceil(l.length / 2)); const mix = [...shuffle(r, l.slice(0, top)), ...shuffle(r, l.slice(top))]; return [t, [...mix.filter(q => !avoid.has(q.key)), ...mix.filter(q => avoid.has(q.key))]]; }));
  let turn = shuffle(r, kinds);
  while (out.length < QUIZ.n && turn.length) {
    for (const t of [...turn]) {
      if (out.length >= QUIZ.n) break;
      let rd = null;
      while (!rd && order[t].length) {
        const q = order[t].shift(), about = [q.key, (q.player || q.club)?.id, q.ev?.about].filter(Boolean);
        if (about.some(a => taken.has(a))) continue;
        rd = buildQuestion(content, t, q, { r, n: 4, diff: out.length < 7 ? 'easy' : 'medium', players, clubs });
        if (rd && (taken.has(rd.key) || (rd.pid && taken.has(rd.pid)))) rd = null;
        if (rd) for (const a of [...about, rd.pid]) if (a) taken.add(a);
      }
      if (rd) out.push(rd); else turn = turn.filter(x => x !== t);
    }
  }
  for (const rd of out) { delete rd.pid; delete rd.cid; }
  return shuffle(r, out);
}

// ================= challenge links: #/m/<mode>/<token> =================
const b64 = s => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
export const packMode = ({ mode, seed, name, score }) => b64(JSON.stringify([1, mode, seed >>> 0, String(name || '').slice(0, 16), score]));
export function openMode(token) {
  try {
    if (typeof token !== 'string' || token.length > 300) return null;
    const [v, mode, seed, name, score] = JSON.parse(unb64(token));
    if (v !== 1 || !['sprint', 'ladder', 'pick', 'timeline', 'quiz'].includes(mode) || !Number.isInteger(seed) || seed < 0 || !Number.isInteger(score) || score < 0 || score > 10000) return null;
    return { mode, seed, name: typeof name === 'string' ? name.slice(0, 16) : '', score };
  } catch { return null; }
}
