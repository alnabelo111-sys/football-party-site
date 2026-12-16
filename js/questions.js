// Builds the questions of a game from the open data. Pure: no DOM, no network.
// Every question has 4 choices and exactly one right answer (a fact from the data). No typed answers.
//
// The three games, each from a board game everybody knows:
//   grid   - tic-tac-toe grid: clubs on the rows and the columns; each round fills one square with
//            the one player (of 4) who played for both clubs. 15 s
//   guess  - Guess Who: 4 player cards; a clue appears every few seconds and rules one card out.
//            After the last clue only one card fits. Answer early for more points. 20 s
//   career - Career Path: the player's clubs turn over one by one, in order. 20 s
// Twist (about one round in four): "who said this?" - a real quote from a player or a manager.

export const TYPES = {
  grid: { ms: 15000 },
  guess: { ms: 20000 },
  career: { ms: 20000 },
  quote: { ms: 15000 },
};
export const ROUND_TYPES = ['grid', 'guess', 'career'];
export const MIN_QUESTIONS = 12;   // a game type with fewer usable questions is greyed out
export const LENGTHS = [7, 10, 15];
export const DIFFS = ['easy', 'medium', 'hard'];
// Guess Who: when each of the 3 clues shows (ms after the question opens)
export const GUESS_AT = [0, 5000, 10000];
// Career Path: the clubs turn over during the first 60% of the time
export const CAREER_SPAN = 0.6;

