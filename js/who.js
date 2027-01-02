// "Who is my player": two teams, one board of 48 players, a secret player each. The host's phone runs it; other phones get views.
// Pure: no DOM, no network (tests/who.test.js). A team's secret player never leaves the host before the round is over.
//
// play 'phone': the teams take turns; a ready question is answered with yes or no, and the players it rules out fall by themselves.
// play 'talk':  the teams ask each other out loud, whenever they like; the phone is the board to cross players out on.
import { rng } from './engine.js';
import { SIZES, holds, pickBoard, questionsFor } from './who-questions.js';

export const PLAYS = ['talk', 'phone'], ROUNDS = [1, 3, 5, 7];
export const W = { pick: 90000, ask: 100000, answer: 25000, voice: 90000, told: 3800, over: 20000, agree: 12000 };
export const TRIES = 2;  // talk: the second wrong guess loses the round (phone: a wrong guess costs the turn)
export const defaultWho = () => ({ play: 'talk', rounds: 3, level: 'top', size: 48, fresh: true });

export function setWho(state, s) {
  if (state.phase === 'playing' || !s) return;
  const w = { ...defaultWho(), ...state.whoSet };
  if (PLAYS.includes(s.play)) w.play = s.play;
  if (ROUNDS.includes(+s.rounds)) w.rounds = +s.rounds;
  if (['top', 'all'].includes(s.level)) w.level = s.level;
  if (SIZES.includes(+s.size)) w.size = +s.size;
  if (typeof s.fresh === 'boolean') w.fresh = s.fresh;
  state.whoSet = w;
}

// ---------- teams: 0 and 1. Somebody new goes to the smaller one ----------
const size = (state, t) => state.players.filter(p => p.online && state.sides[p.id] === t).length;
export function seat(state) {
  state.sides ||= {};
  for (const id of Object.keys(state.sides)) if (!state.players.some(p => p.id === id)) delete state.sides[id];
  for (const p of state.players) if (!(p.id in state.sides)) state.sides[p.id] = size(state, 1) < size(state, 0) ? 1 : 0;
}
export const ready = state => { seat(state); return size(state, 0) > 0 && size(state, 1) > 0; };
export function moveTo(state, id, t) {
  seat(state);
  if (state.phase === 'playing' || !(id in state.sides) || ![0, 1].includes(t)) return false;
  state.sides[id] = t;
  return true;
}

// ---------- a game ----------
export function startWho(state, D, now, { seed = (Math.random() * 2 ** 31) | 0 } = {}) {
  if (!ready(state)) return false;
  const set = { ...defaultWho(), ...state.whoSet };
  state.whoSet = set;
  state.matchNo += 1; state.phase = 'playing'; state.match = null;
  state.who = { no: state.matchNo, set, need: Math.ceil(set.rounds / 2), score: [0, 0], round: 0, first: seed & 1, spent: [[], []], at: now, seed: seed >>> 1 };
  nextRound(state, D, now);
  return true;
}
function nextRound(state, D, now) {
  const m = state.who;
  m.round += 1;
  const board = pickBoard(D, { size: m.set.size, level: m.set.level, used: new Set(state.whoUsed || []), r: rng(m.seed + m.round * 7919) });
  state.whoUsed = [...(state.whoUsed || []), ...board.map(p => p.id)].slice(-400);
  m.board = board.map(p => p.id);
  m.yes = Object.fromEntries(questionsFor(board, D, now).map(q => [q, board.flatMap((p, i) => (holds(q, p, D, now) ? [i] : []))]));
  Object.assign(m, { secret: [null, null], out: [[], []], asked: [[], []], tries: [0, 0], log: [], cur: null, votes: [null, null], turn: (m.first + m.round) % 2, won: null, why: null });
  stage(m, 'pick', now);
}
const stage = (m, s, now, ms = W[s] || 0) => { m.stage = s; m.stageStart = now; m.endsAt = ms ? now + ms : 0; m.votes = [null, null]; };

