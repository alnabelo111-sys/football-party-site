// Builds data/news.json from free public RSS feeds (Arabic football news + official YouTube channels).
// No API keys. Each story keeps the picture its own feed publishes (shown with the story, linked to the source).
// Emoji are removed from all text: the site shows none.
// Run: npm run data:news
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { isFootball, otherSport, saudiClub, word, ARAB_CLUBS } from './football.mjs';

const UA = 'Mozilla/5.0 (football-party news builder)';
// general: the feed carries all kinds of news, so the football filter is stricter there
const NEWS_FEEDS = [
  { id: 'bbc', name: 'BBC عربي', url: 'https://feeds.bbci.co.uk/arabic/sports/rss.xml', general: true },
  { id: 'aljazeera', name: 'الجزيرة نت', url: 'https://www.aljazeera.net/aljazeerarss/a7c186be-1baa-4bd4-9d80-a84db769f779/73d0e1b4-532f-45ef-b135-bfdff8b8cab9', general: true },
  { id: 'rt', name: 'RT عربي', url: 'https://arabic.rt.com/rss/sport/' },
  { id: 'f24', name: 'فرانس 24', url: 'https://www.france24.com/ar/%D8%B1%D9%8A%D8%A7%D8%B6%D8%A9/rss' },
  { id: 'sky', name: 'سكاي نيوز عربية', url: 'https://www.skynewsarabia.com/rss/sport.xml' },
  { id: 'cnn', name: 'CNN بالعربية', url: 'https://arabic.cnn.com/api/v1/rss/sport/rss.xml' },
  { id: 'riy', name: 'الرياضية', url: 'https://arriyadiyah.com/rss', general: true },
  { id: 'hes', name: 'هسبريس', url: 'https://www.hespress.com/sport/feed' },
];
const VIDEO_FEEDS = [
  { id: 'bein', name: 'beIN SPORTS', channel: 'UCJUCcJUeh0Cz2xyKwkw5Q1w' },
  { id: 'fifa', name: 'FIFA', channel: 'UCpcTrCXblq78GZrTUTLWeBw' },
  { id: 'uefa', name: 'UEFA', channel: 'UCyGa1YEx9ST66rYrJTGIKOw' },
  { id: 'pl', name: 'Premier League', channel: 'UCG5qGWdu8nIRZqJ_GgDwQ-w' },
];

const PICTO = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{20E3}]/gu;
const decode = s => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(PICTO, '')
  .replace(/\s+/g, ' ').trim();
// the story's own picture: media:thumbnail, media:content (image), an image enclosure, or the first <img> in the text
function imageOf(raw) {
  const cands = [
    attr(raw, 'media:thumbnail', 'url'),
    /^image\//.test(attr(raw, 'media:content', 'type')) || /\.(jpe?g|png|webp)/i.test(attr(raw, 'media:content', 'url')) ? attr(raw, 'media:content', 'url') : '',
    /^image\//.test(attr(raw, 'enclosure', 'type')) ? attr(raw, 'enclosure', 'url') : '',
    tag(raw, 'main_image'),
    (raw.match(/<img[^>]+src=["']([^"']+)["']/i) || raw.match(/&lt;img[^&]+src=(?:&quot;|")([^&"]+)/i) || [])[1] || '',
  ];
  const u = cands.find(x => /^https:\/\//.test(x || ''));
  return u ? u.replace(/&amp;/g, '&') : null;
}
// a picture size that suits a phone: these two link one that is too small or too big, and have others at their own address
const SIZE = { sky: u => u.replace('/95/53/', '/800/450/'), cnn: u => u.replace('w_1920,h_1080', 'w_800,h_450') };
const picture = (id, raw) => { const u = imageOf(raw); return u && SIZE[id] ? SIZE[id](u) : u; };
const tag = (xml, name) => { const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`)); return m ? decode(m[1]) : ''; };
const attr = (xml, name, a) => { const m = xml.match(new RegExp(`<${name}[^>]*\\s${a}="([^"]*)"`)); return m ? m[1] : ''; };

