// The room engine. The host's phone runs it; other phones only get views.
// Pure: no DOM, no network (tested in tests/engine.test.js).
//
// Fair play: the host decides the questions, the clock and the right answer. A view never carries
// the right answer (or the picture's credit, whose link names the player) before the reveal.
// One answer per player per round, no changes, and an answer after the time is up doesn't count.
import { planGame, TYPES, ROUND_TYPES, LENGTHS, PER_TYPE } from './questions.js';
import { cleanNick } from './nick.js';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 12;
export const MAX_STREAM = 100;
export const REJOIN_MS = 60000;  // a player who drops can come back with the same nickname and keep the score
// intro: the name of the next game, large. call: a player picks a rival. duel: the two names, while the others guess the winner
export const T = { intro: 2200, reveal: 4500, call: 12000, duel: 9000, duelEnd: 6000 };
// What a question is worth in a room. The first right answer takes all of it, whenever it comes; for the others it falls with the time.
export const FULL = 1000, LEAST = 200, NOT_FIRST = 850, CALM = 1500;
export const TICKETS = 1;       // tickets a player has in a game: skip a question and take what it is worth at that moment
export const STAKE = 1000;      // what the winner of a duel takes from the loser
export const GUESS_PTS = 300;   // for guessing the winner of a duel
const DUEL_GOALS = 2, LAG = 600; // LAG: how much of the way through the network an answer can win back
// the server and the phones have to play by the same rules: one more when a page with the old rules cannot go on
export const RULES = 1;
export const COLORS = ['#E63946', '#2A9D8F', '#F4A261', '#457B9D', '#8E5BD8', '#E76F51', '#1F9D5E', '#D6336C', '#3A86FF', '#B5838D', '#6A994E', '#C9A227'];

export function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1e9) / 1e9; };
}

// games: the round types of the match, [] = all of them
export const defaultSettings = () => ({ games: [], length: 24, subject: { ids: [] } });

export function newRoom(code, host, { streamer = false } = {}) {
  const s = {
    code, hostId: host.id, streamer: !!streamer, locked: false, banned: [],
    settings: defaultSettings(),
    players: [], phase: 'lobby', match: null, matchNo: 0,
    used: [], league: {}, joins: {},
  };
  join(s, host, 0);
  return s;
}

const normName = n => n.toLowerCase().replace(/\s+/g, ' ').trim();
const maxPlayers = s => (s.streamer ? MAX_STREAM : MAX_PLAYERS);

// returns { ok } or { ok:false, reason: 'kicked'|'locked'|'full'|'name'|'slow', nick }
export function join(state, profile, now = Date.now()) {
  const id = String(profile?.id || '');
  if (!id) return { ok: false, reason: 'name' };
  if (state.banned.includes(id)) return { ok: false, reason: 'kicked' };
  const nick = cleanNick(profile.name);
  if (!nick.ok) return { ok: false, reason: 'name', nick: nick.reason };
  const mine = state.players.find(p => p.id === id);
  if (mine) {
    if (normName(mine.name) !== normName(nick.name)) mine.name = uniqueName(state, nick.name, id);
    mine.online = true; mine.offAt = 0;
    return { ok: true };
  }
  // limit how fast one device can join
  const last = state.joins[id];
  if (last !== undefined && now - last < 1500) return { ok: false, reason: 'slow' };
  state.joins[id] = now;

  // same nickname back within 60 s (a new tab or phone): take over that seat and its score
  // (not in a group: there every player has proved who he is)
  const back = !state.group && state.players.find(p => p.id !== state.hostId && !p.online && p.offAt && now - p.offAt <= REJOIN_MS && normName(p.name) === normName(nick.name));
  if (back) { renameId(state, back.id, id); back.online = true; back.offAt = 0; return { ok: true, rejoined: true }; } // allowed even when locked: it's their seat

  if (state.locked) return { ok: false, reason: 'locked' };
  if (state.players.filter(p => p.online).length >= maxPlayers(state)) return { ok: false, reason: 'full' };
  // drop long-gone seats so a big room doesn't keep growing
  if (state.players.length >= maxPlayers(state)) {
    const gone = state.players.find(p => !p.online && !state.league[p.id] && p.id !== state.hostId);
    if (gone) state.players.splice(state.players.indexOf(gone), 1);
  }
  const used = new Set(state.players.map(p => p.color));
  state.players.push({
    id, name: uniqueName(state, nick.name, id), online: true, offAt: 0, joinedAt: now,
    color: COLORS.find(c => !used.has(c)) || COLORS[state.players.length % COLORS.length],
  });
  if (state.match) { state.match.scores[id] = 0; state.match.times[id] = 0; } // late joiners start at 0
  return { ok: true };
}

