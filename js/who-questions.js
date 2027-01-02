// "Who is my player": the ready questions, and the 48 players of a board. Pure: no DOM, no network (tests/who.test.js).
// A question is true or false for every player, from the same facts his card shows (data/who.json).

// cats: English Wikipedia's categories (scripts/fetch-who.mjs)
export const LEAGUES = [
  ['eng', 'الدوري الإنجليزي', 'Premier League players'], ['esp', 'الدوري الإسباني', 'La Liga players'], ['ita', 'الدوري الإيطالي', 'Serie A players'],
  ['ger', 'الدوري الألماني', 'Bundesliga players'], ['fra', 'الدوري الفرنسي', 'Ligue 1 players'], ['ned', 'الدوري الهولندي', 'Eredivisie players'],
  ['por', 'الدوري البرتغالي', 'Primeira Liga players'], ['tur', 'الدوري التركي', 'Süper Lig players'], ['ksa', 'الدوري السعودي', 'Saudi Pro League players'],
  ['qat', 'الدوري القطري', 'Qatar Stars League players'], ['uae', 'الدوري الإماراتي', 'UAE Pro League players'],
  ['irq', 'الدوري العراقي', 'Iraq Stars League players'], ['usa', 'الدوري الأمريكي', 'Major League Soccer players'],
  ['bra', 'الدوري البرازيلي', 'Campeonato Brasileiro Série A players'], ['arg', 'الدوري الأرجنتيني', 'Argentine Primera División players'],
  ['jpn', 'الدوري الياباني', 'J1 League players'], ['kor', 'الدوري الكوري', 'K League 1 players'], ['chn', 'الدوري الصيني', 'Chinese Super League players'],
  ['bel', 'الدوري البلجيكي', 'Belgian Pro League players'], ['sco', 'الدوري الإسكتلندي', 'Scottish Premier League players', 'Scottish Professional Football League players', 'Scottish Football League players'],
  ['rus', 'الدوري الروسي', 'Russian Premier League players'], ['gre', 'الدوري اليوناني', 'Super League Greece players'], ['aus', 'الدوري الأسترالي', 'A-League Men players'],
  ['irn', 'الدوري الإيراني', 'Persian Gulf Pro League players'], ['mex', 'الدوري المكسيكي', 'Liga MX players'], ['ind', 'الدوري الهندي', 'Indian Super League players'],
  ['uzb', 'الدوري الأوزبكي', 'Uzbekistan Super League players'], ['tha', 'الدوري التايلندي', 'Thai League 1 players'], ['idn', 'الدوري الإندونيسي', 'Super League (Indonesia) players'],
  ['mys', 'الدوري الماليزي', 'Malaysia Super League players'], ['ukr', 'الدوري الأوكراني', 'Ukrainian Premier League players'], ['cro', 'الدوري الكرواتي', 'Croatian Football League players'],
  ['aut', 'الدوري النمساوي', 'Austrian Football Bundesliga players'], ['sui', 'الدوري السويسري', 'Swiss Super League players'], ['egy', 'الدوري المصري', 'Egyptian Premier League players'],
].map(([id, ar, ...cats]) => ({ id, ar, cats }));

// England's first division before 1992 has another category: scripts/fetch-who.mjs adds it to 'eng'
export const OLD_ENGLAND = 'English Football League players';

export const TITLES = [
  ['wc', 'فاز بكأس العالم', 'FIFA World Cup–winning players'], ['ucl', 'فاز بدوري أبطال أوروبا', 'UEFA Champions League–winning players'],
  ['euro', 'فاز بكأس أوروبا للمنتخبات', 'UEFA European Championship–winning players'], ['copa', 'فاز بكوبا أمريكا', 'Copa América–winning players'],
  ['uel', 'فاز بالدوري الأوروبي', 'UEFA Europa League–winning players'], ['asia', 'فاز بكأس آسيا', 'AFC Asian Cup–winning players'],
  ['afcon', 'فاز بكأس أفريقيا', 'Africa Cup of Nations–winning players'], ['ballon', 'فاز بالكرة الذهبية', "Ballon d'Or winners"],
  ['cap100', 'لعب 100 مباراة أو أكثر ويا منتخبه', "FIFA Men's Century Club"], ['oly', 'لعب بالأولمبياد', ...[1988, 1992, 1996, 2000, 2004, 2008, 2012, 2016, 2020, 2024].map(y => `Footballers at the ${y} Summer Olympics`)],
  ['golden', 'فاز بجائزة الفتى الذهبي', 'Golden Boy winners'],
].map(([id, ar, ...cats]) => ({ id, ar, cats }));