async function get(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(25000) });
  if (!res.ok) throw new Error(res.status + ' ' + url);
  return res.text();
}

const items = [];
const report = [];
// What the last run had. A short feed drops a story after a few hours, so its stories stay for 3 days here;
// a feed that fails keeps them for 10: one bad answer must not empty a part of the site.
const last = await readFile(new URL('../data/news.json', import.meta.url), 'utf8').then(JSON.parse).catch(() => ({}));
const before = last.items || [];
// (they pass the football filter again, so a better filter also cleans up what it once let in)
const wanted = (feed, i) => feed.channel ? !otherSport(i.title) : isFootball(i.title, i.summary, feed.general);
const keep = (feed, days) => {
  const kept = before.filter(i => i.source === feed.name && Date.now() - Date.parse(i.date) < days * 864e5 && wanted(feed, i) && !items.some(x => x.id === i.id));
  items.push(...kept);
  return kept;
};
const failed = (feed, e) => {
  const kept = keep(feed, 10);
  report.push(`${feed.name}: FAILED (${e.message}), kept ${kept.length} from the last run`);
};
// all at once, so one slow site does not hold up the others
const load = urls => Promise.allSettled(urls.map(get)).then(all => all.map(r => () => { if (r.reason) throw r.reason; return r.value; }));
const [newsXml, videoXml] = await Promise.all([load(NEWS_FEEDS.map(f => f.url)), load(VIDEO_FEEDS.map(v => 'https://www.youtube.com/feeds/videos.xml?channel_id=' + v.channel))]);
for (const [k, f] of NEWS_FEEDS.entries()) {
  try {
    const xml = newsXml[k]();
    let n = 0;
    for (const raw of xml.split(/<item[\s>]/).slice(1)) {
      const title = tag(raw, 'title');
      const summary = tag(raw, 'description').slice(0, 220);
      const link = tag(raw, 'link') || attr(raw, 'link', 'href');
      const date = new Date(tag(raw, 'pubDate') || tag(raw, 'dc:date') || Date.now());
      if (!title || !link) continue;
      if (!wanted(f, { title, summary })) continue;
      // a feed item counts as video only when it really carries a video file
      const encType = attr(raw, 'enclosure', 'type') || attr(raw, 'media:content', 'type');
      const encUrl = attr(raw, 'enclosure', 'url') || attr(raw, 'media:content', 'url');
      const video = /^video\//.test(encType) && /^https:/.test(encUrl) ? { kind: 'file', src: encUrl } : null;
      items.push({ id: f.id + ':' + link, source: f.name, lang: 'ar', title, summary, link, date: date.toISOString(), video, image: picture(f.id, raw) });
      n++;
    }
    report.push(`${f.name}: ${n}, and ${keep(f, 3).length} it no longer carries`);
  } catch (e) { failed(f, e); }
}
for (const [k, v] of VIDEO_FEEDS.entries()) {
  try {
    const xml = videoXml[k]();
    let n = 0;
    for (const raw of xml.split('<entry>').slice(1)) {
      const vid = tag(raw, 'yt:videoId');
      const title = tag(raw, 'title');
      if (!vid || !title) continue;
      if (/#shorts/i.test(title) || !wanted(v, { title })) continue;
      const isAr = /[؀-ۿ]/.test(title);
      if (!isAr && n >= 6) continue; // keep the section mostly Arabic
      items.push({
        id: 'yt:' + vid, source: v.name, lang: isAr ? 'ar' : 'en', title, summary: '',
        link: 'https://www.youtube.com/watch?v=' + vid, date: new Date(tag(raw, 'published')).toISOString(),
        video: { kind: 'youtube', id: vid },
      });
      n++;
    }
    report.push(`${v.name} (video): ${n}`);
  } catch (e) { failed(v, e); }
}

// this source links pictures of 2 to 3 MB: use its 500 pixel copy, or the 786 one when there is no such copy
const exists = u => fetch(u, { method: 'HEAD', headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10000) }).then(r => r.ok, () => false);
const known = new Map(before.map(i => [i.id, i.image]));
await Promise.all(items.filter(i => i.id.startsWith('riy:') && i.image?.includes('/1920_')).map(async i => {
  if (known.get(i.id)?.includes('/1920_') === false) { i.image = known.get(i.id); return; } // looked up in an earlier run
  const [small, middle] = [500, 786].map(w => i.image.replace('/1920_', `/${w}_`));
  i.image = await exists(small) ? small : await exists(middle) ? middle : null;
}));

