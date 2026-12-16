// Builds data/news.json from free public RSS feeds (Arabic football news + official YouTube channels).
// No API keys. Each story keeps the picture its own feed publishes (shown with the story, linked to the source).
// Emoji are removed from all text: the site shows none.
// Run: npm run data:news
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const UA = 'Mozilla/5.0 (football-party news builder)';
const NEWS_FEEDS = [
  { id: 'bbc', name: 'BBC عربي', url: 'https://feeds.bbci.co.uk/arabic/sports/rss.xml', filter: true },
  { id: 'aljazeera', name: 'الجزيرة نت', url: 'https://www.aljazeera.net/aljazeerarss/a7c186be-1baa-4bd4-9d80-a84db769f779/73d0e1b4-532f-45ef-b135-bfdff8b8cab9', filter: true },
  { id: 'rt', name: 'RT عربي', url: 'https://arabic.rt.com/rss/sport/', filter: true },
  { id: 'f24', name: 'فرانس 24', url: 'https://www.france24.com/ar/%D8%B1%D9%8A%D8%A7%D8%B6%D8%A9/rss', filter: true },
];
const VIDEO_FEEDS = [
  { id: 'bein', name: 'beIN SPORTS', channel: 'UCJUCcJUeh0Cz2xyKwkw5Q1w' },
  { id: 'fifa', name: 'FIFA', channel: 'UCpcTrCXblq78GZrTUTLWeBw' },
  { id: 'uefa', name: 'UEFA', channel: 'UCyGa1YEx9ST66rYrJTGIKOw' },
  { id: 'pl', name: 'Premier League', channel: 'UCG5qGWdu8nIRZqJ_GgDwQ-w' },
];
// Football words (Arabic) — general sports feeds are filtered down to football.
const FOOTBALL = /كرة القدم|الكرة|الدوري|دوري|منتخب|مباراة|مباريات|الهدف|بهدف|هدفا|هدفين|أهداف|مدرب|نادي|كأس|لاعب|المونديال|مونديال|الفيفا|فيفا|يويفا|ريال مدريد|برشلونة|ليفربول|مانشستر|الهلال|النصر|الأهلي|الزمالك|الوداد|الرجاء|ركلة|حارس|ملعب|انتقال|صفقة/;
const NOT_FOOTBALL = /كرة السلة|كرة اليد|التنس|تنس|فورمولا|الفورمولا|ملاكمة|سباق|غولف|الكرة الطائرة|سلة/;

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
    (raw.match(/<img[^>]+src=["']([^"']+)["']/i) || raw.match(/&lt;img[^&]+src=(?:&quot;|")([^&"]+)/i) || [])[1] || '',
  ];
  const u = cands.find(x => /^https:\/\//.test(x || ''));
  return u ? u.replace(/&amp;/g, '&') : null;
}
const tag = (xml, name) => { const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`)); return m ? decode(m[1]) : ''; };
const attr = (xml, name, a) => { const m = xml.match(new RegExp(`<${name}[^>]*\\s${a}="([^"]*)"`)); return m ? m[1] : ''; };

async function get(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(25000) });
  if (!res.ok) throw new Error(res.status + ' ' + url);
  return res.text();
}

