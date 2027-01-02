// The solo games: 19 games, 9 stages each. Pure: no DOM, no network, no clock (tested in tests/solo.test.js).
//
// A stage is a penalty shoot-out: 5 questions = 5 kicks. 3 goals open the next stage; 3, 4 or 5 goals = 1, 2 or 3 stars.
//   1-3 defence  (easy):   4 choices, the time never runs out, and two wrong choices can be removed once
//   4-6 midfield (medium): 4 choices, against the clock
//   7-9 attack   (hard):   6 choices and less time
// The most famous names come first and every stage has its own questions. A stage is a pure function of
// (data, game, stage, seed), so a challenge link gives a friend exactly the same questions.
import { TYPES, GUESS_AT, subjectData, questionsFrom, buildQuestion, gridStage, qkey, shuffle } from './questions.js';
import { rng } from './engine.js';
import { EVENT_TYPES } from './bank.js';

export const STAGES = 9, KICKS = 5, PASS = 3, STARS_PER_GAME = STAGES * 3;
export const SECTIONS = [
  { id: 'events', name: 'الأحداث', text: 'ماتشات وأبطال وأرقام', games: ['scorer', 'champ', 'know', 'score', 'when', 'record', 'arab'] },
  { id: 'pics', name: 'الصور', text: 'شوف وخمّن', games: ['photo', 'crest', 'ground'] },
  { id: 'players', name: 'اللاعبين', text: 'مين لعب وين؟', games: ['career', 'guess', 'grid', 'missing', 'odd'] },
  { id: 'facts', name: 'المعلومات', text: 'اختبر معلوماتك', games: ['flag', 'older', 'story', 'mix'] },
];
export const GAMES = SECTIONS.flatMap(s => s.games);
export const sectionOf = game => SECTIONS.find(s => s.games.includes(game));
export const MAX_STARS = GAMES.length * STARS_PER_GAME;

export const LINES = [
  { id: 'def', name: 'الدفاع', diff: 'easy', n: 4, clock: false, help: true, speed: 1, text: '4 خيارات، والوقت ما يخلص عليك' },
  { id: 'mid', name: 'الوسط', diff: 'medium', n: 4, clock: true, help: false, speed: 1, text: '4 خيارات، وجاوب قبل ما يخلص الوقت' },
  { id: 'att', name: 'الهجوم', diff: 'hard', n: 6, clock: true, help: false, speed: 0.7, text: '6 خيارات ووقت أقل' },
];
export const lineOf = stage => LINES[Math.min(2, Math.floor((stage - 1) / 3))];
export const validStage = s => Number.isInteger(s) && s >= 1 && s <= STAGES;

// ---------- which questions belong to which stage ----------
const SIZE = { photo: 270, career: 270, guess: 270, missing: 270, flag: 270, older: 270, crest: 144, ground: 90, odd: 117, story: 45,
  scorer: 810, champ: 360, know: 342, score: 432, when: 441, record: 540, arab: 711 };
const MIX = ['photo', 'crest', 'ground', 'career', 'guess', 'missing', 'odd', 'flag', 'older', 'story', ...EVENT_TYPES];

// How well this site's visitors know a player: fame (how many Wikipedias have an article), a little more for
// today's players and for players from Arab countries, less for players of long ago.
const knownBy = (content, p) => p.fame
  * (content.countries?.[p.country?.id]?.zone === 'ar' ? 1.9 : 1)
  * (!p.born ? 0.8 : p.born >= 1983 ? 1.2 : p.born >= 1968 ? 1.05 : p.born >= 1955 ? 0.8 : 0.6);
const clubKnownBy = c => c.fame * (/^(Q851|Q796|Q846|Q878|Q79)$/.test(c.country?.id) ? 1.4 : 1);

