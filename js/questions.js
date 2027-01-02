// Builds the questions of a game from the open data. Pure: no DOM, no network.
// Every question has exactly one right answer (a fact from the data) and no typed answers: 4 choices in the
// rooms, 4 or 6 in the solo stages (js/solo.js).
//
// Pictures
//   photo   - a player's photo that clears up slowly: who is it?
//   crest   - a club's crest behind tiles that open one by one: which club?
//   ground  - a photo of a real stadium: whose is it?
// Players
//   career  - Career Path: the player's clubs turn over one by one, in order
//   guess   - Guess Who: player cards; a clue appears every few seconds and rules cards out
//   grid    - tic-tac-toe grid: clubs on the rows and columns; each round fills one square with the
//             one player who played for both clubs
//   missing - a career path with one club taken out: which one?
//   odd     - all but one of these players played for the club: who did not?
// Knowledge
//   flag    - which country does the player play for?
//   older   - which of these players was born first?
//   story   - a famous match told in a few lines: which match?

import { EVENT_TYPES, partsOf, bare } from './bank.js';

export const TYPES = {
  photo: { ms: 15000 }, crest: { ms: 15000 }, ground: { ms: 15000 },
  career: { ms: 20000 }, guess: { ms: 20000 }, grid: { ms: 15000 }, missing: { ms: 20000 }, odd: { ms: 15000 },
  flag: { ms: 12000 }, older: { ms: 15000 }, story: { ms: 20000 },
  know: { ms: 15000 }, scorer: { ms: 20000 }, champ: { ms: 15000 }, score: { ms: 20000 }, when: { ms: 20000 }, record: { ms: 15000 }, arab: { ms: 20000 },
};
export const ROUND_TYPES = ['photo', 'crest', 'ground', 'career', 'guess', 'grid', 'missing', 'odd', 'flag', 'older', 'story', ...EVENT_TYPES];
export const MIN_QUESTIONS = 12;   // a game type with fewer usable questions is greyed out
export const LENGTHS = [15, 24, 36];
export const PER_TYPE = 3;          // a room asks three questions of a type in a row, then moves to another type
export const DUEL_ROUNDS = 3;       // a duel between two players: best of three
export const DIFFS = ['easy', 'medium', 'hard'];
// Guess Who: when each of the 3 clues shows (ms after the question opens)
export const GUESS_AT = [0, 5000, 10000];
// the clubs of a career, the photo and the crest show little by little during the first part of the time
export const CAREER_SPAN = 0.6;
export const CLEAR_SPAN = 0.75;
export const TILES = 9;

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

// The name people use: "Real Madrid Club de Fútbol" -> "Real Madrid", "S.L. Benfica" -> "Benfica", "Bologna F.C. 1909" -> "Bologna"
const CLUB_NAMES = {
  'Club Atlético de Madrid': 'Atlético Madrid', 'Inter Milan': 'Inter', 'AC Milan': 'AC Milan', 'Olympique de Marseille': 'Marseille', 'Olympique Lyonnais': 'Lyon',
  'Athletic Club': 'Athletic Bilbao', 'Stade Rennais F.C.': 'Rennes', 'Deportivo de A Coruña': 'Deportivo La Coruña', 'Deportivo Alavés': 'Alavés', 'Real Betis Balompié': 'Real Betis',
  'RCD Espanyol de Barcelona': 'Espanyol', 'Racing de Santander': 'Racing Santander', 'RC Strasbourg Alsace': 'Strasbourg', 'Bayer 04 Leverkusen': 'Bayer Leverkusen',
  'Feyenoord Rotterdam': 'Feyenoord', 'Excelsior Rotterdam': 'Excelsior', 'Fenerbahçe Istanbul': 'Fenerbahçe', 'N.E.C.': 'NEC Nijmegen', 'Vitória S.C.': 'Vitória Guimarães',
  'G.D. Estoril Praia': 'Estoril', 'Crvena zvezda': 'Red Star Belgrade', 'Club Nacional de Football': 'Nacional (Uruguay)', 'C.D. Nacional': 'Nacional (Madeira)', 'TSV 1860 München': '1860 Munich',
  'Delfino Pescara 1936': 'Pescara', 'Montpellier Hérault Sport Club': 'Montpellier', 'S.C. Corinthians Paulista': 'Corinthians', 'Clube de Regatas do Flamengo': 'Flamengo',
  'CR Vasco da Gama': 'Vasco da Gama', 'Pakhtakor Tashkent FK': 'Pakhtakor', 'Hertha BSC': 'Hertha Berlin', 'Ars et Labor Ferrara Calcio': 'SPAL', 'Al Ahli SC': 'Al Ahli (Doha)', 'Sporting CP': 'Sporting CP', 'PSV Eindhoven': 'PSV Eindhoven', 'D.C. United': 'D.C. United',
};
// a bare city name would say nothing (or name another club): these keep their letters
const KEEP = new Set(['Paris FC', 'Toronto FC', 'Los Angeles FC', 'New York City FC', 'FC Dallas', 'FC Cincinnati', 'Charlotte FC', 'Nashville SC', 'CF Montréal', 'FC Tokyo', 'FC Seoul', 'Sydney FC', 'Karlsruher SC', 'Kuwait SC', 'Qatar SC', 'NK Zagreb']);
const BEFORE = /^(1\. (FC|FSV)|FC|AFC|ACF|AS|SS|US|UC|SC|SSC|OGC|AJ|ES|GD|CS|CF|CD|SD|UD|RC|RCD|RSC|KRC|SBV|SL|SK|SV|CA|FK|NK|PFC|GNK|HŠK|VfL|VfB|TSG|TSV|1\.|1[89]\d\d|Club Atlético|Clube Atlético(?= Paranaense)|Clube|Girondins de|Club Social y Deportivo|Sociedade Esportiva|Sport Club do|Esporte Clube) /u;
const AFTER = / (Club de Fútbol|Football Club|Futebol Clube|Sports Club|Sport Club|FC|CF|AFC|SFC|CFC|SC|AC|BC|EC|SK|JK|FK|KV|FR|UD|OSC|SCO|SAD|SpA|FBPA|Calcio|1[89]\d\d|20\d\d)$/u;
export function clubName(nameEn) {
  if (!nameEn) return '';
  if (CLUB_NAMES[nameEn]) return CLUB_NAMES[nameEn];
  let n = nameEn.replace(/(?<![\p{L}])((?:\p{Lu}\.){2,4}\p{Lu}?)(?!\p{L})/gu, m => m.replace(/\./g, '')); // "S.L." -> "SL"
  if (KEEP.has(n)) return n;
  for (let i = 0; i < 4; i++) {
    const m = n.replace(AFTER, '').replace(BEFORE, '').trim();
    if (m === n || m.length < 3) break;
    n = m;
  }
  return n;
}
const clubCard = c => ({ id: c.id, name: clubName(c.nameEn), logo: c.logo || null, colours: c.colours || null });