// ---------- the questions ----------
const POS = { gk: 'حارس مرمى', df: 'مدافع', mf: 'وسط', fw: 'مهاجم' };
export const posText = p => (p.ln || [p.pos]).map(x => POS[x]).join('، ');
const AFRICA = new Set(['Q79', 'Q1028', 'Q262', 'Q948', 'Q1016', 'Q1049']); // Arab countries that play in Africa
const ZONES = {
  eu: ['منتخبه من أوروبا؟', z => ['we', 'no', 'so', 'ea'].includes(z)], sa: ['منتخبه من أمريكا الجنوبية؟', z => z === 'sa'],
  as: ['منتخبه يلعب بكأس آسيا؟', (z, c) => z === 'as' || (z === 'ar' && !AFRICA.has(c))], af: ['منتخبه من أفريقيا؟', (z, c) => z === 'af' || AFRICA.has(c)], ar: ['منتخبه عربي؟', z => z === 'ar'],
};
export const GROUPS = [['lg', 'الدوري'], ['cl', 'النادي'], ['ct', 'المنتخب'], ['pos', 'المركز'], ['age', 'العمر'], ['win', 'الإنجازات'], ['more', 'أكثر']];
const day = now => new Date(now + 3 * 3600e3).toISOString().slice(0, 10);
// age today; for a player who has died, none
export function ageOf(p, now) {
  if (p.d) return null;
  const t = day(now), full = p.b.length > 4;
  return +t.slice(0, 4) - +p.b.slice(0, 4) - (full && t.slice(5) < p.b.slice(5) ? 1 : 0);
}
const year = p => +p.b.slice(0, 4);
export const clubsOf = p => [...new Set(p.st.map(s => s[0]))];

// is it true for this player? (null = no such question)
export function holds(q, p, D, now) {
  const [k, v] = q.split(':');
  if (k === 'lg') return p.lg.includes(v);
  if (k === 'cl') return p.st.some(s => s[0] === v);
  if (k === 'ct') return p.c === v;
  if (k === 'zone') return ZONES[v][1](D.countries[p.c]?.z, p.c);
  if (k === 'pos') return (p.ln || [p.pos]).includes(v);
  if (k === 'under') { const a = ageOf(p, now); return a != null && a < +v; }
  if (k === 'over') { const a = ageOf(p, now); return a != null && a > +v; }
  if (k === 'dec') return Math.floor(year(p) / 10) * 10 === +v;
  if (k === 't') return p.t.includes(v);
  if (k === 'wc') return p.wc.includes(+v);
  if (k === 'anywc') return p.wc.length > 0;
  if (k === 'tall') return p.h > +v;
  if (k === 'short') return p.h < +v;
  if (k === 'clubs') return clubsOf(p).length > +v;
  return null;
}
const DEC = { 1960: 'الستينات', 1970: 'السبعينات', 1980: 'الثمانينات', 1990: 'التسعينات', 2000: 'الألفينات' };
const en = s => `<bdi dir="ltr">${s.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</bdi>`;
// a question's group and its words (HTML: names stay in English)
export function wording(q, D) {
  const [k, v] = q.split(':');
  const country = D.countries[v];
  return {
    lg: () => ['lg', `لعب ب${LEAGUES.find(l => l.id === v)?.ar}؟`], cl: () => ['cl', `لعب لنادي ${en(clubName(D, v) || '')}؟`], ct: () => ['ct', `منتخبه ${country?.a}؟`], zone: () => ['ct', ZONES[v][0]],
    pos: () => ['pos', `يلعب ${POS[v]}؟`], under: () => ['age', `عمره أقل من ${v}؟`], over: () => ['age', `عمره أكثر من ${v}؟`], dec: () => ['age', `مواليد ${DEC[v]}؟`],
    t: () => ['win', TITLES.find(t => t.id === v)?.ar + '؟'], wc: () => ['win', `لعب بكأس العالم ${v}؟`], anywc: () => ['win', 'لعب بأي كأس عالم؟'],
    tall: () => ['more', `طوله أكثر من ${v} سم؟`], short: () => ['more', `طوله أقل من ${v} سم؟`], clubs: () => ['more', `لعب لأكثر من ${v} أندية؟`],
  }[k]();
}
// every question that tells the players of this board apart
export function questionsFor(board, D, now) {
  const ids = [...LEAGUES.map(l => 'lg:' + l.id)];
  const count = new Map();
  for (const p of board) { for (const c of clubsOf(p)) count.set('cl:' + c, (count.get('cl:' + c) || 0) + 1); count.set('ct:' + p.c, (count.get('ct:' + p.c) || 0) + 1); }
  ids.push(...[...count].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([q]) => q));
  ids.push(...Object.keys(ZONES).map(z => 'zone:' + z), ...Object.keys(POS).map(x => 'pos:' + x), 'under:25', 'under:30', 'under:35', 'over:40', 'over:50', ...Object.keys(DEC).map(d => 'dec:' + d),
    ...TITLES.map(t => 't:' + t.id), 'anywc', ...[1998, 2002, 2006, 2010, 2014, 2018, 2022, 2026].map(y => 'wc:' + y), 'tall:190', 'tall:185', 'tall:180', 'short:175', 'clubs:3', 'clubs:5', 'clubs:8');
  return ids.filter(q => { const n = board.filter(p => holds(q, p, D, now)).length; return n > 0 && n < board.length; });
}