// a second "Ali" becomes "Ali 2"
function uniqueName(state, name, id) {
  const taken = new Set(state.players.filter(p => p.id !== id).map(p => normName(p.name)));
  if (!taken.has(normName(name))) return name;
  for (let i = 2; ; i++) {
    const n = (name.slice(0, 13) + ' ' + i);
    if (!taken.has(normName(n))) return n;
  }
}
function renameId(state, from, to) {
  const p = state.players.find(x => x.id === from);
  p.id = to;
  if (state.hostId === from) state.hostId = to;
  if (state.sides && from in state.sides) { state.sides[to] = state.sides[from]; delete state.sides[from]; }
  if (state.league[from]) { state.league[to] = state.league[from]; delete state.league[from]; }
  const m = state.match;
  if (m) for (const o of [m.scores, m.times, m.answers, m.tickets, m.lastAct, m.duel?.goals, m.duel?.guesses]) if (o && from in o) { o[to] = o[from]; delete o[from]; }
  const d = m?.duel;
  if (d) {
    for (const k of ['a', 'b', 'caller']) if (d[k] === from) d[k] = to;
    if (d.list) d.list = d.list.map(x => (x === from ? to : x));
    for (const x of Object.keys(d.guesses)) if (d.guesses[x] === from) d.guesses[x] = to;
  }
}

export function setOnline(state, id, online, now = Date.now()) {
  const p = state.players.find(x => x.id === id);
  if (!p) return;
  p.online = online;
  p.offAt = online ? 0 : now;
}
export function kick(state, id) {
  if (id === state.hostId) return;
  if (!state.banned.includes(id)) state.banned.push(id);   // a kicked player cannot come back to this room
  state.players = state.players.filter(p => p.id !== id);
  if (state.match) { delete state.match.scores[id]; delete state.match.answers[id]; }
}
export function setLock(state, locked) { state.locked = !!locked; }

export function setSettings(state, s) {
  if (state.phase === 'playing') return;
  const next = { ...state.settings };
  const games = Array.isArray(s.games) ? s.games : s.game === 'mixed' ? [] : ROUND_TYPES.includes(s.game) ? [s.game] : null;
  if (games) { const g = ROUND_TYPES.filter(t => games.includes(t)); next.games = g.length === ROUND_TYPES.length ? [] : g; }
  if (LENGTHS.includes(+s.length)) next.length = +s.length;
  if (s.subject && Array.isArray(s.subject.ids)) next.subject = { ids: s.subject.ids.map(String).slice(0, 5) };
  if (typeof s.label === 'string') next.label = s.label.slice(0, 120);
  state.settings = next;
}

// ---------- a game ----------
export function startMatch(state, content, now, { seed = (Math.random() * 2 ** 31) | 0, avoid = new Set(), blocked = new Set(), solo = false } = {}) {
  const used = new Set(state.used);
  const rounds = planGame(content, state.settings, { used, avoid, blocked, per: solo ? 1 : PER_TYPE, duels: !solo, r: rng(seed) });
  if (!rounds) return false;
  for (const r of rounds) state.used.push(r.key);  // never trimmed: no repeats in this room or its rematches
  state.matchNo += 1;
  state.phase = 'playing';
  state.match = {
    no: state.matchNo, rounds, ri: -1, stage: 'q', stageStart: now, endsAt: now,
    answers: {}, scores: {}, times: {}, last: null, paused: false,
    solo, tickets: {}, lastAct: {}, duel: null,
  };
  for (const p of state.players) { state.match.scores[p.id] = 0; state.match.times[p.id] = 0; }
  nextRound(state, now);
  return true;
}