// the AFC countries (Wikidata ids): the Asian Cup pack is the players from these
export const AFC = ['Q796', 'Q851', 'Q17', 'Q884', 'Q794', 'Q408', 'Q846', 'Q878', 'Q810', 'Q265', 'Q842', 'Q398', 'Q817',
  'Q858', 'Q219060', 'Q148', 'Q252', 'Q869', 'Q881', 'Q822', 'Q813', 'Q863', 'Q805', 'Q423', 'Q668', 'Q833'];
export const ASIA = 'asia';

// ---------- subjects ----------
// subject = { ids: [] }            -> the most famous players and clubs
// subject = { ids: ['*'] }          -> everything the site has, mixed
// subject = { ids: ['asia'] }       -> the Asian Cup pack: players from the AFC countries
// subject = { ids: ['Q7156', ...] } -> up to 5 clubs or leagues (one = a single subject, more = a mix)
export function subjectLabel(content, subject) {
  const ids = subject?.ids || [];
  if (!ids.length) return 'الأشهر';
  if (ids.includes('*')) return 'ميكس من كل شي';
  if (ids.includes(ASIA)) return 'كأس آسيا';
  return ids.map(id => { const s = findSubject(content, id); return s ? clubName(s.nameEn) : id; }).join(' + ');
}
export function findSubject(content, id) {
  return content.clubs.find(c => c.id === id) || content.leagues.find(l => l.id === id) || null;
}

export function subjectData(content, subject) {
  const ids = subject?.ids || [];
  const hasImg = p => !!p.img;
  if (ids.includes('*')) {
    return { players: content.players.filter(hasImg), clubs: content.clubs, focus: null, matches: content.story.matches, events: () => true };
  }
  if (!ids.length) {
    return { players: content.players.filter(hasImg).slice(0, 200), clubs: content.clubs.slice(0, 60), focus: null, matches: content.story.matches, events: q => q.fame >= 450 };
  }
  if (ids.includes(ASIA)) {
    const afc = new Set(AFC);
    const players = content.players.filter(p => hasImg(p) && afc.has(p.country?.id));
    const clubIds = new Set(players.flatMap(p => p.clubs));
    return { players, clubs: content.clubs.filter(c => clubIds.has(c.id)), focus: null, matches: [], events: q => /آسيا|السعودي|كأس الخليج/.test(q.text) };
  }
  const clubIds = new Set();
  for (const id of ids) {
    const lg = content.leagues.find(l => l.id === id);
    if (lg) lg.clubs.forEach(c => clubIds.add(c)); else clubIds.add(id);
  }
  // events about these clubs: their name is in the question or it is the answer
  const names = new Set(content.clubs.filter(c => clubIds.has(c.id)).flatMap(c => [clubName(c.nameEn), c.nameEn]));
  if (names.has('Inter')) names.add('Inter Milan');
  return {
    events: q => names.has(q.right) || (q.text.match(/\{[^}]+\}/g) || []).some(n => names.has(n.slice(1, -1))),
    players: content.players.filter(p => p.img && p.clubs.some(c => clubIds.has(c))),
    clubs: content.clubs.filter(c => clubIds.has(c.id)),
    focus: clubIds,   // grid squares must involve one of these clubs
    matches: [],
  };
}