// ---------- a team decides together ----------
// One phone in the team: its choice counts at once. More: everybody has to agree, or after 12 seconds the most chosen one goes.
function vote(state, D, t, id, value, now) {
  const m = state.who, v = (m.votes[t] ||= { by: {}, endsAt: now + W.agree });
  delete v.by[id]; v.by[id] = value;
  settle(state, D, t, now);
}
function settle(state, D, t, now) {
  const m = state.who, v = m.votes[t];
  if (!v) return false;
  const here = state.players.filter(p => p.online && state.sides[p.id] === t).map(p => p.id), n = {};
  for (const x of Object.values(v.by)) n[x] = (n[x] || 0) + 1;
  const best = Object.keys(n).sort((a, b) => n[b] - n[a])[0], all = here.every(id => v.by[id]);
  if (!best || !((all && Object.keys(n).length === 1) || (all && n[best] > here.length / 2) || now >= v.endsAt)) return false;
  m.votes[t] = null;
  decide(state, D, t, best, now);
  return true;
}
function decide(state, D, t, value, now) {
  const m = state.who, k = value.split(':')[0], v = value.slice(k.length + 1);
  if (k === 's') { m.secret[t] = +v; if (m.secret[1 - t] != null) begin(m, now); return; }
  if (k === 'g') return guess(state, t, +v, now);
  m.cur = { t, q: k === 'v' ? 'voice' : v };
  if (k === 'q') { m.asked[t].push(v); m.spent[t].push(v); }
  stage(m, 'answer', now, k === 'v' ? W.voice : W.answer);
}
function begin(m, now) { if (m.set.play === 'talk') stage(m, 'talk', now); else stage(m, 'ask', now); }
function guess(state, t, i, now) {
  const m = state.who, right = m.secret[1 - t] === i;
  m.log.push({ t, g: i, a: right });
  if (right) return endRound(state, t, 'found', now);
  m.tries[t] += 1;
  if (!m.out[t].includes(i)) m.out[t].push(i);
  if (m.set.play === 'talk') { if (m.tries[t] >= TRIES) endRound(state, 1 - t, 'tries', now); return; }
  m.cur = { t, g: i, a: false, n: 1 };
  stage(m, 'told', now);
}
function told(m, a, now) {
  const c = m.cur, before = m.out[c.t].length;
  c.a = a;
  if (c.q !== 'voice') m.out[c.t] = [...new Set([...m.out[c.t], ...ruledOut(m, c.q, a)])];
  c.n = m.out[c.t].length - before;
  m.log.push({ t: c.t, q: c.q, a, n: c.n });
  stage(m, 'told', now);
}
const ruledOut = (m, q, a) => m.board.map((_, i) => i).filter(i => m.yes[q].includes(i) !== a);
const truth = m => m.yes[m.cur.q].includes(m.secret[1 - m.cur.t]);
function endRound(state, w, why, now) {
  const m = state.who;
  m.won = w; m.why = why; m.score[w] += 1; m.cur = null;
  stage(m, 'over', now);
  if (m.score[w] >= m.need) finish(state);
}
function finish(state) {
  const m = state.who, w = m.score[0] > m.score[1] ? 0 : 1;
  state.phase = 'fulltime'; m.stage = 'end'; m.endsAt = 0; m.winner = w;
  for (const p of state.players) {
    const L = state.league[p.id] ||= { name: p.name, p: 0, w: 0, d: 0, l: 0, pts: 0, score: 0 };
    L.name = p.name; L.p += 1;
    if (state.sides[p.id] === w) { L.w += 1; L.pts += 3; } else L.l += 1;
  }
}

// ---------- a tap ----------
export function actWho(state, D, id, a, now) {
  if (!a || !state.players.some(p => p.id === id)) return false;
  if (a.type === 'side') return moveTo(state, id, a.t);
  const m = state.who;
  if (state.phase !== 'playing' || !m) return false;
  seat(state);
  const t = state.sides[id], cell = Number.isInteger(a.i) && a.i >= 0 && a.i < m.board.length;
  if (a.round !== m.round) return false;                          // a tap from the round before
  const mine = m.stage === 'talk' || (m.stage === 'ask' && m.turn === t);
  switch (a.type) {
    case 'pick': if (m.stage !== 'pick' || !cell || m.secret[t] != null) return false; vote(state, D, t, id, 's:' + a.i, now); return true;
    case 'ask':
      if (m.stage !== 'ask' || m.turn !== t || !(a.q in m.yes) || m.asked[t].includes(a.q) || blocked(m, t).includes(a.q)) return false;
      vote(state, D, t, id, 'q:' + a.q, now); return true;
    case 'voice': if (m.stage !== 'ask' || m.turn !== t) return false; vote(state, D, t, id, 'v', now); return true;
    case 'guess': if (!mine || !cell || m.out[t].includes(a.i)) return false; vote(state, D, t, id, 'g:' + a.i, now); return true;
    case 'unvote': if (!m.votes[t]?.by[id]) return false; delete m.votes[t].by[id]; if (!Object.keys(m.votes[t].by).length) m.votes[t] = null; return true;
    case 'say': {                                                 // yes or no to the other team's question
      if (m.stage !== 'answer' || m.cur.t === t || typeof a.v !== 'boolean') return false;
      if (m.cur.q !== 'voice' && a.v !== truth(m)) { m.cur.slip = (m.cur.slip || 0) + 1; return true; } // not what the card says: look again
      told(m, a.v, now); return true;
    }
    case 'drop': {                                                // cross a player out, or bring him back
      if (['pick', 'over', 'end'].includes(m.stage) || !cell) return false;
      const o = m.out[t], on = !o.includes(a.i);
      if (typeof a.on === 'boolean' && a.on !== on) return false;
      if (m.undo) delete m.undo[t];
      m.out[t] = on ? [...o, a.i] : o.filter(x => x !== a.i); return true;
    }
    case 'filter': {                                              // talk: what the other team said to one of the ready questions
      if (m.stage !== 'talk' || !(a.q in m.yes) || typeof a.v !== 'boolean') return false;
      const o = m.out[t]; m.out[t] = [...new Set([...o, ...ruledOut(m, a.q, a.v)])];
      if (!m.asked[t].includes(a.q)) m.asked[t].push(a.q);
      if (!m.spent[t].includes(a.q)) m.spent[t].push(a.q);
      m.undo ||= {}; m.undo[t] = { round: m.round, out: o, q: a.q }; return true;
    }
    case 'undo': { const u = m.undo?.[t]; if (m.stage !== 'talk' || u?.round !== m.round) return false; m.out[t] = u.out; m.asked[t] = m.asked[t].filter(q => q !== u.q); m.spent[t] = m.spent[t].filter(q => q !== u.q); delete m.undo[t]; return true; }
  }
  return false;
}
// "questions don't repeat": what this team asked in the rounds before. When too few are left, they all come back
function blocked(m, t) {
  if (!m.set.fresh) return [];
  const old = m.spent[t].filter(q => !m.asked[t].includes(q) && q in m.yes);
  return Object.keys(m.yes).length - old.length < 12 ? [] : old;
}