function nextRound(state, now) {
  const m = state.match;
  m.ri += 1;
  enterRound(state, now);
}
const setStage = (m, stage, now, ms = T[stage]) => { m.stage = stage; m.stageStart = now; m.endsAt = now + ms; };
function enterRound(state, now) {
  const m = state.match, r = m.rounds[m.ri], d = m.duel;
  m.answers = {};
  m.last = null;
  if (d) {                                    // in the middle of a duel
    if (r?.du === d.no && !decided(state, d)) return openQuestion(m, now);
    return endDuel(state, now);
  }
  if (!r) return finishMatch(state);
  if (r.du) return callDuel(state, r.du, now) || leaveDuel(state, r.du, now);
  const before = m.rounds.slice(0, m.ri).findLast(x => !x.du);
  if (before?.k !== r.k) setStage(m, 'intro', now);   // the name of the game, when another one starts
  else openQuestion(m, now);
}

// ---------- duels ----------
// The first: the two best players at half-time. The second, in a longer game with three players or more: the last player
// picks a rival. Best of three; each question goes to whoever is right first. The others guess who wins.
const here = (state, id) => state.players.some(p => p.id === id);
const decided = (state, d) => !here(state, d.a) || !here(state, d.b) || Object.values(d.goals).some(g => g >= DUEL_GOALS);
function callDuel(state, no, now) {
  const m = state.match, on = new Set(state.players.filter(p => p.online).map(p => p.id));
  const rows = ranking(state).filter(x => on.has(x.id));
  if (rows.length < 2 || !rows[0].score) return false;
  const base = { no, a: null, b: null, goals: {}, guesses: {} };
  if (no === 1) { m.duel = base; openDuel(m, rows[0].id, rows[1].id, now); return true; }
  // the last one who is really playing: a player who left the phone alone is not asked
  const caller = rows.findLast(x => (m.lastAct[x.id] ?? -99) >= m.ri - 6)?.id;
  if (rows.length < 3 || !caller || caller === rows[0].id) return false;
  m.duel = { ...base, caller, list: rows.filter(x => x.id !== caller).slice(0, 5).map(x => x.id) };
  setStage(m, 'call', now);
  return true;
}
function openDuel(m, a, b, now) {
  Object.assign(m.duel, { a, b, goals: { [a]: 0, [b]: 0 } });
  setStage(m, 'duel', now);
}
function pickRival(state, id, now) {
  const m = state.match, d = m.duel, rival = [id, ...d.list].find(x => d.list.includes(x) && here(state, x));
  if (rival && here(state, d.caller)) openDuel(m, d.caller, rival, now);
  else leaveDuel(state, d.no, now);
}
function endDuel(state, now) {
  const m = state.match, d = m.duel, both = here(state, d.a) && here(state, d.b), ga = d.goals[d.a], gb = d.goals[d.b];
  d.won = both && ga !== gb ? (ga > gb ? d.a : d.b) : null;
  if (d.won) {
    const lost = d.won === d.a ? d.b : d.a;
    m.scores[d.won] += STAKE;
    d.lost = Math.min(STAKE, m.scores[lost]);              // never below zero
    m.scores[lost] -= d.lost;
    d.right = Object.keys(d.guesses).filter(id => d.guesses[id] === d.won && here(state, id));
    for (const id of d.right) m.scores[id] = (m.scores[id] || 0) + GUESS_PTS;
  }
  setStage(m, 'duelEnd', now);
}
// on to the next question of the game; what is left of the duel's questions is not asked
function leaveDuel(state, no, now) {
  const m = state.match;
  m.duel = null;
  while (m.rounds[m.ri]?.du === no) m.ri += 1;
  enterRound(state, now);
}
function openQuestion(m, now) {
  const r = m.rounds[m.ri];
  m.stage = 'q'; m.stageStart = now; m.endsAt = now + (TYPES[r.k]?.ms || r.ms);
}