// ---------- the facts the games ask about ----------
const POS = { gk: 'حارس مرمى', df: 'مدافع', mf: 'لاعب وسط', fw: 'مهاجم' };
// flags set by hand in scripts/curated.mjs: far = the photo hides the face, mgr = known as a manager, w = women's football
const plays = p => !p.mgr && !p.w;
const known = (content, p) => p.clubs.map(c => content.clubById.get(c)).filter(Boolean);
const placesOf = (content, p) => new Set(known(content, p).map(c => c.country?.id).filter(Boolean));

// every clue that is true for player p (Guess Who)
export function cluesFor(content, p) {
  index(content);
  const out = [];
  if (p.pos && !p.lines) out.push({ t: 'pos', v: p.pos, text: 'مركزه: ' + POS[p.pos] });
  if (p.born) { const d = Math.floor(p.born / 10) * 10; out.push({ t: 'decade', v: d, text: `من مواليد \u2066${d}–${d + 9}\u2069` }); }
  if (p.country) out.push({ t: 'country', v: p.country.id, text: 'من ' + p.country.ar });
  const seen = new Set();
  for (const c of known(content, p)) {
    if (c.country && !seen.has(c.country.id)) { seen.add(c.country.id); out.push({ t: 'place', v: c.country.id, text: 'لعب لنادي في ' + c.country.ar }); }
  }
  for (const c of known(content, p)) if (c.fame >= 30) out.push({ t: 'club', v: c.id, text: 'لعب في ' + clubName(c.nameEn) });
  return out;
}
// true, false, or null when the data can't say (such a player is never ruled out by the clue)
export function fits(content, p, clue) {
  if (clue.t === 'pos') { const l = p.lines || (p.pos ? [p.pos] : null); return l ? l.includes(clue.v) : null; }
  if (clue.t === 'decade') return p.born ? Math.floor(p.born / 10) * 10 === clue.v : null;
  if (clue.t === 'country') return p.country?.id === clue.v ? true : p.also?.includes(clue.v) || !p.country ? null : false;
  if (clue.t === 'place') return placesOf(content, p).has(clue.v);
  if (clue.t === 'club') return p.clubs.includes(clue.v);
  return null;
}
const guessable = p => p.img && p.pos && p.born && p.country && plays(p);