// short opaque key for a question (the room never repeats a key; phones remember them too)
export function qkey(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

export function shuffle(r, arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// "Real Madrid Club de Fútbol" -> "Real Madrid", "Manchester United F.C." -> "Manchester United"
const CLUB_NAMES = {
  'Club Atlético de Madrid': 'Atlético Madrid', 'Inter Milan': 'Inter', 'Paris Saint-Germain FC': 'Paris Saint-Germain',
  'FC Bayern Munich': 'Bayern Munich', 'Borussia Dortmund': 'Borussia Dortmund', 'AC Milan': 'AC Milan', 'AS Roma': 'Roma',
  'SS Lazio': 'Lazio', 'SSC Napoli': 'Napoli', 'Sevilla FC': 'Sevilla', 'Valencia CF': 'Valencia', 'Villarreal CF': 'Villarreal',
  'Olympique de Marseille': 'Marseille', 'Olympique Lyonnais': 'Lyon', 'AS Monaco FC': 'Monaco',
};
export function clubName(nameEn) {
  if (!nameEn) return '';
  if (CLUB_NAMES[nameEn]) return CLUB_NAMES[nameEn];
  return nameEn
    .replace(/\s+(Club de Fútbol|Football Club|Futebol Clube|F\.C\.|FC|CF|C\.F\.|A\.F\.C\.|AFC|S\.A\.D\.|SAD|S\.p\.A\.)$/u, '')
    .replace(/^(FC|AFC|ACF|GNK|HŠK|C\.D\.|CD|NK|SK|RC|RCD|SSC|SL|CA|FK|PFC|SV|VfL|VfB|TSG|1\. FC|1\.)\s+/u, '')
    .trim();
}
const clubCard = c => ({ id: c.id, name: clubName(c.nameEn), logo: c.logo || null, colours: c.colours || null });

// ---------- subjects ----------
// subject = { ids: [] }            -> the most famous players and clubs
// subject = { ids: ['*'] }          -> everything the site has, mixed
// subject = { ids: ['Q7156', ...] } -> up to 5 clubs or leagues (one = a single subject, more = a mix)
export function subjectLabel(content, subject) {
  const ids = subject?.ids || [];
  if (!ids.length) return 'الأشهر';
  if (ids.includes('*')) return 'ميكس من كل شي';
  return ids.map(id => { const s = findSubject(content, id); return s ? clubName(s.nameEn) : id; }).join(' + ');
}
export function findSubject(content, id) {
  return content.clubs.find(c => c.id === id) || content.leagues.find(l => l.id === id) || null;
}

export function subjectData(content, subject) {
  const ids = subject?.ids || [];
  const hasImg = p => !!p.img;
  if (ids.includes('*')) {
    return { players: content.players.filter(hasImg), clubs: content.clubs, focus: null, quotes: content.story.quotes };
  }
  if (!ids.length) {
    return { players: content.players.filter(hasImg).slice(0, 200), clubs: content.clubs.slice(0, 60), focus: null, quotes: content.story.quotes };
  }
  const clubIds = new Set();
  for (const id of ids) {
    const lg = content.leagues.find(l => l.id === id);
    if (lg) lg.clubs.forEach(c => clubIds.add(c)); else clubIds.add(id);
  }
  return {
    players: content.players.filter(p => p.img && p.clubs.some(c => clubIds.has(c))),
    clubs: content.clubs.filter(c => clubIds.has(c.id)),
    focus: clubIds,   // grid squares must involve one of these clubs
    quotes: [],
  };
}

// ---------- the facts each game asks about ----------
const POS = { gk: 'حارس مرمى', df: 'مدافع', mf: 'لاعب وسط', fw: 'مهاجم' };
function leaguesOf(content, p) {
  const out = new Set();
  for (const c of p.clubs) for (const l of content.clubById.get(c)?.leagues || []) out.add(l);
  return out;
}
// every clue that is true for player p (Guess Who)
export function cluesFor(content, p) {
  const out = [];
  if (p.pos) out.push({ t: 'pos', v: p.pos, text: 'مركزه: ' + POS[p.pos] });
  if (p.born) { const d = Math.floor(p.born / 10) * 10; out.push({ t: 'decade', v: d, text: `من مواليد \u2066${d}–${d + 9}\u2069` }); }
  if (p.country) out.push({ t: 'country', v: p.country.id, text: 'من ' + p.country.ar });
  for (const l of leaguesOf(content, p)) {
    const lg = content.leagueById.get(l);
    if (lg?.nameAr) out.push({ t: 'league', v: l, text: 'لعب في ' + lg.nameAr });
  }
  for (const c of p.clubs) {
    const club = content.clubById.get(c);
    if (club && club.fame >= 30) out.push({ t: 'club', v: c, text: 'لعب في ' + clubName(club.nameEn) });
  }
  return out;
}
export function fits(content, p, clue) {
  if (clue.t === 'pos') return p.pos === clue.v;
  if (clue.t === 'decade') return !!p.born && Math.floor(p.born / 10) * 10 === clue.v;
  if (clue.t === 'country') return p.country?.id === clue.v;
  if (clue.t === 'league') return leaguesOf(content, p).has(clue.v);
  if (clue.t === 'club') return p.clubs.includes(clue.v);
  return false;
}
const guessable = p => p.img && p.pos && p.born && p.country;

// grid squares: every pair of clubs that share at least one player
function gridPairs(content, d) {
  const inPool = new Set(d.clubs.map(c => c.id));
  // a single club as the subject: its square partners are the clubs its players also played for
  if (d.focus) for (const p of d.players) for (const c of p.clubs) { const cl = content.clubById.get(c); if (cl && cl.fame >= 20) inPool.add(c); }
  const pairs = new Map(); // "A|B" -> [players]
  for (const p of d.players) {
    const cs = [...new Set(p.clubs.filter(c => inPool.has(c)))];
    for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
      const [a, b] = [cs[i], cs[j]].sort();
      if (d.focus && !d.focus.has(a) && !d.focus.has(b)) continue;
      const k = a + '|' + b;
      if (!pairs.has(k)) pairs.set(k, []);
      pairs.get(k).push(p);
    }
  }
  return pairs;
}

function index(content) {
  if (!content.clubById) {
    content.clubById = new Map(content.clubs.map(c => [c.id, c]));
    content.leagueById = new Map(content.leagues.map(l => [l.id, l]));
  }
}

// every question the subject can give, per game type (keys only, cheap)
function candidates(content, subject) {
  index(content);
  const d = subjectData(content, subject);
  const pairs = gridPairs(content, d);
  const fameOf = id => content.clubById.get(id)?.fame || 0;
  return {
    d, pairs,
    grid: [...pairs.keys()].map(k => ({ key: qkey('g:' + k), pair: k.split('|'), fame: Math.min(...k.split('|').map(fameOf)) })),
    guess: d.players.filter(guessable).map(p => ({ key: qkey('w:' + p.id), player: p, fame: p.fame })),
    career: d.players.filter(p => p.clubs.filter(c => content.clubById.has(c)).length >= 3).map(p => ({ key: qkey('c:' + p.id), player: p, fame: p.fame })),
    quote: d.quotes.map(q => ({ key: qkey('q:' + q.id), quote: q, fame: 0 })),
  };
}

// how many unused questions each game type has (for greying out)
export function availability(content, subject, used = new Set(), blocked = new Set()) {
  const c = candidates(content, subject);
  const out = {};
  for (const t of ROUND_TYPES) out[t] = c[t].filter(q => !used.has(q.key) && !blocked.has(q.key)).length;
  return out;
}

// ---------- building one game ----------
// settings = { game: 'mixed'|'grid'|'guess'|'career', length, subject }
// used: keys already played in this room (never again); avoid: keys players' phones saw lately (avoided if possible)
export function planGame(content, settings, { used = new Set(), avoid = new Set(), blocked = new Set(), r }) {
  const cand = candidates(content, settings.subject);
  const free = t => cand[t].filter(q => !used.has(q.key) && !blocked.has(q.key));
  const okTypes = ROUND_TYPES.filter(t => free(t).length >= MIN_QUESTIONS);
  const types = settings.game === 'mixed' ? okTypes : okTypes.filter(t => t === settings.game);
  if (!types.length) return null;
  const n = Math.min(settings.length || 10, types.reduce((s, t) => s + free(t).length, 0));

  let seq = [];
  while (seq.length < n) seq.push(...shuffle(r, types));
  seq = seq.slice(0, n);

  // about one twist in every four rounds: one random round in each block of four, never the first
  const twistAt = new Set();
  for (let b = 0; b < n; b += 4) {
    const size = Math.min(4, n - b);
    if (size >= 3 || b === 0) twistAt.add(b + 1 + Math.floor(r() * Math.max(1, size - 1)));
  }

  const taken = new Set();        // question keys in this game
  const shownPlayers = new Set(); // a player is the answer once per game
  const st = { board: null, cells: [], boardNo: 0 };
  const rounds = [];
  for (let i = 0; i < n; i++) {
    const diff = DIFFS[Math.min(2, Math.floor((3 * i) / n))];
    let k = seq[i];
    if (twistAt.has(i) && free('quote').some(q => !taken.has(q.key))) k = 'quote';
    const round = k === 'grid' ? makeGrid(content, cand, free, taken, shownPlayers, st, diff, avoid, r)
      : makeOne(content, cand, k, free(k).filter(q => !taken.has(q.key) && !(q.player && shownPlayers.has(q.player.id))), diff, avoid, r);
    if (!round) continue;
    taken.add(round.key);
    if (round.pid) shownPlayers.add(round.pid);
    delete round.pid;
    rounds.push(round);
  }
  return rounds.length ? rounds : null;
}

// easy = the best-known third of what's left, medium the middle, hard the rest
function byDiff(r, list, diff, avoid) {
  if (!list.length) return [];
  const sorted = list.slice().sort((a, b) => b.fame - a.fame);
  const third = Math.max(1, Math.ceil(sorted.length / 3));
  const tier = { easy: 0, medium: 1, hard: 2 }[diff];
  let band = sorted.slice(tier * third, tier * third + third);
  if (!band.length) band = sorted;
  const fresh = band.filter(q => !avoid.has(q.key));
  const rest = sorted.filter(q => !avoid.has(q.key) && !band.includes(q));
  // try the right band first (fresh questions first), then everything else
  return [...shuffle(r, fresh), ...shuffle(r, rest), ...shuffle(r, band.filter(q => avoid.has(q.key)))];
}

// players of about the same fame, as decoys
function nearByFame(pool, p, n = 40) {
  return pool.filter(x => x.id !== p.id && x.img)
    .sort((a, b) => Math.abs(a.fame - p.fame) - Math.abs(b.fame - p.fame)).slice(0, n);
}
function choices(r, right, wrong) {
  if (wrong.length < 3) return null;
  const four = shuffle(r, [right, ...wrong.slice(0, 3)]);
  if (new Set(four.map(p => p.nameEn)).size < 4) return null;
  return {
    opts: four.map(p => p.nameEn),
    optImg: four.map(p => 'data/img/' + p.img),
    ans: four.indexOf(right),
    credits: four.map(p => p.credit),
  };
}
const reveal = (p, ch) => ({ name: p.nameEn, img: 'data/img/' + p.img, credit: p.credit, credits: ch.credits });

function makeOne(content, cand, k, list, diff, avoid, r) {
  const pool = cand.d.players.length >= 30 ? cand.d.players : content.players.slice(0, 250);
  for (const q of byDiff(r, list, diff, avoid).slice(0, 40)) {
    const base = { k, tw: k === 'quote' ? 'quote' : null, key: q.key, diff, ms: TYPES[k].ms };
    if (k === 'quote') {
      const qt = q.quote;
      const speakers = [...new Set([...content.story.quotes.filter(x => x.kind === qt.kind).map(x => x.who), ...(content.story.decoys[qt.kind] || [])])].filter(w => w !== qt.who);
      if (speakers.length < 3) continue;
      const opts = shuffle(r, [qt.who, ...shuffle(r, speakers).slice(0, 3)]);
      return { ...base, text: qt.text, opts, ans: opts.indexOf(qt.who), rv: { name: qt.who } };
    }
    const p = q.player;
    if (k === 'career') {
      const clubs = p.clubs.map(c => content.clubById.get(c)).filter(Boolean).slice(-8);
      const ids = clubs.map(c => c.id).join('>');
      // decoys: similar players who share a club (tempting) but never the whole path
      const near = nearByFame(pool, p, 80).filter(x => x.clubs.map(c => content.clubById.get(c)).filter(Boolean).slice(-8).map(c => c.id).join('>') !== ids
        && !clubs.every(c => x.clubs.includes(c.id)));
      const sharing = near.filter(x => x.clubs.some(c => p.clubs.includes(c)));
      const wrong = [...shuffle(r, sharing).slice(0, 2), ...shuffle(r, near)].filter((x, i, a) => a.indexOf(x) === i);
      const ch = choices(r, p, wrong);
      if (!ch) continue;
      return { ...base, pid: p.id, clubs: clubs.map(clubCard), opts: ch.opts, optImg: ch.optImg, ans: ch.ans, rv: reveal(p, ch) };
    }
    if (k === 'guess') {
      const g = guessWho(content, p, nearByFame(pool.filter(guessable), p, 120), r);
      if (!g) continue;
      const ch = choices(r, p, g.decoys);
      if (!ch) continue;
      return { ...base, pid: p.id, clues: g.clues.map(c => c.text), clueAt: GUESS_AT, opts: ch.opts, optImg: ch.optImg, ans: ch.ans, rv: reveal(p, ch) };
    }
  }
  return null;
}

// Guess Who: three clues that are all true for the answer; each one rules out one more card
function guessWho(content, p, pool, r) {
  const all = cluesFor(content, p);
  const order = [['pos', 'decade', 'league'], ['league', 'decade', 'country', 'pos'], ['country', 'club', 'league']];
  for (let tries = 0; tries < 60; tries++) {
    const picked = [];
    for (const types of order) {
      const opts = all.filter(c => types.includes(c.t) && !picked.some(x => x.t === c.t && x.v === c.v) && !picked.some(x => x.t === c.t));
      if (!opts.length) break;
      picked.push(opts[Math.floor(r() * opts.length)]);
    }
    if (picked.length < 3) continue;
    const [c1, c2, c3] = picked;
    const f = (x, c) => fits(content, x, c);
    const d1 = shuffle(r, pool.filter(x => !f(x, c1)));
    const d2 = shuffle(r, pool.filter(x => f(x, c1) && !f(x, c2)));
    const d3 = shuffle(r, pool.filter(x => f(x, c1) && f(x, c2) && !f(x, c3)));
    if (d1.length && d2.length && d3.length) return { clues: picked, decoys: [d1[0], d2[0], d3[0]] };
  }
  return null;
}

// Grid: a board of 3x3 (or smaller) clubs where every square has an answer; rounds fill it square by square
function makeGrid(content, cand, free, taken, shownPlayers, st, diff, avoid, r, depth = 0) {
  if (depth > 3) return null;
  const ok = new Set(free('grid').filter(q => !taken.has(q.key)).map(q => q.pair.join('|')));
  if (!st.board || !st.cells.length) {
    st.board = buildBoard(content, cand, ok, avoid, diff, r);
    if (!st.board) return null;
    st.cells = shuffle(r, st.board.cells.filter(c => !c.filled));
    st.boardNo++;
  }
  const b = st.board;
  while (st.cells.length) {
    const cell = st.cells.shift();
    const [a, x] = [b.rows[cell.r], b.cols[cell.c]];
    const key = [a.id, x.id].sort().join('|');
    if (!ok.has(key)) continue;
    const answers = (cand.pairs.get(key) || []).filter(p => !shownPlayers.has(p.id));
    if (!answers.length) continue;
    const p = answers.sort((m, n) => n.fame - m.fame)[Math.floor(r() * Math.min(3, answers.length))];
    // decoys: famous players of one of the two clubs (tempting), but never both
    const both = q => q.clubs.includes(a.id) && q.clubs.includes(x.id);
    const pool = content.players.filter(q => q.img && q.id !== p.id && !both(q));
    const tempting = shuffle(r, pool.filter(q => (q.clubs.includes(a.id) || q.clubs.includes(x.id))).sort((m, n) => n.fame - m.fame).slice(0, 12));
    const wrong = [...tempting, ...shuffle(r, nearByFame(pool, p, 30))].filter((q, i, arr) => arr.indexOf(q) === i);
    const ch = choices(r, p, wrong);
    if (!ch) continue;
    const round = {
      k: 'grid', tw: null, key: qkey('g:' + key), diff, ms: TYPES.grid.ms, pid: p.id,
      board: { no: st.boardNo, rows: b.rows.map(clubCard), cols: b.cols.map(clubCard), filled: b.cells.filter(c => c.filled).map(c => ({ r: c.r, c: c.c, img: c.filled.img, name: c.filled.name })) },
      cell: [cell.r, cell.c],
      opts: ch.opts, optImg: ch.optImg, ans: ch.ans, rv: reveal(p, ch),
    };
    cell.filled = { img: 'data/img/' + p.img, name: p.nameEn };
    return round;
  }
  st.board = null;
  return makeGrid(content, cand, free, taken, shownPlayers, st, diff, avoid, r, depth + 1);
}

function buildBoard(content, cand, ok, avoid, diff, r) {
  const clubs = [...new Set([...ok].flatMap(k => k.split('|')))].map(id => content.clubById.get(id)).filter(c => c && (c.logo || c.colours));
  if (clubs.length < 4) return null;
  const has = (a, b) => ok.has([a.id, b.id].sort().join('|'));
  const focus = cand.d.focus;
  // easy boards use the best-known clubs
  const ranked = clubs.slice().sort((a, b) => b.fame - a.fame);
  const top = { easy: ranked.slice(0, 14), medium: ranked.slice(0, 24), hard: ranked }[diff];
  for (const [nr, nc] of [[3, 3], [2, 3], [2, 2]]) {
    for (let t = 0; t < 600; t++) {
      const pool = t < 300 ? top : ranked;
      const rows = [];
      if (focus) { const f = shuffle(r, pool.filter(c => focus.has(c.id)))[0] || shuffle(r, clubs.filter(c => focus.has(c.id)))[0]; if (f) rows.push(f); }
      for (const c of shuffle(r, pool)) { if (rows.length >= nr) break; if (!rows.includes(c)) rows.push(c); }
      const cols = [];
      for (const c of shuffle(r, pool)) {
        if (cols.length >= nc) break;
        if (rows.includes(c) || cols.includes(c)) continue;
        if (rows.every(rw => has(rw, c))) cols.push(c);
      }
      if (rows.length === nr && cols.length === nc) {
        const cells = [];
        for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) cells.push({ r: i, c: j, filled: null });
        return { rows, cols, cells };
      }
    }
  }
  return null;
}