// --- de-duplicate, newest first
const seen = new Set();
const list = items.filter(i => { const k = i.title.replace(/[\s\p{P}\p{S}]+/gu, ''); if (seen.has(k)) return false; seen.add(k); return true; })
  .sort((a, b) => b.date.localeCompare(a.date));

// --- Trending / New
const now = Date.now();
const H = 3600e3;
const season = d => { const x = new Date(d); const y = x.getUTCFullYear(); return x.getUTCMonth() >= 6 ? `${y}/${String(y + 1).slice(2)}` : `${y - 1}/${String(y).slice(2)}`; };
// names to look for: players (Wikidata) + clubs from their careers
let teams = [];
try { teams = JSON.parse(await readFile(new URL('../data/teams.json', import.meta.url), 'utf8')).teams; } catch { /* no teams yet: only transfers get tagged */ }
const saudi = new Map(teams.filter(t => t.league === 'ksa.1' && t.ar).map(t => [String(t.id), t.ar]));
let entities = [];
try {
  const data = JSON.parse(await readFile(new URL('../data/players.json', import.meta.url), 'utf8'));
  const players = data.players.filter(p => p.nameAr).map(p => ({ name: p.nameAr, nameEn: p.nameEn, img: p.img }));
  // the Saudi clubs share their names with clubs elsewhere, so they have their own rules (football.mjs)
  const shared = new Set([...saudi.values(), ...Object.keys(ARAB_CLUBS)]);
  const clubs = new Map();
  for (const c of data.clubs.slice(0, 250)) {
    if (!c.nameAr) continue;
    const name = saudi.get(String(c.espn)) || c.nameAr.replace(/^(النادي|نادي)\s+/, ''), img = c.ground?.img || null;
    if (saudi.has(String(c.espn))) clubs.set(name, { key: name, img, type: 'club', test: text => saudiClub(text, name) });
    else if (!shared.has(name)) clubs.set(name, { key: name, img, type: 'club', match: [name] });
  }
  for (const [key, test] of Object.entries(ARAB_CLUBS)) clubs.set(key, { key, img: null, type: 'club', test });
  // headlines usually use the family name; only use it when no other famous player shares it
  const short = n => { const w = n.split(' ').pop(); return w.length > 3 ? w : ''; };
  // "محمد" in a headline is not a family name: a word that starts another player's name is left out
  const given = new Set(players.flatMap(p => [p.name, p.nameEn]).filter(n => n.includes(' ')).map(n => n.split(' ')[0]));
  const shortCount = new Map();
  for (const p of players) for (const s of new Set([short(p.name), p.nameEn.split(' ').pop()])) shortCount.set(s, (shortCount.get(s) || 0) + 1);
  // nor is a name a club also has: "سانتوس" is Neymar's club, not the player
  const clubWords = new Set(data.clubs.flatMap(c => [c.nameAr, c.nameEn]).filter(Boolean).flatMap(n => n.split(' ')));
  const unique = s => s && shortCount.get(s) === 1 && !given.has(s) && !clubWords.has(s);
  const AMBIGUOUS = new Set(['الاتحاد', 'الوحدة', 'الشباب', 'النجم', 'الأمل', 'المستقبل', 'السلام', 'الجيش']); // also ordinary words
  entities = [
    // a one-word name (e.g. the Brazilian "Ronaldo") is used only when no other player shares it
    ...players.map(p => ({ key: p.name, img: p.img, match: [(p.name.includes(' ') || unique(p.name)) && p.name, p.nameEn.includes(' ') && p.nameEn, unique(short(p.name)) && short(p.name), unique(p.nameEn.split(' ').pop()) && p.nameEn.split(' ').pop()].filter(m => m && m.length > 3), type: 'player' })),
    ...[...clubs.values()].filter(c => c.test || (c.key.length > 3 && !AMBIGUOUS.has(c.key))),
  ];
} catch { /* players.json missing: trending falls back to recency */ }
// one source writes أرسنال, another آرسنال
const flatCache = new Map();
const flat = s => flatCache.get(s) ?? flatCache.set(s, s.replace(/[أإآ]/g, 'ا')).get(s);
const reCache = new Map();
const mentions = (text, m) => {
  text = flat(text); m = flat(m);
  if (!text.includes(m.replace(/^ال/, ''))) return false; // quick look first: the exact check is slow, and there are over 1000 names
  if (!reCache.has(m)) reCache.set(m, new RegExp(word(m), 'u'));
  return reCache.get(m).test(text);
};
const names = (e, i, text = i.title + ' ' + i.summary) => e.test ? e.test(text) : e.match.some(m => mentions(text, m));
const recent = list.filter(i => now - Date.parse(i.date) < 72 * H);
const counts = new Map();
for (const e of entities) {
  const hits = recent.filter(i => names(e, i));
  const sources = new Set(hits.map(h => h.source));
  if (hits.length >= 2) counts.set(e.key, { name: e.key, type: e.type, img: e.img || null, count: hits.length, sources: sources.size });
}
const topics = [...counts.values()]
  .sort((a, b) => b.sources - a.sources || b.count - a.count)
  .filter((t, i, arr) => !arr.slice(0, i).some(o => (o.name.includes(t.name) || t.name.includes(o.name)) && !(o.name + t.name).includes('الأهلي'))) // two clubs, not one name twice
  .slice(0, 10);