// a player's tap. Ignored unless it's for the question on screen, in time, and the first one.
export function act(state, id, action, now) {
  const m = state.match;
  if (!action || state.phase !== 'playing' || !m) return false;
  const p = state.players.find(x => x.id === id);
  if (!p) return false;
  const d = m.duel, playing = !d || id === d.a || id === d.b;
  // the phone says how long it had the question, so a slow connection does not cost the first place; believed only up to LAG
  const real = Math.max(0, now - m.stageStart), ms = Math.round(Number.isFinite(action.ms) ? Math.min(real, Math.max(0, real - LAG, action.ms)) : real);
  if (action.type === 'ticket') {
    if (m.stage !== 'q' || action.ri !== m.ri || now > m.endsAt || d || m.solo) return false;
    if (m.answers[id] || (p.joinedAt || 0) > m.stageStart || (m.tickets[id] || 0) >= TICKETS) return false;
    m.tickets[id] = (m.tickets[id] || 0) + 1;
    m.answers[id] = { v: -1, tk: 1, ms }; m.lastAct[id] = m.ri;
    return true;
  }
  if (action.type === 'guess') {                      // who wins the duel?
    if (m.stage !== 'duel' || playing || d.guesses[id] || ![d.a, d.b].includes(action.id)) return false;
    d.guesses[id] = action.id;
    return true;
  }
  if (action.type === 'call') {
    if (m.stage !== 'call' || id !== d.caller || !d.list.includes(action.id)) return false;
    pickRival(state, action.id, now);
    return true;
  }
  if (action.type === 'answer') {
    if (m.stage !== 'q' || action.ri !== m.ri) return false;
    if (now > m.endsAt) return false;                 // late answers don't count
    if (m.answers[id] || !playing) return false;      // one answer, no changing it
    if ((p.joinedAt || 0) > m.stageStart) return false; // joined during this question: plays from the next one
    const v = action.value;
    const r = m.rounds[m.ri];
    if (!Number.isInteger(v) || v < 0 || v >= r.opts.length) return false;
    m.answers[id] = { v, ms }; m.lastAct[id] = m.ri;
    // in a duel the first right answer ends the question, after a moment for an answer that is on its way
    if (d && v === r.ans) m.endsAt = Math.min(m.endsAt, now + LAG);
    if (!(id in m.scores)) { m.scores[id] = 0; m.times[id] = 0; }
    return true;
  }
  if (action.type === 'flag') {
    if (m.stage !== 'reveal' || !m.last) return false;
    m.last.flags ||= [];
    if (!m.last.flags.includes(id)) m.last.flags.push(id);
    return true;
  }
  return false;
}

// what a question is worth after ms: all of it in the first moment, then less and less
export function worth(ms, total) {
  return ms <= CALM ? FULL : Math.max(LEAST, Math.round((FULL - ((FULL - LEAST) * (ms - CALM)) / Math.max(1, total - CALM)) / 10) * 10);
}
// the points of a round in a room: { id: points } and who was right first
export function award(r, answers, total) {
  const right = Object.entries(answers).filter(([, a]) => a.v === r.ans), best = Math.min(...right.map(([, a]) => a.ms));
  const first = right.filter(([, a]) => a.ms === best).map(([id]) => id), gained = {};
  for (const [id, a] of right) gained[id] = first.includes(id) ? FULL : Math.min(NOT_FIRST, worth(a.ms, total));
  for (const [id, a] of Object.entries(answers)) if (a.tk) gained[id] = worth(a.ms, total); // a ticket never takes the first place
  return { gained, first };
}

// the daily challenge, one player: 100 for a right answer, plus up to 50 for speed (in steps of 10)
export function points(r, a, endsAt, stageStart) {
  if (!a || a.v !== r.ans) return 0;
  const total = endsAt - stageStart;
  const left = Math.max(0, total - a.ms);
  return 100 + Math.round((50 * left) / total / 10) * 10;
}

function reveal(state, now) {
  const m = state.match;
  const r = m.rounds[m.ri], d = m.duel;
  const game = m.solo ? null : award(r, m.answers, r.ms), first = game?.first || [];
  const gained = {};
  if (d) { for (const id of first) d.goals[id] += 1; } else for (const p of state.players) {
    if (!(p.id in m.scores)) { m.scores[p.id] = 0; m.times[p.id] = 0; }
    const a = m.answers[p.id];
    const eligible = (p.joinedAt || 0) <= m.stageStart;
    if (!eligible) continue;
    const pts = game ? game.gained[p.id] : points(r, a, m.endsAt, m.stageStart);
    if (pts) { gained[p.id] = pts; m.scores[p.id] += pts; }
    m.times[p.id] += a ? a.ms : (m.endsAt - m.stageStart);   // ties go to the lower total answer time
  }
  const picks = r.opts.map(() => 0);
  for (const a of Object.values(m.answers)) if (!a.tk) picks[a.v] += 1;
  m.last = { gained, picks, flags: [], first, tk: Object.keys(m.answers).filter(id => m.answers[id].tk) };
  m.stage = 'reveal'; m.stageStart = now; m.endsAt = now + T.reveal;
}