const items = [];
const report = [];
for (const f of NEWS_FEEDS) {
  try {
    const xml = await get(f.url);
    let n = 0;
    for (const raw of xml.split(/<item[\s>]/).slice(1)) {
      const title = tag(raw, 'title');
      const summary = tag(raw, 'description').slice(0, 220);
      const link = tag(raw, 'link') || attr(raw, 'link', 'href');
      const date = new Date(tag(raw, 'pubDate') || tag(raw, 'dc:date') || Date.now());
      if (!title || !link) continue;
      const text = title + ' ' + summary;
      if (f.filter && (!FOOTBALL.test(text) || NOT_FOOTBALL.test(title))) continue;
      // a feed item counts as video only when it really carries a video file
      const encType = attr(raw, 'enclosure', 'type') || attr(raw, 'media:content', 'type');
      const encUrl = attr(raw, 'enclosure', 'url') || attr(raw, 'media:content', 'url');
      const video = /^video\//.test(encType) && /^https:/.test(encUrl) ? { kind: 'file', src: encUrl } : null;
      items.push({ id: f.id + ':' + link, source: f.name, lang: 'ar', title, summary, link, date: date.toISOString(), video, image: imageOf(raw) });
      n++;
    }
    report.push(`${f.name}: ${n}`);
  } catch (e) { report.push(`${f.name}: FAILED (${e.message})`); }
}
for (const v of VIDEO_FEEDS) {
  try {
    const xml = await get('https://www.youtube.com/feeds/videos.xml?channel_id=' + v.channel);
    let n = 0;
    for (const raw of xml.split('<entry>').slice(1)) {
      const vid = tag(raw, 'yt:videoId');
      const title = tag(raw, 'title');
      if (!vid || !title) continue;
      if (/#shorts/i.test(title)) continue;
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
  } catch (e) { report.push(`${v.name}: FAILED (${e.message})`); }
}

// --- de-duplicate, newest first
const seen = new Set();
const list = items.filter(i => { const k = i.title.replace(/[\s\p{P}\p{S}]+/gu, ''); if (seen.has(k)) return false; seen.add(k); return true; })
  .sort((a, b) => b.date.localeCompare(a.date));

// --- Trending / New
const now = Date.now();
const H = 3600e3;
const season = d => { const x = new Date(d); const y = x.getUTCFullYear(); return x.getUTCMonth() >= 6 ? `${y}/${String(y + 1).slice(2)}` : `${y - 1}/${String(y).slice(2)}`; };
// names to look for: players (Wikidata) + clubs from their careers
let entities = [];
try {
  const data = JSON.parse(await readFile(new URL('../data/players.json', import.meta.url), 'utf8'));
  const players = data.players.filter(p => p.nameAr).map(p => ({ name: p.nameAr, nameEn: p.nameEn, img: p.img }));
  const clubImg = new Map();
  for (const c of data.clubs.slice(0, 250)) if (c.nameAr) clubImg.set(c.nameAr.replace(/^(النادي|نادي)\s+/, ''), c.ground?.img || null);
  const clubs = new Set(clubImg.keys());
  // headlines usually use the family name; only use it when no other famous player shares it
  const short = n => n.split(' ').filter(w => w.length > 3).pop();
  const shortCount = new Map();
  for (const p of players) for (const s of new Set([short(p.name), p.nameEn.split(' ').pop()])) shortCount.set(s, (shortCount.get(s) || 0) + 1);
  const unique = s => s && shortCount.get(s) === 1;
  const AMBIGUOUS = new Set(['الاتحاد', 'الوحدة', 'الشباب', 'النجم', 'الأمل', 'المستقبل', 'السلام', 'الجيش']); // also ordinary words
  entities = [
    // a one-word name (e.g. the Brazilian "Ronaldo") is used only when no other player shares it
    ...players.map(p => ({ key: p.name, img: p.img, match: [(p.name.includes(' ') || unique(p.name)) && p.name, p.nameEn.includes(' ') && p.nameEn, unique(short(p.name)) && short(p.name), unique(p.nameEn.split(' ').pop()) && p.nameEn.split(' ').pop()].filter(m => m && m.length > 3), type: 'player' })),
    ...[...clubs].filter(c => c.length > 3 && !AMBIGUOUS.has(c)).map(c => ({ key: c, img: clubImg.get(c), match: [c], type: 'club' })),
  ];
} catch { /* players.json missing: trending falls back to recency */ }
// whole-word match; Arabic may glue و/ب/ل/ف in front of a name
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const reCache = new Map();
const mentions = (text, m) => {
  if (!reCache.has(m)) reCache.set(m, new RegExp(`(?<![\\p{L}\\p{M}])(?:[وبلف])?${esc(m)}(?![\\p{L}\\p{M}])`, 'u'));
  return reCache.get(m).test(text);
};
const recent = list.filter(i => now - Date.parse(i.date) < 72 * H);
const counts = new Map();
for (const e of entities) {
  const hits = recent.filter(i => e.match.some(m => mentions(i.title + ' ' + i.summary, m)));
  const sources = new Set(hits.map(h => h.source));
  if (hits.length >= 2) counts.set(e.key, { name: e.key, type: e.type, img: e.img || null, count: hits.length, sources: sources.size });
}
const topics = [...counts.values()]
  .sort((a, b) => b.sources - a.sources || b.count - a.count)
  .filter((t, i, arr) => !arr.slice(0, i).some(o => o.name.includes(t.name) || t.name.includes(o.name)))
  .slice(0, 10);
for (const i of list) {
  const age = now - Date.parse(i.date);
  i.season = season(i.date);
  i.isNew = age < 24 * H;
  i.trending = topics.filter(t => entities.find(e => e.key === t.name)?.match.some(m => mentions(i.title + ' ' + i.summary, m))).map(t => t.name);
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
// team names that are also everyday words count only next to "club" or "team"
const COMMON = new Set(['الاتحاد', 'الوحدة', 'الشباب', 'النجم', 'الأمل', 'المستقبل', 'السلام', 'الجيش', 'النصر', 'الفتح', 'الخليج', 'الرياض', 'الاتفاق', 'التعاون', 'الحزم', 'الرائد', 'الفيصلي', 'الوطني', 'القادسية', 'الأخدود', 'العروبة', 'النجمة', 'الخلود', 'الفيحاء', 'الرياضي', 'الهلال', 'الأهلي', 'الوداد', 'الرجاء', 'الزمالك']);
let teams = [];
try { teams = JSON.parse(await readFile(new URL('../data/teams.json', import.meta.url), 'utf8')).teams; } catch { /* no teams yet: only transfers get tagged */ }
const teamMatchers = teams.flatMap(t => {
  const m = [];
  if (t.ar && t.ar.length > 2) m.push(...(COMMON.has(t.ar) ? ['نادي ' + t.ar, 'فريق ' + t.ar, t.ar + ' السعودي', t.ar + ' المصري', t.ar + ' المغربي'] : [t.ar]));
  if (t.en && t.en.length > 3 && !t.national) m.push(t.en);
  return m.length ? [{ t, m }] : [];
});
const clubLogo = new Map(teams.filter(t => t.ar).map(t => [t.ar, t.logo]));
for (const i of list) {
  const text = i.title + ' ' + i.summary;
  i.transfer = i.lang === 'ar' ? TRANSFER_AR.some(w => mentions(i.title, w)) : TRANSFER_EN.test(i.title);
  const hit = teamMatchers.filter(x => x.m.some(m => mentions(text, m))).map(x => x.t);
  i.teams = [...new Set(hit.map(t => t.id))].slice(0, 6);
  i.comps = [...new Set([
    ...hit.filter(t => !t.national).map(t => t.league),
    ...Object.entries(COMP_WORDS).filter(([, words]) => words.some(w => mentions(text, w))).map(([id]) => id),
  ])];
}
for (const t of topics) if (t.type === 'club' && clubLogo.get(t.name)) t.logo = clubLogo.get(t.name);

await mkdir(new URL('../data/', import.meta.url), { recursive: true });
await writeFile(new URL('../data/news.json', import.meta.url), JSON.stringify({
  builtAt: new Date().toISOString(),
  season: season(new Date()),
  topics,
  items: list.slice(0, 120),
}));
console.log(report.join('\n'));
console.log('kept', Math.min(list.length, 120), 'items; with video:', list.filter(i => i.video).length, '; with picture:', list.filter(i => i.image || i.video?.kind === 'youtube').length);
console.log('transfers:', list.slice(0, 120).filter(i => i.transfer).length, '; tagged with a club:', list.slice(0, 120).filter(i => i.teams.length).length);
console.log('trending:', topics.map(t => `${t.name}(${t.count}/${t.sources})`).join(', '));