for (const i of list) {
  i.season = season(i.date);
  i.trending = topics.filter(t => names(entities.find(e => e.key === t.name), i)).map(t => t.name);
}

// --- Sections: transfers, clubs and competitions (ids from data/teams.json, so club pages can list their news)
const TRANSFER_AR = ['انتقال', 'انتقاله', 'ينتقل', 'صفقة', 'صفقات', 'يتعاقد', 'تعاقد', 'التعاقد', 'ينضم', 'انضمام', 'انضمامه', 'إعارة', 'معارا', 'ميركاتو', 'الميركاتو', 'سوق الانتقالات', 'يوقع', 'توقيع', 'يجدد', 'تجديد عقد', 'رحيل', 'يرحل', 'ضم', 'لضم', 'بيع', 'الشرط الجزائي'];
const TRANSFER_EN = /\b(transfer|signs|signing|signed|loan|joins|joined|contract|release clause|bid for|agrees? deal|move to)\b/i;
const COMP_WORDS = {
  'eng.1': ['الدوري الإنجليزي', 'الدوري الانجليزي', 'البريميرليغ', 'البريمرليغ', 'Premier League'],
  'esp.1': ['الدوري الإسباني', 'الدوري الاسباني', 'الليغا', 'La Liga', 'LaLiga'],
  'ita.1': ['الدوري الإيطالي', 'الدوري الايطالي', 'الكالتشيو', 'Serie A'],
  'ger.1': ['الدوري الألماني', 'الدوري الالماني', 'البوندسليغا', 'Bundesliga'],
  'fra.1': ['الدوري الفرنسي', 'Ligue 1'],
  'ksa.1': ['الدوري السعودي', 'دوري روشن', 'Saudi Pro League'],
  'uefa.champions': ['دوري أبطال أوروبا', 'دوري الأبطال', 'Champions League'],
  'uefa.europa': ['الدوري الأوروبي', 'Europa League'],
  'afc.champions': ['دوري أبطال آسيا', 'دوري أبطال اسيا', 'AFC Champions League'],
  'caf.champions': ['دوري أبطال أفريقيا', 'دوري أبطال إفريقيا', 'CAF Champions League'],
  'fifa.cwc': ['كأس العالم للأندية', 'Club World Cup'],
};
// names of Saudi clubs that are also everyday words, or names of clubs elsewhere: football.mjs decides
const COMMON = new Set(['الاتحاد', 'الوحدة', 'الشباب', 'النجم', 'الأمل', 'المستقبل', 'السلام', 'الجيش', 'النصر', 'الفتح', 'الخليج', 'الرياض', 'الاتفاق', 'التعاون', 'الحزم', 'الرائد', 'الفيصلي', 'الوطني', 'القادسية', 'الأخدود', 'العروبة', 'النجمة', 'الخلود', 'الفيحاء', 'الرياضي', 'الهلال', 'الأهلي', 'الوداد', 'الرجاء', 'الزمالك']);
const teamMatchers = teams.flatMap(t => {
  const m = [];
  if (t.ar && t.ar.length > 2 && !COMMON.has(t.ar)) m.push(t.ar);
  if (t.en && t.en.length > 3 && !t.national) m.push(t.en);
  return [{ t, m }];
});
const clubLogo = new Map(teams.filter(t => t.ar).map(t => [t.ar, t.logo]));
for (const i of list) {
  const text = i.title + ' ' + i.summary;
  i.transfer = i.lang === 'ar' ? TRANSFER_AR.some(w => mentions(i.title, w)) : TRANSFER_EN.test(i.title);
  const hit = teamMatchers.filter(x => x.m.some(m => mentions(text, m)) || (COMMON.has(x.t.ar) && saudiClub(text, x.t.ar))).map(x => x.t);
  i.teams = [...new Set(hit.map(t => t.id))].slice(0, 6);
  i.comps = [...new Set([
    ...hit.filter(t => !t.national).map(t => t.league),
    ...Object.entries(COMP_WORDS).filter(([, words]) => words.some(w => mentions(text, w))).map(([id]) => id),
  ])];
}
for (const t of topics) if (t.type === 'club' && clubLogo.get(t.name)) t.logo = clubLogo.get(t.name);

