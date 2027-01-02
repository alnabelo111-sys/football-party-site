// The pages that make themselves, for people who come from a search:
//   /riddle/ and /riddle/<day>/   the riddle of the day, and every riddle before it
//   /vs/<club>-<club>/            two clubs: their meetings, the next one, and ten questions about them
//   /quiz/<club>/                 ten questions about one club
// The deploy builds them (build-site.mjs). After that the public repo's own job runs this file every round: once a day it
// adds the new riddle, the results of the last days and the next fixtures. No computer of ours is needed.
//   node scripts/auto-pages.mjs      (in the public repo; does nothing when the day is done)
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openBank, plain } from '../js/bank.js';
import { dailyKey } from '../js/engine.js';
import { clubName, subjectData, availability } from '../js/questions.js';
import { clubQuiz, QUIZ } from '../js/modes.js';
import { riddleFor } from '../js/riddle-rules.js';
import { riddleShell, quizShell, longDay } from '../js/dayview.js';
import { eventsBetween } from './source.mjs';
import { ORIGIN, esc, addresses, slugify, shell, crumbs, linkList } from './page-kit.mjs';

const EVERGREEN = 120, SOON = 8 * 864e5, KEEP = 14;
// well-known Arab clubs, which the photo data rates low
const BOOST = { 929: 300, 817: 300, 2276: 300, 8346: 300 };
const addDays = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const read = async (dir, f, none) => { try { return JSON.parse(await readFile(join(dir, f), 'utf8')); } catch (e) { if (none !== undefined && e.code === 'ENOENT') return none; throw e; } };