// ---------- the board ----------
// 48 players as different as they can be: every position, at most a few from one country or one main club, a few Arab players,
// not only one generation. used: players this room has already had
export const SIZES = [24, 48];
export function pickBoard(D, { size = 48, level = 'top', used = new Set(), r = Math.random } = {}) {
  const byFame = [...D.players].sort((a, b) => b.f - a.f);
  const arab = byFame.filter(p => D.countries[p.c]?.z === 'ar');
  const base = level === 'all' ? byFame : [...new Set([...byFame.slice(0, 280), ...arab.slice(0, 30)])];
  const fresh = base.filter(p => !used.has(p.id));
  const pool = fresh.length >= size * 1.6 ? fresh : base;   // everybody has been here: start again
  const mix = list => list.map(p => [r(), p]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  const want = { gk: Math.round(size / 9), df: Math.round(size * 0.27), mf: Math.round(size * 0.29) };
  want.fw = size - want.gk - want.df - want.mf;
  const perCountry = Math.max(3, Math.round(size / 12)), perDecade = Math.round(size * 0.42), out = [], names = new Set(), n = {}, dec = {}, have = { gk: 0, df: 0, mf: 0, fw: 0 };
  const take = (p, strict) => {
    const d = Math.floor(year(p) / 10), last = lastName(p.n);
    if (out.length >= size || out.includes(p) || names.has(last)) return false;
    if (strict && (have[p.pos] >= want[p.pos] || (n[p.c] || 0) >= perCountry || (dec[d] || 0) >= perDecade)) return false;
    out.push(p); names.add(last); have[p.pos]++; n[p.c] = (n[p.c] || 0) + 1; dec[d] = (dec[d] || 0) + 1;
    return true;
  };
  let a = Math.round(size / 10);
  for (const p of mix(pool.filter(x => D.countries[x.c]?.z === 'ar'))) if (a > 0 && take(p, true)) a--;
  for (const strict of [true, false]) for (const p of mix(pool)) take(p, strict);
  return mix(out);
}
// the name on a small card: what everybody calls him, else the last name, with its small words (van Dijk, De Bruyne)
const CALLED = { 'Marcelo Vieira': 'Marcelo', 'Xavi Hernández': 'Xavi', 'Javier Hernández': 'Chicharito', 'Daniel Alves': 'Dani Alves', 'Roberto Carlos': 'Roberto Carlos', 'Thiago Silva': 'Thiago Silva', 'David Silva': 'David Silva', 'Bernardo Silva': 'Bernardo', 'Alisson Becker': 'Alisson', 'David Luiz': 'David Luiz', 'Thiago Alcântara': 'Thiago', 'Júlio César': 'Júlio César', 'Leonardo Araújo': 'Leonardo', 'Bojan Krkić': 'Bojan', 'Kepa Arrizabalaga': 'Kepa', 'Filipe Luís': 'Filipe Luís', 'Gabriel Jesus': 'G. Jesus', 'João Félix': 'João Félix', 'Rui Costa': 'Rui Costa', 'Diego Costa': 'Diego Costa', 'Douglas Costa': 'Douglas Costa', 'Ali Adnan Kadhim': 'Ali Adnan', 'Nico Williams': 'Nico Williams', 'Son Heung-min': 'Son', 'Park Ji-Sung': 'Park Ji-Sung', 'Lautaro Martínez': 'Lautaro' };
export function lastName(n) {
  if (CALLED[n]) return CALLED[n];
  const w = n.replace(/ (Jr\.?|Júnior|Junior)$/, '').split(' ');
  if (w.length === 1) return n;
  let i = w.length - 1;
  if (/^(?!Al-|El-|Abdul-)[A-Z][a-z]{1,4}-[A-Za-z][a-z]{1,4}$/.test(w[i])) return w[0]; // Son Heung-min: the family name comes first
  while (i > 1 && /^(van|der|den|de|di|da|dos|del|la|le|el|al|ter|ten|von|bin|ben|st\.?|mac)$/i.test(w[i - 1])) i--;
  return w.slice(i).join(' ');
}

// "Real Madrid Club de Fútbol" is Real Madrid. Two clubs with the same short name: the one with more players here has it
const TAIL = / (A?\.?F\.?C\.?|S\.?C\.?|SFC|CFC|CF|OSC|Football Club|Sports? Club|Club de F[uú]tbol|F[uú]tbol Club|Futebol Clube|Esporte Clube)$/, HEAD = /^(F\.?C\.?|CF|Club de F[uú]tbol|Club Atl[eé]tico|Clube de Regatas do) (?=[A-Z])/;
export function clubName(D, id) {
  if (!D.short) {
    const n = {}, own = new Map(); D.short = {};
    for (const p of D.players) for (const [c] of p.st) n[c] = (n[c] || 0) + 1;
    for (const c of Object.keys(D.clubs).sort((a, b) => (n[b] || 0) - (n[a] || 0))) {
      const full = D.clubs[c].n, s = full === 'Los Angeles FC' ? full : full.replace(TAIL, '').replace(HEAD, '');
      D.short[c] = s.length > 2 && !own.has(s) ? s : full; own.set(D.short[c], c);
    }
  }
  return D.short[id];
}