// the newest stories, and the newest videos beside them: a busy news day must not push the videos out
const newest = (what, n) => list.filter(what).slice(0, n);
const shown = [...newest(i => !i.video, 120), ...newest(i => i.video, 32)].sort((a, b) => b.date.localeCompare(a.date));
const fresh = { season: season(new Date()), topics, items: shown };
// nothing new: leave the file alone, so the job does not publish the same news again
// (which names trend, and which stories are too old, also changes with the clock alone: that waits for the next story)
const stories = items => JSON.stringify(items.map(({ trending, ...story }) => story));
const ids = new Set(shown.map(i => i.id));
const feeds = new Map([...NEWS_FEEDS, ...VIDEO_FEEDS].map(f => [f.name, f]));
const wrong = before.some(i => feeds.has(i.source) && !wanted(feeds.get(i.source), i)); // the filter has learned something
const same = !wrong && last.season === fresh.season && stories(before.filter(i => ids.has(i.id))) === stories(shown);
await mkdir(new URL('../data/', import.meta.url), { recursive: true });
if (!same) await writeFile(new URL('../data/news.json', import.meta.url), JSON.stringify({ builtAt: new Date().toISOString(), ...fresh }));
console.log(report.join('\n'));
console.log(same ? 'nothing new' : 'new stories: ' + shown.filter(i => !before.some(b => b.id === i.id)).length);
console.log('kept', shown.length, 'items; with video:', shown.filter(i => i.video).length, '; with picture:', shown.filter(i => i.image || i.video?.kind === 'youtube').length);
console.log('transfers:', shown.filter(i => i.transfer).length, '; tagged with a club:', shown.filter(i => i.teams.length).length);
console.log('trending:', topics.map(t => `${t.name}(${t.count}/${t.sources})`).join(', '));