// ---------- new results and fixtures (only the site's job asks for them) ----------
export async function refresh(H, state, today, ask = eventsBetween) {
  const from = addDays(H.until, -2), to = addDays(today, 9), next = {};
  let failed = 0;
  for (const c of Object.keys(H.comps)) {
    if (/^(fifa\.world|uefa\.euro|afc\.asian|caf\.nations)/.test(c)) continue; // national teams have no pages of this kind
    let events;
    try { events = await ask(c, from, to); } catch (e) { failed++; console.log(e.message); continue; }
    for (const e of events) {
      const m = e.competitions?.[0], [h, a] = [...(m?.competitors || [])].sort((x, y) => (y.homeAway === 'home') - (x.homeAway === 'home'));
      if (!a) continue;
      const key = [h.team.id, a.team.id].sort((x, y) => x - y).join(','), st = e.status?.type?.name || '', d = e.date.slice(0, 10);
      if (e.status?.type?.state === 'pre' && !/POSTPONED|CANCEL/.test(st)) { if (!next[key] || next[key][0] > e.date) next[key] = [e.date, c, h.team.id, a.team.id]; continue; }
      if (!/^STATUS_(FULL_TIME|FINAL_PEN|FINAL_AET)$/.test(st) || !H.pairs[key]) continue;
      const pair = H.pairs[key], score = [+h.score, +a.score];
      if (pair.last.some(x => x[0] === d && x[1] === c) || d < pair.last[0][0] || score.some(Number.isNaN)) continue;
      const pens = st === 'STATUS_FINAL_PEN' && h.shootoutScore != null ? [[+h.shootoutScore, +a.shootoutScore]] : [];
      pair.last = [[d, c, h.team.id, ...score, a.team.id, ...pens], ...pair.last].slice(0, 8);
      const diff = (h.team.id === key.split(',')[0] ? 1 : -1) * (score[0] - score[1]);
      pair.rec[diff > 0 ? 0 : diff < 0 ? 2 : 1]++;
    }
  }
  if (!failed) H.until = addDays(today, -1);
  // when the source did not answer, the fixtures known so far stay
  state.next = failed ? { ...state.next, ...next } : next;
  return failed;
}
// ---------- the pages ----------
export async function autoPages({ dir, tpl, now = Date.now(), live = false, ask }) {
  const today = dailyKey(now), state = await read(dir, 'data/auto.json', { v: 1, riddles: {}, vs: [], next: {}, seen: {} });
  if (live && state.day === today) return { pages: 0, changed: [], failed: 0 };
  const [P, story, bank, teams, H] = await Promise.all(['players', 'story', 'bank', 'teams', 'history'].map(f => read(dir, `data/${f}.json`)));
  const content = { players: P.players, clubs: P.clubs, leagues: P.leagues, countries: P.countries, story, bank: openBank(bank) };
  const failed = live ? await refresh(H, state, today, ask) : 0;
  const pages = [], at = addresses(teams), T = new Map(teams.teams.map(t => [t.id, t])), club = new Map(P.clubs.map(c => [c.id, c]));

  // --- riddles: today's is added, the ones before stay as they were ---
  state.riddles[today] ??= riddleFor(content, today);
  const days = Object.keys(state.riddles).filter(d => d <= today && state.riddles[d]).sort().reverse();
  const factsOf = d => (H.days[d.slice(5)] || []).filter(x => x[0] < +d.slice(0, 4));
  const dayLinks = list => (list.length ? linkList(list.map(d => [`/riddle/${d}/`, 'لغز ' + longDay(d)])) : '');
  const about = (d, open) => {
    const facts = factsOf(d), x = state.riddles[d];
    return `${facts.length ? `<h2>صار بيوم ${longDay(d, false)}</h2><ul class="on-day">${facts.map(([y, cup, a, i, j, b, pens]) => `<li><b>${y}</b><span>${esc(a)} <bdi dir="rtl">${i} - ${j}</bdi> ${esc(b)}${pens ? ` (ركلات الترجيح ${pens[0]} - ${pens[1]})` : ''}<small>${esc(cup)}</small></span></li>`).join('')}</ul>` : ''}
      ${open ? '' : `<details class="answer"><summary>جواب لغز ${longDay(d)}</summary><p>${x.clues.map(c => esc(c.replace(/[{}\u2066\u2069]/g, ''))).join('. ')}. الجواب: <b dir="ltr">${esc(x.name)}</b></p></details>`}`;
  };
  const riddlePage = (d, path, isToday) => ({
    path, route: isToday ? 'riddle' : `riddle/${d}`,
    title: isToday ? 'لغز اليوم: مين هو اللاعب؟' : `لغز كرة القدم ${longDay(d)}: مين هو اللاعب؟`,
    desc: `${isToday ? 'لغز كرة قدم جديد كل يوم' : 'لغز كرة القدم ليوم ' + longDay(d)}: لاعب مشهور و5 تلميحات من الصعب للسهل. ${state.riddles[d].clues[0].replace(/[\u2066\u2069]/g, '')}. تعرفه من أول تلميح؟`,
    main: riddleShell(state.riddles[d], { today: isToday }),
    about: about(d, isToday) + `${days.length > 1 ? `<h2>ألغاز الأيام اللي فاتت</h2>${dayLinks(days.filter(x => x !== d).slice(0, 10))}<p><a href="/riddle/all/">كل الألغاز</a></p>` : ''}`,
    ld: crumbs([['الرئيسية', '/'], ['الألعاب', '/games/'], ['لغز اليوم', '/riddle/'], ...(isToday ? [] : [[longDay(d), path]])]),
  });
  pages.push(riddlePage(today, '/riddle/', true));
  // today's riddle gets its own page tomorrow, together with its answer
  for (const d of days) if (d !== today) pages.push(riddlePage(d, `/riddle/${d}/`, false));
  if (days.length > 1) pages.push({ path: '/riddle/all/', route: 'article', title: 'كل ألغاز كرة القدم اليومية', desc: 'أرشيف لغز اليوم: كل يوم لاعب مشهور و5 تلميحات. العب الألغاز اللي فاتتك.',
    about: `<h1>كل الألغاز</h1><p><a class="about-cta" href="/riddle/">لغز اليوم</a></p>${dayLinks(days.filter(d => d !== today))}`, ld: crumbs([['الرئيسية', '/'], ['لغز اليوم', '/riddle/'], ['كل الألغاز', '/riddle/all/']]) });

  // --- clubs the games know well ---
  const known = teams.teams.filter(t => !t.national && t.qid && club.has(t.qid)).map(t => {
    const c = club.get(t.qid), n = Object.entries(availability(content, { ids: [t.qid] })).reduce((s, [k, v]) => s + (k === 'grid' ? 0 : v), 0);
    return { t, c, n, name: t.ar || t.en, en: clubName(c.nameEn), slug: slugify(t.en), fame: Math.max(c.fame || 0, BOOST[t.id] || 0) };
  }).filter(x => x.n >= 40 && [1, 2, 3].every(s => clubQuiz(content, [x.c.id], s).length === QUIZ.n));
  const K = new Map(known.map(x => [x.t.id, x]));

  // --- two clubs: the best-known pairs always, and any other good pair once it has a match coming ---
  const both = key => key.split(',').map(id => K.get(id)), ready = key => H.pairs[key] && both(key).every(Boolean);
  const ever = Object.keys(H.pairs).filter(k => ready(k) && H.pairs[k].last.length >= 4)
    .map(k => [k, both(k).reduce((s, x) => s + Math.min(x.fame, 300), 0) + Math.min(60, 2 * H.pairs[k].rec.reduce((a, b) => a + b))]).sort((a, b) => b[1] - a[1]).slice(0, EVERGREEN).map(x => x[0]);
  const soon = Object.keys(state.next).filter(k => ready(k) && H.pairs[k].last.length >= 3 && Date.parse(state.next[k][0]) < now + SOON);
  state.vs = [...new Set([...state.vs.filter(ready), ...ever, ...soon])].sort(); // a page that was made never goes away
  const vsPath = key => `/vs/${both(key).map(x => x.slug).sort().join('-')}/`;
  const vsOf = id => state.vs.filter(k => k.split(',').includes(id));
  const dated = iso => new Date(iso).toLocaleDateString('ar-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Baghdad' });
  for (const key of state.vs) {
    const [x, y] = both(key).sort((a, b) => b.fame - a.fame), pair = H.pairs[key], path = vsPath(key), swap = key.split(',')[0] !== x.t.id;
    const [w, d, l] = swap ? [...pair.rec].reverse() : pair.rec, all = w + d + l;
    const nx = state.next[key] && Date.parse(state.next[key][0]) > now ? state.next[key] : null;
    const mates = P.players.filter(p => p.clubs.includes(x.c.id) && p.clubs.includes(y.c.id)).slice(0, 10).map(p => p.nameEn);
    const line = m => { const n = id => esc(K.get(id).name); return `<li><b><bdi>${m[0].split('-').reverse().map(Number).join('/')}</bdi></b><span>${n(m[2])} <bdi dir="rtl">${m[3]} - ${m[4]}</bdi> ${n(m[5])}${m[6] ? ` (ركلات الترجيح ${m[6][0]} - ${m[6][1]})` : ''}<small>${esc(H.comps[m[1]])}</small></span></li>`; };
    pages.push({
      path, route: 'vs/' + key.replace(',', '-'), title: `${x.name} ضد ${y.name}: المواجهات السابقة وتحدي 10 أسئلة`,
      desc: `${nx ? `الماتش الجاي ${dated(nx[0])}. ` : ''}آخر مواجهات ${x.name} و${y.name}: ${x.name} فاز ${w}، تعادل ${d}، ${y.name} فاز ${l}. و10 أسئلة عن الفريقين: كم تجيب؟`,
      main: quizShell({ ids: [x.c.id, y.c.id], path, title: `${x.name} ضد ${y.name}`, crests: [x.t.logo, y.t.logo], rec: { names: [x.name, y.name], n: [w, d, l] }, next: nx ? [dated(nx[0]), H.comps[nx[1]]] : null }),
      about: `<h2>آخر المواجهات</h2><ul class="on-day">${pair.last.map(line).join('')}</ul><p>${all} ماتش بالدوري والبطولات القارية، بدون الكؤوس المحلية.</p>
        ${mates.length ? `<h2>لعبوا للفريقين</h2><p dir="ltr" class="names">${mates.map(esc).join(', ')}</p>` : ''}
        ${linkList([[at.team(x.t.id), 'نتائج ' + x.name, x.t.logo], [at.team(y.t.id), 'نتائج ' + y.name, y.t.logo], [`/quiz/${x.slug}/`, 'أسئلة عن ' + x.name], [`/quiz/${y.slug}/`, 'أسئلة عن ' + y.name]])}`,
      ld: crumbs([['الرئيسية', '/'], ['الألعاب', '/games/'], [`${x.name} ضد ${y.name}`, path]]),
    });
  }
  // --- one club ---
  for (const x of known) {
    const path = `/quiz/${x.slug}/`, d = subjectData(content, { ids: [x.c.id] });
    const ask = ['record', 'champ', 'scorer', 'when', 'score', 'arab', 'know'].map(g => content.bank.by[g].filter(d.events).sort((a, b) => b.fame - a.fame)[0]).filter(Boolean).slice(0, 6);
    const stars = d.players.slice(0, 10).map(p => p.nameEn), pairs = vsOf(x.t.id).slice(0, 12);
    pages.push({
      path, route: `quiz/${x.t.id}`, title: `أسئلة عن ${x.name}: تحدي 10 أسئلة للمشجعين`,
      desc: `كم تعرف عن ${x.name}؟ 10 أسئلة عن لاعبين وماتشات وبطولات ${x.name}، وكل مرة أسئلة جديدة. العب وتحدَّ صاحبك برابط.`,
      main: quizShell({ ids: [x.c.id], path, title: `كم تعرف عن ${x.name}؟`, crests: [x.t.logo] }),
      about: `${ask.length > 1 ? `<h2>أسئلة وأجوبة عن ${esc(x.name)}</h2>${ask.map(q => `<details class="answer"><summary>${esc(plain(q.text))}</summary><p><b dir="auto">${esc(q.right)}</b></p></details>`).join('')}` : ''}
        ${stars.length ? `<h2>من نجوم ${esc(x.name)}</h2><p dir="ltr" class="names">${stars.map(esc).join(', ')}</p>` : ''}
        ${linkList([[at.team(x.t.id), 'نتائج ' + x.name, x.t.logo], ...pairs.map(k => [vsPath(k), both(k).find(o => o !== x).name + ' ضد ' + x.name])])}`,
      ld: crumbs([['الرئيسية', '/'], ['الألعاب', '/games/'], [`أسئلة عن ${x.name}`, path]]),
    });
  }

  // --- write; a page keeps its date in the sitemap until its content changes ---
  const changed = [], stamp = new Date(now).toISOString().slice(0, 10), kept = {};
  for (const p of pages) {
    const sum = createHash('sha1').update(JSON.stringify(p)).digest('hex').slice(0, 10), old = state.seen[p.path];
    if (old?.[0] !== sum) changed.push(ORIGIN + p.path);
    kept[p.path] = old?.[0] === sum ? old : [sum, stamp];
    const to = join(dir, ...p.path.split('/').filter(Boolean));
    await mkdir(to, { recursive: true });
    await writeFile(join(to, 'index.html'), shell(tpl, p));
  }
  state.seen = kept;
  if (live && !failed) state.day = today;
  await writeFile(join(dir, 'sitemap-auto.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map(p => `  <url><loc>${ORIGIN}${p.path}</loc><lastmod>${kept[p.path][1]}</lastmod></url>`).join('\n')}\n</urlset>\n`);
  await writeFile(join(dir, 'data/auto.json'), JSON.stringify(state));
  await writeFile(join(dir, 'data/history.json'), JSON.stringify(H));
  // what the app itself needs: where these pages are, and the newest riddles
  await writeFile(join(dir, 'data/links.json'), JSON.stringify({ vs: Object.fromEntries(state.vs.map(k => [k, vsPath(k)])), quiz: Object.fromEntries(known.map(x => [x.t.id, `/quiz/${x.slug}/`])), riddles: Object.fromEntries(days.slice(0, KEEP).map(d => [d, state.riddles[d]])) }));
  return { pages: pages.length, changed, failed };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dir = fileURLToPath(new URL('..', import.meta.url));
  const r = await autoPages({ dir, tpl: await readFile(join(dir, 'scripts/page.html'), 'utf8'), live: true });
  console.log(r.pages ? `pages ${r.pages}, changed ${r.changed.length}, sources that did not answer ${r.failed}` : 'today is done');
  // Bing and Yandex hear about the new and changed pages (free, no account). Google reads the sitemap.
  const key = (await readdir(dir)).find(f => /^[a-f0-9]{32}\.txt$/.test(f))?.slice(0, 32);
  if (key && r.changed.length) {
    const host = new URL(ORIGIN).host;
    const s = await fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify({ host, key, keyLocation: `https://${host}/${key}.txt`, urlList: r.changed }) }).then(x => x.status, e => e.message);
    console.log('IndexNow', s);
  }
}