export function tickWho(state, D, now) {
  const m = state.who;
  if (state.phase !== 'playing' || !m) return false;
  seat(state);
  // nobody of a team is here, or this phone was asleep: the clock waits
  const gap = now - m.at, wait = !size(state, 0) || !size(state, 1);
  m.at = now;
  if (wait || gap > 5000) {
    m.stageStart += gap; if (m.endsAt) m.endsAt += gap;
    for (const v of m.votes) if (v) v.endsAt += gap;
    const changed = m.wait !== wait; m.wait = wait;
    return changed || gap > 5000;
  }
  const back = m.wait; m.wait = false;
  for (const t of [0, 1]) if (settle(state, D, t, now)) return true;
  if (!m.endsAt || now < m.endsAt) return back;
  if (m.stage === 'pick') { const r = rng(m.seed + now % 1e6); r(); for (const t of [0, 1]) if (m.secret[t] == null) m.secret[t] = Math.floor(r() * m.board.length); begin(m, now); return true; }
  if (m.stage === 'ask') { m.log.push({ t: m.turn, skip: true }); m.turn = 1 - m.turn; stage(m, 'ask', now); return true; }
  if (m.stage === 'answer') { if (m.cur.q === 'voice') { m.cur = null; stage(m, 'ask', now); } else told(m, truth(m), now); return true; } // no answer: the card answers
  if (m.stage === 'told') { m.cur = null; m.turn = 1 - m.turn; stage(m, 'ask', now); return true; }
  if (m.stage === 'over') { nextRound(state, D, now); return true; }
  return back;
}
// the host's "next"
export function skipWho(state, D, now) {
  const m = state.who;
  if (state.phase !== 'playing' || !m) return;
  if (m.stage === 'over') nextRound(state, D, now);
  else if (m.stage === 'told' || m.stage === 'ask' || m.stage === 'answer') { m.cur = null; m.turn = 1 - m.turn; stage(m, 'ask', now); }
}

export function viewWho(state, id) {
  const m = state.who;
  if (state.kind !== 'who') return null;
  seat(state);
  const v = { set: { ...defaultWho(), ...state.whoSet }, sides: state.sides };
  if (!m || state.phase === 'lobby') return v;
  const t = id ? state.sides[id] : null, done = m.stage === 'over' || m.stage === 'end', know = t === 0 || t === 1;
  const my = know ? { secret: m.secret[t], out: m.out[t], asked: m.asked[t], spent: blocked(m, t), tries: m.tries[t], votes: m.votes[t], undo: m.undo?.[t]?.round === m.round ? m.undo[t].q : null } : null;
  return { ...v, game: {
    no: m.no, set: m.set, need: m.need, score: m.score, round: m.round, stage: m.stage, stageStart: m.stageStart, endsAt: m.endsAt, wait: !!m.wait,
    board: m.board, qs: Object.keys(m.yes), turn: m.turn, cur: m.cur, log: m.log.slice(-12), logN: m.log.length, t, my,
    left: m.out.map(o => m.board.length - o.length), picked: m.secret.map(s => s != null), won: m.won, why: m.why, winner: m.winner ?? null,
    secrets: done ? m.secret : null,
  } };
}