export function tick(state, now) {
  const m = state.match;
  if (state.phase !== 'playing' || !m) return false;
  if (m.stage === 'intro' && now >= m.endsAt) { openQuestion(m, now); return true; }
  const d = m.duel;
  if (m.stage === 'call' && (now >= m.endsAt || !here(state, d.caller))) { pickRival(state, d.list[0], now); return true; }
  if (m.stage === 'duel') {
    const others = state.players.filter(p => p.online && p.id !== d.a && p.id !== d.b);
    if (now >= m.endsAt || (now - m.stageStart >= 4000 && others.every(p => d.guesses[p.id]))) { enterRound(state, now); return true; }
  }
  if (m.stage === 'q') {
    const asked = state.players.filter(p => p.online && (p.joinedAt || 0) <= m.stageStart && (!d || p.id === d.a || p.id === d.b));
    const allIn = asked.length > 0 && asked.every(p => m.answers[p.id]);
    if (now >= m.endsAt || allIn) { reveal(state, now); return true; }
  }
  if (m.stage === 'reveal' && now >= m.endsAt && !m.paused) { nextRound(state, now); return true; }
  if (m.stage === 'duelEnd' && now >= m.endsAt && !m.paused) { leaveDuel(state, d.no, now); return true; }
  return false;
}

// host controls
export function skip(state, now) {
  const m = state.match;
  if (state.phase !== 'playing' || !m) return;
  if (m.stage === 'reveal') { m.paused = false; nextRound(state, now); return; }
  if (m.stage === 'intro') { openQuestion(m, now); return; }   // skip the name of the game, not the question after it
  if (m.stage === 'call') { pickRival(state, m.duel.list[0], now); return; }
  if (m.stage === 'duel') { enterRound(state, now); return; }
  if (m.stage === 'duelEnd') { m.paused = false; leaveDuel(state, m.duel.no, now); return; }
  // skip a question: nobody scores, on to the next one
  m.last = { gained: {}, picks: (m.rounds[m.ri]?.opts || []).map(() => 0), flags: [], first: [], tk: [], skipped: true };
  m.stage = 'reveal'; m.stageStart = now; m.endsAt = now + T.reveal;
}
export function pause(state, on) { if (state.match) state.match.paused = !!on; }
export function endMatch(state) { if (state.phase === 'playing' || state.phase === 'fulltime') { state.phase = 'lobby'; state.match = null; state.who = null; } }

export function ranking(state) {
  const m = state.match;
  return state.players
    .filter(p => p.id in m.scores)
    .map(p => ({ id: p.id, score: m.scores[p.id] || 0, time: m.times[p.id] || 0 }))
    .sort((a, b) => b.score - a.score || a.time - b.time);
}

function finishMatch(state) {
  const m = state.match;
  const rows = ranking(state);
  const top = rows[0];
  const winners = top && top.score > 0 ? rows.filter(r => r.score === top.score && r.time === top.time).map(r => r.id) : [];
  m.winners = winners;
  m.stage = 'end';
  state.phase = 'fulltime';
  for (const r of rows) {
    const p = state.players.find(x => x.id === r.id);
    const L = state.league[r.id] ||= { name: p?.name || '', p: 0, w: 0, d: 0, l: 0, pts: 0, score: 0 };
    L.name = p?.name || L.name;
    L.p += 1; L.score += r.score;
    if (winners.includes(r.id)) { if (winners.length > 1) { L.d += 1; L.pts += 1; } else { L.w += 1; L.pts += 3; } }
    else L.l += 1;
  }
}