let cache = { content: null };
function pools(content) {
  if (cache.content === content) return cache;
  const all = questionsFrom(content, subjectData(content, { ids: ['*'] }));
  const rank = new Map(content.players.map(p => [p.id, knownBy(content, p)]));
  const by = {};
  for (const [game, size] of Object.entries(SIZE)) {
    const weight = q => (q.player ? rank.get(q.player.id) : q.club ? clubKnownBy(q.club) : q.fame);
    const list = all[game].slice().sort((a, b) => weight(b) - weight(a) || (a.key < b.key ? -1 : 1)).slice(0, size);
    const per = Math.floor(list.length / STAGES);
    by[game] = Array.from({ length: STAGES }, (_, i) => list.slice(i * per, (i + 1) * per));
  }
  const players = content.players.filter(p => p.img).sort((a, b) => rank.get(b.id) - rank.get(a.id)).slice(0, 420); // wrong choices: nobody obscure
  const clubs = content.clubs.filter(c => c.logo);
  cache = { content, all, by, players, clubs };
  return cache;
}
export const stagePool = (content, game, stage) => pools(content).by[game]?.[stage - 1] || [];
export const answerPool = content => { const { players, clubs } = pools(content); return { players, clubs }; };

// ---------- a stage ----------
function hash(s) { let h = 2166136261; for (const ch of s) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
export function makeStage(content, game, stage, seed) {
  if (!GAMES.includes(game) || !validStage(stage)) return null;
  const P = pools(content), L = lineOf(stage);
  const r = rng(hash(`${game}/${stage}/${seed >>> 0}`));
  for (let i = 0; i < 6; i++) r();
  let rounds = [];
  if (game === 'grid') rounds = gridStage(content, P.all, { r, n: L.n, diff: L.diff, count: KICKS, top: 12 + stage * 4 }) || [];
  else {
    const kinds = game === 'mix' ? shuffle(r, MIX).slice(0, KICKS) : Array(KICKS).fill(game);
    const left = {}, shown = new Set();
    for (const k of kinds) {
      left[k] ||= shuffle(r, P.by[k][stage - 1]);
      while (left[k].length) {
        const q = left[k].shift();
        const about = [q.player?.id, q.club?.id, k === 'flag' ? 'f' + q.player.country.id : null, q.ev?.about].filter(Boolean);
        if (about.some(a => shown.has(a))) continue;
        const round = buildQuestion(content, k, q, { r, n: L.n, diff: L.diff, players: P.players, clubs: P.clubs });
        if (!round || (round.pid && shown.has(round.pid))) continue;
        for (const a of [...about, round.pid]) if (a) shown.add(a);
        delete round.pid; delete round.cid;
        rounds.push(round);
        break;
      }
    }
  }
  if (rounds.length < KICKS) return null;
  for (const x of rounds) {
    x.diff = L.diff;
    x.ms = Math.round(TYPES[x.k].ms * L.speed);
    if (x.k === 'guess') x.clueAt = GUESS_AT.map(t => Math.round(t * L.speed));
  }
  return rounds;
}
// a stage this phone has seen as little of as possible
export function freshStage(content, game, stage, seen = new Set(), random = Math.random) {
  let best = null;
  for (let t = 0; t < (game === 'grid' ? 10 : 30); t++) {
    const seed = Math.floor(random() * 0x7fffffff);
    const rounds = makeStage(content, game, stage, seed);
    if (!rounds) continue;
    const again = rounds.filter(x => seen.has(x.key)).length;
    if (!best || again < best.again) best = { seed, rounds, again };
    if (!again) break;
  }
  return best;
}

// 100 for a goal and up to 50 for speed, in steps of 10: the same as in the rooms
export function kickPoints(round, right, ms) {
  if (!right) return 0;
  return 100 + Math.round((50 * Math.max(0, round.ms - ms)) / round.ms / 10) * 10;
}
export const starsFor = goals => (goals >= PASS ? goals - PASS + 1 : 0);
// two wrong choices to take away (never the right one)
export function removeTwo(round, random = Math.random) {
  return shuffle(random, round.opts.map((_, i) => i).filter(i => i !== round.ans)).slice(0, 2);
}

// ---------- progress (kept on the device) ----------
export const RANKS = [
  { at: 0, name: 'ناشئ' }, { at: 12, name: 'احتياط' }, { at: 45, name: 'أساسي' }, { at: 100, name: 'كابتن' },
  { at: 170, name: 'هداف الدوري' }, { at: 250, name: 'نجم العالم' }, { at: 310, name: 'أسطورة' },
  { at: 400, name: 'أسطورة العرب' }, { at: 480, name: 'أسطورة كل الأزمان' },
];
export function rankOf(stars) {
  const i = RANKS.findLastIndex(r => stars >= r.at);
  const next = RANKS[i + 1] || null;
  return { i, name: RANKS[i].name, next, left: next ? next.at - stars : 0, part: next ? (stars - RANKS[i].at) / (next.at - RANKS[i].at) : 1 };
}
export const emptyProgress = () => ({ v: 1, g: {}, seen: [], last: null });
// saved progress, whatever state it is in -> usable progress
export function readProgress(raw) {
  const p = emptyProgress();
  if (!raw || typeof raw !== 'object') return p;
  for (const game of GAMES) {
    const g = raw.g?.[game];
    if (!g || !Array.isArray(g.s)) continue;
    p.g[game] = { s: Array.from({ length: STAGES }, (_, i) => Math.min(3, Math.max(0, g.s[i] | 0))), best: Array.from({ length: STAGES }, (_, i) => Math.max(0, g.best?.[i] | 0)), n: Math.max(0, g.n | 0) };
  }
  if (Array.isArray(raw.seen)) p.seen = raw.seen.filter(k => typeof k === 'string').slice(-SEEN_MAX);
  if (raw.last && GAMES.includes(raw.last.g) && validStage(raw.last.s)) p.last = { g: raw.last.g, s: raw.last.s };
  return p;
}
const SEEN_MAX = 900;
export const stageStars = (p, game, stage) => p.g[game]?.s[stage - 1] || 0;
export const stageBest = (p, game, stage) => p.g[game]?.best[stage - 1] || 0;
export const gameStars = (p, game) => (p.g[game]?.s || []).reduce((a, b) => a + b, 0);
export const totalStars = p => GAMES.reduce((a, g) => a + gameStars(p, g), 0);
export const isOpen = (p, game, stage) => stage === 1 || stageStars(p, game, stage - 1) > 0;
export const nextStage = (p, game) => { for (let s = 1; s <= STAGES; s++) if (!stageStars(p, game, s)) return s; return STAGES; };
export const played = (p, game) => (p.g[game]?.n || 0) > 0;

export function record(p, { game, stage, marks, points }) {
  const g = p.g[game] ||= { s: Array(STAGES).fill(0), best: Array(STAGES).fill(0), n: 0 };
  const before = rankOf(totalStars(p)), had = g.s[stage - 1], best = g.best[stage - 1];
  const goals = marks.filter(Boolean).length, stars = starsFor(goals);
  g.n += 1;
  g.s[stage - 1] = Math.max(had, stars);
  g.best[stage - 1] = Math.max(best, points);
  p.last = { g: game, s: stage };
  const after = rankOf(totalStars(p));
  return { goals, stars, passed: stars > 0, newBest: points > best && best > 0, opened: stars > 0 && !had && stage < STAGES, rankUp: after.i > before.i ? after : null };
}
export function markSeen(p, key) { if (key) p.seen = [...p.seen.filter(k => k !== key), key].slice(-SEEN_MAX); }

// ---------- challenge links: #/c/<token> ----------
// The friend plays the same questions (same game, stage and seed) against this score.
export const stageSum = rounds => qkey(rounds.map(x => x.key).join(','));
const b64 = s => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
export function packChallenge({ game, stage, seed, name, points, marks, sum }) {
  return b64(JSON.stringify([1, game, stage, seed >>> 0, String(name || '').slice(0, 16), points, marks.map(m => (m ? 1 : 0)).join(''), sum]));
}
export function openChallenge(token) {
  try {
    if (typeof token !== 'string' || token.length > 400) return null;
    const [v, game, stage, seed, name, points, marks, sum] = JSON.parse(unb64(token));
    if (v !== 1 || !GAMES.includes(game) || !validStage(stage) || !Number.isInteger(seed) || seed < 0) return null;
    if (!Number.isInteger(points) || points < 0 || points > KICKS * 150 || !/^[01]{5}$/.test(marks)) return null;
    const m = [...marks].map(x => x === '1'), goals = m.filter(Boolean).length;
    if (points < goals * 100 || points > goals * 150) return null; // a score those goals can't give
    return { game, stage, seed, name: typeof name === 'string' ? name.slice(0, 16) : '', points, marks: m, goals, sum: String(sum || '') };
  } catch { return null; }
}