// grid squares: every pair of clubs that share at least one player
function gridPairs(content, d) {
  const inPool = new Set(d.clubs.map(c => c.id));
  // a single club as the subject: its square partners are the clubs its players also played for
  if (d.focus) for (const p of d.players) for (const c of p.clubs) { const cl = content.clubById.get(c); if (cl && cl.fame >= 20) inPool.add(c); }
  const pairs = new Map(); // "A|B" -> [players]
  for (const p of d.players) {
    if (!plays(p)) continue;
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

export function index(content) {
  if (content.clubById) return;
  content.clubById = new Map(content.clubs.map(c => [c.id, c]));
  content.leagueById = new Map(content.leagues.map(l => [l.id, l]));
  content.squad = new Map(); // club id -> its players with a photo, the best known first
  for (const p of content.players) if (p.img && plays(p)) for (const c of new Set(p.clubs)) { if (!content.squad.has(c)) content.squad.set(c, []); content.squad.get(c).push(p); }
  for (const l of content.squad.values()) l.sort((a, b) => b.fame - a.fame);
  content.playerByName = new Map([...content.players].sort((a, b) => a.fame - b.fame).map(p => [p.nameEn, p]));
  content.candCache = new Map();
}

// every question a set of players, clubs and matches can give, per type (cheap: nothing is built yet)
export function questionsFrom(content, d) {
  index(content);
  const path = p => known(content, p);
  const flagOf = p => content.countries?.[p.country?.id]?.flag;
  const fameOf = id => content.clubById.get(id)?.fame || 0;
  const pairs = gridPairs(content, d);
  const by = (tag, list) => list.map(p => ({ key: qkey(tag + ':' + p.id), player: p, fame: p.fame }));
  const ofClubs = (tag, list) => list.map(c => ({ key: qkey(tag + ':' + c.id), club: c, fame: c.fame }));
  return {
    d, pairs,
    photo: by('p', d.players.filter(p => p.img && !p.far && !p.w)),
    crest: ofClubs('b', d.clubs.filter(c => c.logo)),
    ground: ofClubs('s', d.clubs.filter(c => c.logo && c.ground?.img && !c.ground.off)),
    career: by('c', d.players.filter(p => plays(p) && path(p).length >= 3)),
    guess: by('w', d.players.filter(guessable)),
    grid: [...pairs.keys()].map(k => ({ key: qkey('g:' + k), pair: k.split('|'), fame: Math.min(...k.split('|').map(fameOf)) })),
    missing: by('m', d.players.filter(p => plays(p) && path(p).length >= 3 && path(p).some(c => c.logo))),
    odd: ofClubs('o', d.clubs.filter(c => c.logo && (content.squad.get(c.id)?.length || 0) >= 3)),
    flag: by('f', d.players.filter(p => p.img && flagOf(p))),
    older: by('a', d.players.filter(p => p.img && p.born && p.born <= 2000)),
    story: (d.matches || []).map(m => ({ key: qkey('x:' + m.id), match: m, fame: -(m.lvl || 2) })),
    ...Object.fromEntries(EVENT_TYPES.map(t => [t, d.events && content.bank ? content.bank.by[t].filter(d.events).map(q => ({ key: 'e' + q.key, ev: q, fame: q.fame })) : []])),
  };
}
function candidates(content, subject) {
  index(content);
  const id = (subject?.ids || []).join(',');
  const hit = content.candCache.get(id);
  if (hit) return hit;
  const c = questionsFrom(content, subjectData(content, subject));
  if (content.candCache.size > 5) content.candCache.clear();
  content.candCache.set(id, c);
  return c;
}

// how many unused questions each game type has (for greying out)
export function availability(content, subject, used = new Set(), blocked = new Set()) {
  const c = candidates(content, subject);
  const out = {};
  for (const t of ROUND_TYPES) out[t] = c[t].filter(q => !used.has(q.key) && !blocked.has(q.key)).length;
  return out;
}

// ---------- wrong choices ----------
// Players about as famous and of about the same age; harder questions add team-mates and compatriots.
function rivals(pool, p, need, diff, r, ok = () => true) {
  const near = pool.filter(x => x.id !== p.id && x.img && x.nameEn !== p.nameEn && ok(x));
  const score = x => {
    const gap = Math.abs((x.born || 1985) - (p.born || 1985));
    let s = gap > 14 ? -4 : gap > 7 ? -1.5 : 0;
    s -= Math.min(2.5, Math.abs(Math.log((x.fame || 1) / (p.fame || 1))) * 1.8);
    if (diff !== 'easy') {
      const w = diff === 'hard' ? 1.6 : .8;
      if (x.country && x.country.id === p.country?.id) s += w;
      if (x.clubs.some(c => p.clubs.includes(c))) s += w;
      if (x.pos && x.pos === p.pos) s += w / 2;
    }
    return s + r() * (diff === 'hard' ? 1.6 : 2.4);
  };
  return distinct(near.map(x => [score(x), x]).sort((a, b) => b[0] - a[0]).map(x => x[1]), need, x => x.nameEn);
}
// Clubs about as famous; harder questions add clubs of the same country and the same colours.
function clubRivals(pool, c, need, diff, r, ok = () => true) {
  const hue = new Set(c.colours || []);
  const near = pool.filter(x => x.id !== c.id && x.logo && x.logo !== c.logo && ok(x));
  const score = x => {
    let s = -Math.min(2.5, Math.abs(Math.log((x.fame || 1) / (c.fame || 1))) * 1.6);
    if (diff !== 'easy') {
      const w = diff === 'hard' ? 1.8 : .9;
      if (x.country && x.country.id === c.country?.id) s += w;
      if ((x.colours || []).some(h => hue.has(h))) s += w / 2;
    }
    return s + r() * (diff === 'hard' ? 1.4 : 2.6);
  };
  return distinct(near.map(x => [score(x), x]).sort((a, b) => b[0] - a[0]).map(x => x[1]), need, x => clubName(x.nameEn));
}
function distinct(list, need, name) {
  const out = [], seen = new Set();
  for (const x of list) { const n = name(x); if (seen.has(n)) continue; seen.add(n); out.push(x); if (out.length === need) break; }
  return out;
}

const pic = p => 'data/img/' + p.img;
// the choices as players with their photos (a credit for every photo shown)
function playerChoices(r, right, wrong, n) {
  if (wrong.length < n - 1) return null;
  const all = shuffle(r, [right, ...wrong.slice(0, n - 1)]);
  if (new Set(all.map(p => p.nameEn)).size < n) return null;
  return { opts: all.map(p => p.nameEn), optImg: all.map(pic), ans: all.indexOf(right), credits: all.map(p => p.credit), all };
}
function clubChoices(r, right, wrong, n, logos = true) {
  if (wrong.length < n - 1) return null;
  const all = shuffle(r, [right, ...wrong.slice(0, n - 1)]);
  const names = all.map(c => clubName(c.nameEn));
  if (new Set(names).size < n) return null;
  return { opts: names, ...(logos ? { optLogo: all.map(c => c.logo) } : {}), ans: all.indexOf(right) };
}
const reveal = (p, ch) => ({ name: p.nameEn, img: pic(p), credit: p.credit, credits: ch.credits });
const revealClub = c => ({ name: clubName(c.nameEn), logo: c.logo });
const pathIds = clubs => clubs.map(c => c.id).join('>');

// ---------- one question of each type ----------
// q: a candidate from questionsFrom. o: { r, n: how many choices, diff, players, clubs: where wrong choices come from }
// Returns the round without k/key/diff/ms, or null when this candidate can't make a fair question.
const MAKE = {
  photo(content, { player: p }, { r, n, diff, players }) {
    const wrong = rivals(players, p, n - 1, diff, r, x => !x.w && !!x.mgr === !!p.mgr);
    const more = wrong.length < n - 1 ? [...wrong, ...rivals(content.players.slice(0, 300), p, n * 2, diff, r, x => !x.w && !wrong.some(w => w.nameEn === x.nameEn))] : wrong;
    if (more.length < n - 1) return null;
    const names = shuffle(r, [p.nameEn, ...more.slice(0, n - 1).map(x => x.nameEn)]);
    return { pid: p.id, img: pic(p), opts: names, ans: names.indexOf(p.nameEn), rv: { name: p.nameEn, img: pic(p), credit: p.credit, credits: [p.credit] } };
  },
  crest(content, { club: c }, { r, n, diff, clubs }) {
    const ch = clubChoices(r, c, clubRivals(clubs, c, n - 1, diff, r), n, false);
    return ch && { cid: c.id, logo: c.logo, order: shuffle(r, Array.from({ length: TILES }, (_, i) => i)), opts: ch.opts, ans: ch.ans, rv: revealClub(c) };
  },
  ground(content, { club: c }, { r, n, diff, clubs }) {
    const ch = clubChoices(r, c, clubRivals(clubs, c, n - 1, diff, r, x => !c.ground.also?.includes(x.id)), n);
    return ch && { cid: c.id, img: pic(c.ground), opts: ch.opts, optLogo: ch.optLogo, ans: ch.ans, rv: { ...revealClub(c), ground: c.ground.nameEn, credit: c.ground.credit, credits: [c.ground.credit] } };
  },
  career(content, { player: p }, { r, n, diff, players }) {
    const clubs = known(content, p).slice(-8);
    const ids = pathIds(clubs);
    // wrong choices: similar players who may share a club (tempting) but never the whole path
    const wrong = rivals(players, p, n - 1, diff === 'easy' ? 'medium' : 'hard', r, x => plays(x) && pathIds(known(content, x).slice(-8)) !== ids && !clubs.every(c => x.clubs.includes(c.id)));
    const ch = playerChoices(r, p, wrong, n);
    return ch && { pid: p.id, clubs: clubs.map(clubCard), opts: ch.opts, optImg: ch.optImg, ans: ch.ans, rv: reveal(p, ch) };
  },
  guess(content, { player: p }, { r, n, players }) {
    const pool = players.filter(x => guessable(x) && x.id !== p.id).sort((a, b) => Math.abs(a.fame - p.fame) - Math.abs(b.fame - p.fame)).slice(0, 140);
    const g = guessWho(content, p, pool, r, n);
    const ch = g && playerChoices(r, p, g.decoys, n);
    return ch && { pid: p.id, clues: g.clues.map(c => c.text), clueAt: GUESS_AT, opts: ch.opts, optImg: ch.optImg, ans: ch.ans, rv: reveal(p, ch) };
  },
  missing(content, { player: p }, { r, n, diff, clubs }) {
    const path = known(content, p).slice(-7);
    const can = path.filter(c => c.logo);
    if (path.length < 3 || !can.length) return null;
    // easy: the best-known club of the path is the one taken out
    const c = diff === 'easy' ? can.slice().sort((a, b) => b.fame - a.fame)[0] : can[Math.floor(r() * can.length)];
    const ch = clubChoices(r, c, clubRivals(clubs, c, n - 1, diff, r, x => !p.clubs.includes(x.id)), n);
    if (!ch) return null;
    const hole = path.indexOf(c);
    return {
      pid: p.id, cid: c.id, player: { name: p.nameEn, img: pic(p) }, clubs: path.map((x, i) => (i === hole ? null : clubCard(x))), hole,
      opts: ch.opts, optLogo: ch.optLogo, ans: ch.ans, rv: { ...revealClub(c), club: clubCard(c), credit: p.credit, credits: [p.credit] },
    };
  },
  odd(content, { club: c }, { r, n, diff, players }) {
    const squad = (content.squad.get(c.id) || []).slice(0, { easy: 8, medium: 12, hard: 20 }[diff]);
    if (squad.length < n - 1) return null;
    const ins = shuffle(r, squad).slice(0, n - 1);
    const star = ins[0];
    // the one who never played there: about as famous, from a club of the same country when it is harder
    const out = rivals(players, star, 1, diff, r, x => plays(x) && !x.clubs.includes(c.id) && (diff === 'easy' || placesOf(content, x).has(c.country?.id)))[0]
      || rivals(players, star, 1, diff, r, x => plays(x) && !x.clubs.includes(c.id))[0];
    const ch = out && playerChoices(r, out, ins, n);
    return ch && { cid: c.id, pid: out.id, club: clubCard(c), opts: ch.opts, optImg: ch.optImg, ans: ch.ans, rv: { ...reveal(out, ch), club: clubName(c.nameEn) } };
  },
  flag(content, { player: p }, { r, n, diff }) {
    const all = Object.entries(content.countries || {}).filter(([, c]) => c.flag);
    const right = all.find(([id]) => id === p.country?.id);
    if (!right) return null;
    const not = new Set([p.country.id, ...(p.also || [])]);
    const pool = all.filter(([id, c]) => !not.has(id) && c.ar !== right[1].ar);
    const zone = pool.filter(([, c]) => c.zone === right[1].zone);
    const wrong = [...shuffle(r, zone).slice(0, diff === 'easy' ? 1 : diff === 'medium' ? 2 : n), ...shuffle(r, pool)];
    const picked = distinct(wrong, n - 1, ([, c]) => c.ar).map(x => x[1]);
    if (picked.length < n - 1) return null;
    const opts = shuffle(r, [right[1], ...picked]);
    return { pid: p.id, player: { name: p.nameEn, img: pic(p) }, opts: opts.map(c => c.ar), optLogo: opts.map(c => c.flag), ans: opts.indexOf(right[1]), rv: { name: right[1].ar, logo: right[1].flag, credit: p.credit, credits: [p.credit] } };
  },
  older(content, { player: p }, { r, n, diff, players }) {
    const gap = { easy: 7, medium: 4, hard: 2 }[diff];
    const younger = players.filter(x => x.id !== p.id && x.img && x.born && x.born >= p.born + gap && x.born <= p.born + gap + (diff === 'easy' ? 22 : 12));
    const ch = playerChoices(r, p, distinct(shuffle(r, younger.sort((a, b) => Math.abs(a.fame - p.fame) - Math.abs(b.fame - p.fame)).slice(0, 30)), n - 1, x => x.nameEn), n);
    return ch && { pid: p.id, opts: ch.opts, optImg: ch.optImg, ans: ch.ans, rv: { ...reveal(p, ch), years: ch.all.map(x => x.born) } };
  },
  story(content, { match: m }, { r, n }) {
    const all = content.story.matches.filter(x => x.id !== m.id);
    const wrong = [...shuffle(r, all.filter(x => x.kind === m.kind)), ...shuffle(r, all.filter(x => x.kind !== m.kind))].slice(0, n - 1);
    const opts = shuffle(r, [m, ...wrong]);
    return { text: m.text, opts: opts.map(x => x.label), ans: opts.indexOf(m), rv: { name: m.label, score: m.score } };
  },
};
// Questions about events come ready from the bank (js/bank.js): the text, the answer and wrong answers that were checked.
export function eventRound(content, { ev: q }, { r, n }) {
  const opts = shuffle(r, [q.right, ...shuffle(r, q.wrong).slice(0, n - 1)]);
  if (opts.length < n) return null;
  const L = content.bank.logos, p = partsOf(q.text);
  const star = content.playerByName.get(q.right), img = star?.img && !star.far ? star : null;
  return {
    pid: q.about, text: q.text, opts, ans: opts.indexOf(q.right),
    ...(p.a ? { tl: [L[bare(p.a)] || null, L[bare(p.b)] || null] } : {}),
    ...(opts.every(o => L[o]) ? { optLogo: opts.map(o => L[o]) } : {}),
    rv: { name: q.right, ...(L[q.right] ? { logo: L[q.right] } : {}), ...(img ? { img: pic(img), credit: img.credit, credits: [img.credit] } : {}) },
  };
}
for (const t of EVENT_TYPES) MAKE[t] = eventRound;

// one finished round. pid / cid say who the answer is, so a game doesn't ask about the same player or club twice.
export function buildQuestion(content, k, q, { r, n = 4, diff = 'medium', players = content.players, clubs = content.clubs } = {}) {
  index(content);
  const body = MAKE[k](content, q, { r, n, diff, players, clubs });
  return body ? { k, key: q.key, diff, ms: TYPES[k].ms, ...body } : null;
}

// Guess Who: three clues that are all true for the answer; each one rules out more cards, and after the last
// one only the answer is left (1 + 1 + 1 cards out of 4, or 2 + 2 + 1 out of 6)
function guessWho(content, p, pool, r, n = 4) {
  const outs = n >= 6 ? [2, 2, 1] : [1, 1, 1];
  const all = cluesFor(content, p);
  const order = [['pos', 'decade', 'place'], ['place', 'decade', 'country', 'pos'], ['country', 'club', 'place']];
  for (let tries = 0; tries < 60; tries++) {
    const picked = [];
    for (const types of order) {
      const opts = all.filter(c => types.includes(c.t) && !picked.some(x => x.t === c.t));
      if (!opts.length) break;
      picked.push(opts[Math.floor(r() * opts.length)]);
    }
    if (picked.length < 3) continue;
    const f = (x, c) => fits(content, x, c);
    let left = pool, ok = true;
    const decoys = [];
    picked.forEach((c, i) => {
      const gone = shuffle(r, left.filter(x => f(x, c) === false));
      if (gone.length < outs[i]) ok = false;
      decoys.push(...gone.slice(0, outs[i]));
      left = left.filter(x => f(x, c) === true);
    });
    if (ok) return { clues: picked, decoys };
  }
  return null;
}

// ---------- building one room game ----------
// settings = { games: [] (all of them) or a list of types, length, subject }
// used: keys already played in this room (never again); avoid: keys players' phones saw lately (avoided if possible)
export const typesOf = s => (s?.games?.length ? s.games.filter(t => ROUND_TYPES.includes(t)) : ROUND_TYPES);
// per: how many questions of a type come in a row. duels: rounds for up to two duels are put in between, marked du: 1 or 2
// (half-way, and at three quarters of a longer game); js/engine.js decides who plays them.
export function planGame(content, settings, { used = new Set(), avoid = new Set(), blocked = new Set(), per = 1, duels = false, r }) {
  for (let i = 0; i < 6; i++) r(); // the first numbers of near seeds are alike
  const cand = candidates(content, settings.subject);
  const free = t => cand[t].filter(q => !used.has(q.key) && !blocked.has(q.key));
  const types = typesOf(settings).filter(t => free(t).length >= MIN_QUESTIONS);
  if (!types.length) return null;
  const n = Math.min(settings.length || 10, types.reduce((s, t) => s + free(t).length, 0));

  let seq = [];
  while (seq.length < n) {
    const lap = shuffle(r, types);
    if (per > 1 && lap.length > 1 && lap[0] === seq.at(-1)) lap.push(lap.shift()); // not the same type twice in a row
    seq.push(...lap.flatMap(t => Array(per).fill(t)));
  }
  seq = seq.slice(0, n);

  const players = cand.d.players.length >= 40 ? cand.d.players : content.players.slice(0, 250);
  const withCrest = cand.d.clubs.filter(c => c.logo);
  const clubs = withCrest.length >= 14 ? withCrest : content.clubs.slice(0, 90);
  const taken = new Set();        // question keys in this game
  const shown = new Set();        // a player or club is the answer once per game
  let st = { board: null, cells: [], boardNo: 0 };
  const one = (k, diff) => {
    const make = t => (t === 'grid' ? makeGrid(content, cand, free, taken, shown, st, diff, avoid, r)
      : makeOne(content, t, free(t).filter(q => !taken.has(q.key) && !shown.has((q.player || q.club)?.id || q.ev?.about)), diff, avoid, r, players, clubs, shown));
    let round = make(k);
    for (const t of shuffle(r, types)) { if (round) break; round = make(t); } // a type that ran dry gives its round to another
    if (!round) return null;
    taken.add(round.key);
    for (const id of [round.pid, round.cid]) if (id) shown.add(id);
    delete round.pid; delete round.cid;
    return round;
  };
  const rounds = seq.map((k, i) => one(k, DIFFS[Math.min(2, Math.floor((3 * i) / n))])).filter(Boolean);
  if (duels && rounds.length >= 12) {
    const at = share => Math.round((rounds.length * share) / per) * per, places = [at(1 / 2), ...(rounds.length >= 21 ? [at(3 / 4)] : [])];
    const sets = places.map(() => {
      st = { board: null, cells: [], boardNo: st.boardNo }; // its own grid: the game's grid has answers of later rounds
      const mix = shuffle(r, types);
      return Array.from({ length: DUEL_ROUNDS }, (_, i) => one(mix[i % mix.length], 'easy'));
    });
    for (let i = places.length - 1; i >= 0; i--) if (sets[i].every(Boolean)) rounds.splice(places[i], 0, ...sets[i].map(x => ({ ...x, du: i + 1 })));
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
  const inBand = new Set(band);
  const fresh = band.filter(q => !avoid.has(q.key));
  const rest = sorted.filter(q => !avoid.has(q.key) && !inBand.has(q));
  // try the right band first (fresh questions first), then everything else
  return [...shuffle(r, fresh), ...shuffle(r, rest), ...shuffle(r, band.filter(q => avoid.has(q.key)))];
}
function makeOne(content, k, list, diff, avoid, r, players, clubs, shown) {
  for (const q of byDiff(r, list, diff, avoid).slice(0, 40)) {
    const round = buildQuestion(content, k, q, { r, n: 4, diff, players, clubs });
    if (round && !shown.has(round.pid)) return round;
  }
  return null;
}

// ---------- the grid ----------
// A board of 3x3 (or smaller) clubs where every square has an answer; rounds fill it square by square
function makeGrid(content, cand, free, taken, shown, st, diff, avoid, r, depth = 0) {
  if (depth > 3) return null;
  const ok = new Set(free('grid').filter(q => !taken.has(q.key)).map(q => q.pair.join('|')));
  if (!st.board || !st.cells.length) {
    st.board = buildBoard(content, cand, ok, diff, r);
    if (!st.board) return null;
    st.cells = shuffle(r, st.board.cells.filter(c => !c.filled));
    st.boardNo++;
  }
  while (st.cells.length) {
    const cell = st.cells.shift();
    const round = gridRound(content, cand.pairs, st.board, st.boardNo, cell, { ok, shown, diff, r, n: 4 });
    if (round) return round;
  }
  st.board = null;
  return makeGrid(content, cand, free, taken, shown, st, diff, avoid, r, depth + 1);
}
// one square of the board; the square is filled afterwards, so the next rounds show it
function gridRound(content, pairs, b, no, cell, { ok, shown, diff, r, n }) {
  const [a, x] = [b.rows[cell.r], b.cols[cell.c]];
  const key = [a.id, x.id].sort().join('|');
  if (ok && !ok.has(key)) return null;
  const answers = (pairs.get(key) || []).filter(p => !shown.has(p.id));
  if (!answers.length) return null;
  const p = answers.slice().sort((m, q) => q.fame - m.fame)[Math.floor(r() * Math.min(3, answers.length))];
  // wrong choices: famous players of one of the two clubs (tempting), but never both
  const both = q => q.clubs.includes(a.id) && q.clubs.includes(x.id);
  const pool = content.players.filter(q => q.img && plays(q) && q.id !== p.id && !both(q));
  const tempting = shuffle(r, pool.filter(q => q.clubs.includes(a.id) || q.clubs.includes(x.id)).sort((m, q) => q.fame - m.fame).slice(0, 12));
  const near = shuffle(r, pool.slice().sort((m, q) => Math.abs(m.fame - p.fame) - Math.abs(q.fame - p.fame)).slice(0, 30));
  const ch = playerChoices(r, p, distinct([...tempting, ...near], n - 1, q => q.nameEn), n);
  if (!ch) return null;
  const round = {
    k: 'grid', key: qkey('g:' + key), diff, ms: TYPES.grid.ms, pid: p.id,
    board: { no, rows: b.rows.map(clubCard), cols: b.cols.map(clubCard), filled: b.cells.filter(c => c.filled).map(c => ({ r: c.r, c: c.c, img: c.filled.img, name: c.filled.name })) },
    cell: [cell.r, cell.c],
    opts: ch.opts, optImg: ch.optImg, ans: ch.ans, rv: reveal(p, ch),
  };
  cell.filled = { img: pic(p), name: p.nameEn };
  return round;
}

function buildBoard(content, cand, ok, diff, r, { shapes = [[3, 3], [2, 3], [2, 2]], tops = { easy: 14, medium: 24, hard: Infinity }, logosOnly = false } = {}) {
  const clubs = [...new Set([...ok].flatMap(k => k.split('|')))].map(id => content.clubById.get(id)).filter(c => c && (c.logo || (!logosOnly && c.colours)));
  if (clubs.length < 4) return null;
  const has = (a, b) => ok.has([a.id, b.id].sort().join('|'));
  const focus = cand.d.focus;
  // easy boards use the best-known clubs
  const ranked = clubs.slice().sort((a, b) => b.fame - a.fame);
  const top = ranked.slice(0, tops[diff]);
  for (const [nr, nc] of shapes) {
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
// a solo grid stage: `count` squares of one 3x3 board
export function gridStage(content, cand, { r, n = 4, diff = 'easy', count = 5, top = 14 }) {
  const ok = new Set(cand.pairs.keys());
  for (let t = 0; t < 6; t++) {
    const board = buildBoard(content, cand, ok, diff, r, { shapes: [[3, 3]], tops: { [diff]: top }, logosOnly: true });
    if (!board) return null;
    const shown = new Set(), rounds = [];
    for (const cell of shuffle(r, board.cells)) {
      const round = gridRound(content, cand.pairs, board, 1, cell, { shown, diff, r, n });
      if (!round) continue;
      shown.add(round.pid); delete round.pid;
      rounds.push(round);
      if (rounds.length === count) return rounds;
    }
  }
  return null;
}