export function rematch(state, content, now, opts) {
  state.phase = 'lobby'; state.match = null;
  return startMatch(state, content, now, opts);
}

export function leagueTable(state) {
  return Object.entries(state.league || {}).map(([id, r]) => ({ id, ...r }))
    .sort((a, b) => b.pts - a.pts || b.score - a.score || b.w - a.w || a.name.localeCompare(b.name));
}

// the match clock: progress through the rounds shown as 0'-90'
export function matchMinute(m, now) {
  if (!m) return 0;
  const n = m.n || 1;
  const span = Math.max(1, m.endsAt - m.stageStart);
  const part = m.duel || m.stage === 'intro' ? 0 : m.stage === 'reveal' ? 1 : Math.min(1, (now - m.stageStart) / span) * 0.9;
  return Math.min(90, Math.floor(((Math.max(0, m.pos) + part) / n) * 90));
}

// what one phone may see. playerId null = the stream screen (a spectator).
export function viewFor(state, playerId, now) {
  const m = state.match;
  let match = null;
  if (m) {
    const r = m.rounds[m.ri];
    const shown = m.stage === 'reveal' || m.stage === 'end';
    let round = null;
    if (r && ['intro', 'q', 'reveal'].includes(m.stage)) {
      const { ans, rv, ...pub } = r;
      round = shown ? r : (m.stage === 'intro' ? { k: r.k, diff: r.diff } : pub);
    }
    const answered = Object.keys(m.answers), d = m.duel, my = playerId && m.answers[playerId];
    const { guesses, ...open } = d || {};
    match = {
      no: m.no, n: m.rounds.filter(x => !x.du).length, ri: m.ri,
      pos: m.rounds.slice(0, Math.max(0, m.ri)).filter(x => !x.du).length, // how many questions of the game are behind us
      // the duel, without who guessed what
      duel: d ? { ...open, guessed: Object.keys(guesses).length, mine: (playerId && guesses[playerId]) || null } : null,
      watch: !!d && playerId !== d.a && playerId !== d.b,
      tickets: playerId && !m.solo ? TICKETS - (m.tickets?.[playerId] || 0) : 0, ticketed: !!(my && my.tk), stage: m.stage, stageStart: m.stageStart, endsAt: m.endsAt, paused: m.paused,
      round, scores: m.scores, times: m.times,
      mine: my && !my.tk ? my.v : null,
      late: !!playerId && (state.players.find(p => p.id === playerId)?.joinedAt || 0) > m.stageStart && m.stage === 'q',
      answered: shown ? answered : answered.length,
      done: !shown && state.players.length <= 24 ? answered : [],   // who has answered (never what)
      last: shown ? m.last : null,
      ranking: m.stage === 'end' ? ranking(state) : null,
      winners: m.winners || null,
    };
  }
  return {
    code: state.code, me: playerId, hostId: state.hostId, streamer: state.streamer, locked: state.locked,
    settings: state.settings, phase: state.phase, matchNo: state.matchNo,
    players: state.players.map(p => ({ id: p.id, name: p.name, online: p.online, color: p.color })),
    league: state.league, match, now,
  };
}

// ---------- the daily challenge ----------
// Everyone gets the same 5 questions on the same day: the most famous players, a fixed seed per day,
// and nothing from this device's history. The day turns at midnight Baghdad and Riyadh time (UTC+3).
export const DAILY = { games: [], length: 5, subject: { ids: [] } };
export const DAILY_TZ_MS = 3 * 3600e3;
export const dailyKey = (now = Date.now()) => new Date(now + DAILY_TZ_MS).toISOString().slice(0, 10);
export function dailySeed(day) {
  let h = 2166136261;
  for (const ch of 'mtch-daily-' + day) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export const nextDailyAt = (now = Date.now()) => { const d = new Date(now + DAILY_TZ_MS); d.setUTCHours(24, 0, 0, 0); return d.getTime() - DAILY_TZ_MS; };
export function startDaily(state, content, now, day = dailyKey(now)) {
  state.settings = { ...DAILY, games: [], subject: { ids: [] } };
  state.used = []; // the device's history must not change the day's questions
  return startMatch(state, content, now, { seed: dailySeed(day), avoid: new Set(), blocked: new Set(), solo: true });
}
