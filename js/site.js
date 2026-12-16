// The football site for fans: home, matches, one match, news, transfers, leagues, one league, one club, trending.
// Live data from js/scores.js; news from data/news.json (refreshed by a scheduled job).
import { $, esc, ar, clean, icon, relTime, hhmm, dayName, dateShort, loading, emptyBox, toast } from './ui.js';
import { loadTeams, dayKey, dayFromKey, addDays, day, scoreboard, standings, match as matchData, teamSchedule } from './scores.js';

const view = $('#view');
let timer = null;   // live refresh of the page being shown
export function stopLive() { clearInterval(timer); timer = null; }
const still = prefix => location.hash.replace(/^#\/?/, '').startsWith(prefix);

// ---------- data ----------
let newsP = null;
export function loadNews() {
  newsP ||= fetch('data/news.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null);
  return newsP;
}
let playersP = null;
function loadPlayers() {
  playersP ||= fetch('data/players.json').then(r => r.json()).catch(() => null);
  return playersP;
}

// ---------- clubs the visitor follows (this device only) ----------
const F_KEY = 'mtch.follow';
export function followed() { try { return JSON.parse(localStorage.getItem(F_KEY)) || []; } catch { return []; } }
function setFollow(id, on) {
  const list = followed().filter(x => x !== id);
  if (on) list.unshift(id);
  localStorage.setItem(F_KEY, JSON.stringify(list.slice(0, 12)));
}

// ---------- small pieces ----------
const crest = (url, cls = 'crest') => url
  ? `<img class="${cls}" src="${esc(url)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'${cls} none'}))">`
  : `<span class="${cls} none" aria-hidden="true"></span>`;
const SOON = 'اختر يوم ثاني أو ارجع بعدين.';

function statusOf(e) {
  if (e.postponed) return `<span class="st off">مؤجلة</span>`;
  if (e.state === 'in') return `<span class="st live"><i class="dot" aria-hidden="true"></i>${esc(/^half ?time$/i.test(e.desc) ? 'استراحة' : e.clock)}</span>`;
  if (e.state === 'post') return `<span class="st">انتهت</span>`;
  return '';
}
function matchRow(e) {
  const played = e.state !== 'pre' && !e.postponed;
  const win = (t, o) => e.done && +t.score > +o.score;
  return `<a class="mrow ${e.state === 'in' ? 'is-live' : ''}" href="#/match/${esc(e.comp)}/${esc(e.id)}">
    <span class="tm home ${win(e.home, e.away) ? 'won' : ''}">${crest(e.home.logo)}<b dir="auto">${esc(e.home.name)}</b></span>
    <span class="mid">${played ? `<span class="score">${esc(e.home.score)}<i>-</i>${esc(e.away.score)}</span>` : `<span class="ko">${hhmm(e.date)}</span>`}${statusOf(e)}</span>
    <span class="tm away ${win(e.away, e.home) ? 'won' : ''}">${crest(e.away.logo)}<b dir="auto">${esc(e.away.name)}</b></span>
  </a>`;
}
function compBlock(g, { limit } = {}) {
  const evs = limit ? g.events.slice(0, limit) : g.events;
  return `<section class="comp-block">
    <a class="comp-h" href="#/league/${esc(g.comp.id)}">${crest(g.comp.logo, 'clogo')}<b>${esc(g.comp.ar)}</b><span class="go">${icon('out')}</span></a>
    <div class="mlist">${evs.map(matchRow).join('')}</div>
  </section>`;
}
// live first, then the competitions in our order
function orderGroups(groups) {
  return groups.slice().sort((a, b) => (b.events.some(e => e.state === 'in') - a.events.some(e => e.state === 'in')));
}

// news card. size: 'lead' (big picture), 'card' (grid), 'row' (compact list)
function storyCard(i, size = 'card') {
  const title = clean(i.title);
  const thumb = i.video?.kind === 'youtube' ? `https://i.ytimg.com/vi/${encodeURIComponent(i.video.id)}/hqdefault.jpg` : i.image;
  const pic = thumb ? `<img src="${esc(thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.classList.add('nopic');this.remove()">` : '';
  const tags = [
    i.transfer ? '<span class="tag tag-transfer">انتقالات</span>' : '',
    i.video ? `<span class="tag tag-video">${icon('play')}فيديو</span>` : '',
    i.isNew ? '<span class="tag tag-new">جديد</span>' : '',
  ].join('');
  const media = i.video
    ? `<button class="pic video ${pic ? '' : 'nopic'}" type="button" data-video='${esc(JSON.stringify(i.video))}' aria-label="شغّل الفيديو: ${esc(title)}">${pic}<span class="play" aria-hidden="true">${icon('play')}</span></button>`
    : `<a class="pic ${pic ? '' : 'nopic'}" href="${esc(i.link)}" target="_blank" rel="noopener" tabindex="-1" aria-hidden="true">${pic}</a>`;
  return `<article class="story s-${size}">${media}<div class="body">
      <div class="meta">${tags}<span class="src">${esc(i.source)}</span><span class="when">${relTime(i.date)}</span></div>
      <h3 ${i.lang === 'en' ? 'dir="ltr" lang="en"' : ''}>${i.video ? esc(title) : `<a href="${esc(i.link)}" target="_blank" rel="noopener">${esc(title)}</a>`}</h3>
      ${size !== 'row' && i.summary ? `<p>${esc(clean(i.summary))}</p>` : ''}
    </div></article>`;
}
function bindStories(root = view) {
  root.querySelectorAll('[data-video]').forEach(b => b.addEventListener('click', () => {
    const vid = JSON.parse(b.dataset.video);
    b.innerHTML = vid.kind === 'youtube'
      ? `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(vid.id)}?autoplay=1&rel=0&playsinline=1" title="فيديو" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`
      : `<video src="${esc(vid.src)}" controls autoplay playsinline></video>`;
  }, { once: true }));
}
const rank = i => Date.parse(i.date) - (i.lang === 'en' ? 12 * 3600e3 : 0); // Arabic first
const sorted = items => items.slice().sort((a, b) => rank(b) - rank(a));

function topicChip(t) {
  const img = t.logo ? `<img class="logo" src="${esc(t.logo)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : t.img && t.type === 'player' ? `<img src="data/img/${esc(t.img)}" alt="" loading="lazy">` : icon(t.type === 'club' ? 'pitch' : 'user');
  return `<a class="topic" href="#/trending/${encodeURIComponent(t.name)}">${img}<span>${esc(t.name)}</span><small>${ar(t.count)}</small></a>`;
}

function tableHTML(rows, { compact = false, mark = [] } = {}) {
  return `<table class="table ${compact ? 'compact' : ''}"><thead><tr><th class="n">#</th><th class="t">الفريق</th>${compact ? '' : '<th>لعب</th><th>ف</th><th>ت</th><th>خ</th><th class="hide-sm">له</th><th class="hide-sm">عليه</th>'}<th>+/-</th><th class="pts">نقاط</th></tr></thead>
    <tbody>${rows.map(r => `<tr class="${mark.includes(r.id) ? 'mark' : ''}"><td class="n"><span class="rk" style="${r.note ? `--q:${esc(r.note.color)}` : ''}" ${r.note ? `title="${esc(r.note.text)}"` : ''}>${ar(r.rank)}</span></td>
      <td class="t"><a href="#/team/${esc(r.id)}">${crest(r.logo)}<span>${esc(r.name)}</span></a></td>
      ${compact ? '' : `<td>${esc(r.p)}</td><td>${esc(r.w)}</td><td>${esc(r.d)}</td><td>${esc(r.l)}</td><td class="hide-sm">${esc(r.gf)}</td><td class="hide-sm">${esc(r.ga)}</td>`}
      <td dir="ltr">${esc(r.gd)}</td><td class="pts">${esc(r.pts)}</td></tr>`).join('')}</tbody></table>`;
}

// ================= HOME =================
let homeDay = 0; // -1 yesterday, 0 today, 1 tomorrow
let sideComp = 'eng.1';
export async function home() {
  stopLive();
  view.innerHTML = `<div class="layout">
    <div class="col-main">
      <section id="hNews" class="lead-news">${loading('نجيب آخر الأخبار…')}</section>
      <section class="panel" id="hMatches">
        <div class="panel-h"><h2>المباريات</h2>
          <div class="seg-mini" role="group" aria-label="اليوم">${[[-1, 'أمس'], [0, 'اليوم'], [1, 'غداً']].map(([d, t]) => `<button type="button" data-hday="${d}" aria-pressed="${homeDay === d}">${t}</button>`).join('')}</div>
          <a class="more" href="#/matches/${addDays(dayKey(), homeDay)}">كل المباريات</a></div>
        <div id="hMatchList">${loading('نجيب المباريات…')}</div>
      </section>
      <section id="hMore" class="lead-news"></section>
      <section class="panel" id="hTransfers"></section>
      <section class="panel" id="hVideo"></section>
    </div>
    <aside class="col-side">
      <section class="panel" id="hFollow"></section>
      <section class="panel" id="hTable"></section>
      <section class="panel" id="hTrend"></section>
      <a class="games-card" href="#/games" id="hGames">
        <span class="faces" id="hFaces"></span>
        <b>العب مع أصحابك</b>
        <span>غرفة برابط واحد: الشبكة، مين أنا؟ ومسيرة لاعب. كل واحد من جواله.</span>
        <span class="btn btn-primary sm">${icon('play')}افتح الألعاب</span>
      </a>
    </aside>
  </div>`;
  view.querySelectorAll('[data-hday]').forEach(b => b.addEventListener('click', () => { homeDay = +b.dataset.hday; home(); }));

  homeMatches();
  homeNews();
  homeTable();
  homeFollow();
  loadPlayers().then(p => {
    const el = $('#hFaces');
    if (!el || !p) return;
    el.innerHTML = p.players.filter(x => x.img).slice(0, 4).map(x => `<img src="data/img/${esc(x.img)}" alt="" loading="lazy">`).join('');
  });
  timer = setInterval(() => { if (still('') && !location.hash.replace(/^#\/?/, '')) homeMatches(true); }, 45000);
}
async function homeMatches(quiet) {
  const box = $('#hMatchList');
  if (!box) return;
  try {
    const k = addDays(dayKey(), homeDay);
    const groups = orderGroups(await day(k));
    if (!$('#hMatchList')) return;
    const shown = groups.slice(0, 6);
    box.innerHTML = shown.length ? shown.map(g => compBlock(g, { limit: 6 })).join('')
      + (groups.length > shown.length ? `<a class="btn btn-ghost wide" href="#/matches/${k}">كل المباريات (${ar(groups.reduce((s, g) => s + g.events.length, 0))})</a>` : '')
      : emptyBox('calendar', 'ما فيه مباريات في البطولات اللي نتابعها ' + (homeDay === 0 ? 'اليوم' : homeDay < 0 ? 'أمس' : 'بكرة') + '. ' + SOON);
  } catch { if (!quiet) box.innerHTML = emptyBox('wifi', 'ما قدرنا نجيب المباريات. تأكد من الإنترنت.'); }
}
async function homeNews() {
  const data = await loadNews();
  const box = $('#hNews');
  if (!box) return;
  if (!data) { box.innerHTML = emptyBox('wifi', 'ما قدرنا نجيب الأخبار الحين.'); return; }
  const items = sorted(data.items.filter(i => i.lang === 'ar' && !i.video));
  const withPic = items.filter(i => i.image);
  const lead = withPic[0] || items[0];
  const others = items.filter(i => i !== lead);
  const rest = [...others.filter(i => i.image), ...others.filter(i => !i.image)].slice(0, 4);
  box.innerHTML = lead ? storyCard(lead, 'lead') : '';
  $('#hMore').innerHTML = `<div class="news-grid four">${rest.map(i => storyCard(i, 'card')).join('')}</div>
    <a class="more-line" href="#/news">كل الأخبار ${icon('out')}</a>`;
  const tr = sorted(data.items.filter(i => i.transfer)).slice(0, 4);
  $('#hTransfers').innerHTML = `<div class="panel-h"><h2>الانتقالات</h2><a class="more" href="#/transfers">الكل</a></div>
    ${tr.length ? `<div class="news-grid two">${tr.map(i => storyCard(i, 'row')).join('')}</div>` : emptyBox('news', 'ما فيه أخبار انتقالات جديدة الحين.')}`;
  const vids = sorted(data.items.filter(i => i.video)).slice(0, 3);
  $('#hVideo').innerHTML = vids.length ? `<div class="panel-h"><h2>فيديو</h2><a class="more" href="#/news/video">الكل</a></div><div class="news-grid three">${vids.map(i => storyCard(i, 'card')).join('')}</div>` : '';
  const topics = data.topics || [];
  $('#hTrend').innerHTML = `<div class="panel-h"><h2>رائج الآن</h2><a class="more" href="#/trending">الكل</a></div>
    ${topics.length ? `<div class="topics">${topics.slice(0, 8).map(topicChip).join('')}</div>` : emptyBox('trend', 'ما فيه شي رائج الحين.')}`;
  bindStories(view);
}
async function homeTable() {
  const box = $('#hTable');
  if (!box) return;
  const T = await loadTeams().catch(() => null);
  if (!T) return;
  const leagues = T.competitions.filter(c => c.kind === 'league').slice(0, 6);
  box.innerHTML = `<div class="panel-h"><h2>الترتيب</h2><a class="more" href="#/league/${sideComp}">الجدول كامل</a></div>
    <div class="chips" role="group" aria-label="الدوري">${leagues.map(c => `<button type="button" data-side="${c.id}" aria-pressed="${c.id === sideComp}">${esc(c.short)}</button>`).join('')}</div>
    <div id="sideTable">${loading()}</div>`;
  box.querySelectorAll('[data-side]').forEach(b => b.addEventListener('click', () => { sideComp = b.dataset.side; homeTable(); }));
  try {
    const g = await standings(sideComp);
    const el = $('#sideTable');
    if (el) el.innerHTML = g[0] ? tableHTML(g[0].rows.slice(0, 10), { compact: true, mark: followed() }) : emptyBox('info', 'ما فيه جدول لهالبطولة الحين.');
  } catch { const el = $('#sideTable'); if (el) el.innerHTML = emptyBox('wifi', 'ما قدرنا نجيب الجدول.'); }
}
async function homeFollow() {
  const box = $('#hFollow');
  if (!box) return;
  const T = await loadTeams().catch(() => null);
  const ids = followed();
  if (!T) return;
  if (!ids.length) {
    box.innerHTML = `<div class="panel-h"><h2>ناديك</h2></div><p class="muted">تابع ناديك عشان تشوف مبارياته وأخباره هنا أول شي.</p>
      <a class="btn btn-ghost wide" href="#/leagues">${icon('star')}اختر ناديك</a>`;
    return;
  }
  const teams = ids.map(id => T.byId.get(id)).filter(Boolean).slice(0, 3);
  box.innerHTML = `<div class="panel-h"><h2>أنديتك</h2></div><div id="followList">${loading()}</div>`;
  const parts = await Promise.all(teams.map(async t => {
    const s = await teamSchedule(t).catch(() => ({ results: [], fixtures: [] }));
    const last = s.results[0], next = s.fixtures[0];
    return `<div class="follow-item"><a class="fi-h" href="#/team/${esc(t.id)}">${crest(t.logo)}<b>${esc(t.ar || t.en)}</b></a>
      ${last ? `<div class="fi-row"><small>آخر مباراة</small>${matchRow(last)}</div>` : ''}
      ${next ? `<div class="fi-row"><small>القادمة · ${esc(dateShort(new Date(next.date)))}</small>${matchRow(next)}</div>` : ''}</div>`;
  }));
  const el = $('#followList');
  if (el) el.innerHTML = parts.join('');
}

// ================= MATCHES =================
let matchComp = 'all';
export async function matches(dk) {
  stopLive();
  const k = /^\d{8}$/.test(dk || '') ? dk : dayKey();
  const today = dayKey();
  const days = [-3, -2, -1, 0, 1, 2, 3].map(n => addDays(k, n));
  const label = d => d === today ? 'اليوم' : d === addDays(today, -1) ? 'أمس' : d === addDays(today, 1) ? 'غداً' : dayName(dayFromKey(d));
  view.innerHTML = `<div class="page-h"><h1>المباريات</h1><p class="muted">النتائج والمباريات القادمة بتوقيتك المحلي. تتحدّث وحدها أثناء المباريات.</p></div>
    <nav class="daystrip" aria-label="اختر اليوم">
      <a class="arrow" href="#/matches/${addDays(k, -7)}" aria-label="الأسبوع السابق">${icon('next', 'ic flip-x')}</a>
      ${days.map(d => `<a href="#/matches/${d}" ${d === k ? 'aria-current="date"' : ''}><b>${label(d)}</b><small>${esc(dateShort(dayFromKey(d)))}</small></a>`).join('')}
      <a class="arrow" href="#/matches/${addDays(k, 7)}" aria-label="الأسبوع القادم">${icon('next')}</a>
    </nav>
    <div id="mFilter" class="chips scroll"></div>
    <div id="mList">${loading('نجيب المباريات…')}</div>`;
  const cur = view.querySelector('.daystrip [aria-current]');
  if (cur) cur.parentNode.scrollLeft += cur.getBoundingClientRect().left - cur.parentNode.getBoundingClientRect().left - (cur.parentNode.clientWidth - cur.offsetWidth) / 2;
  const draw = async quiet => {
    try {
      const groups = orderGroups(await day(k));
      if (!still('matches')) return;
      const filt = $('#mFilter');
      if (!groups.some(g => g.comp.id === matchComp)) matchComp = 'all';
      filt.innerHTML = groups.length > 1 ? `<button type="button" data-mc="all" aria-pressed="${matchComp === 'all'}">الكل</button>${groups.map(g => `<button type="button" data-mc="${g.comp.id}" aria-pressed="${matchComp === g.comp.id}">${crest(g.comp.logo, 'clogo xs')}${esc(g.comp.short)}</button>`).join('')}` : '';
      filt.querySelectorAll('[data-mc]').forEach(b => b.addEventListener('click', () => { matchComp = b.dataset.mc; draw(); }));
      const shown = groups.filter(g => matchComp === 'all' || g.comp.id === matchComp);
      $('#mList').innerHTML = shown.length ? `<div class="comp-cols">${shown.map(g => compBlock(g)).join('')}</div>` : emptyBox('calendar', 'ما فيه مباريات في هاليوم. ' + SOON);
      stopLive();
      if (groups.some(g => g.events.some(e => e.state === 'in')) || k === today) timer = setInterval(() => still('matches') && draw(true), 30000);
    } catch { if (!quiet) $('#mList').innerHTML = emptyBox('wifi', 'ما قدرنا نجيب المباريات. تأكد من الإنترنت وحدّث الصفحة.'); }
  };
  draw();
}

// ================= ONE MATCH =================
export async function matchPage(comp, id) {
  stopLive();
  view.innerHTML = loading('نجيب تفاصيل المباراة…');
  const draw = async quiet => {
    let m;
    try { m = await matchData(comp, id); } catch { if (!quiet) view.innerHTML = emptyBox('wifi', 'ما قدرنا نجيب المباراة.') + `<a class="btn btn-ghost" href="#/matches">${icon('back')}كل المباريات</a>`; return; }
    if (!still('match/')) return;
    const T = await loadTeams();
    const c = T.comp.get(comp);
    const played = m.state !== 'pre';
    const side = tid => m.events.filter(e => e.team === tid && (e.type === 'goal' || e.type === 'og' || e.type === 'red'));
    const evLine = e => `<li>${e.type === 'red' ? '<i class="card-red" aria-label="بطاقة حمراء"></i>' : icon('ball')}<span dir="ltr">${esc(e.player)}</span><small dir="ltr">${esc(e.min)}${e.type === 'og' ? ' (OG)' : ''}</small></li>`;
    const statusTxt = m.state === 'in' ? `<span class="st live"><i class="dot"></i>${esc(m.clock)}</span>` : m.state === 'post' ? '<span class="st">انتهت</span>' : `<span class="st">${esc(dayName(new Date(m.date)))} ${esc(dateShort(new Date(m.date)))} · ${hhmm(m.date)}</span>`;
    const lineup = l => l ? `<div class="lineup">${l.formation ? `<small>${esc(l.formation)}</small>` : ''}<ol>${l.start.map(p => `<li><span class="no">${esc(p.n)}</span><span dir="ltr">${esc(p.name)}</span></li>`).join('')}</ol>
      ${l.subs.length ? `<details><summary>البدلاء (${ar(l.subs.length)})</summary><ol>${l.subs.map(p => `<li><span class="no">${esc(p.n)}</span><span dir="ltr">${esc(p.name)}</span></li>`).join('')}</ol></details>` : ''}</div>` : '<p class="muted">التشكيلة تنزل قبل المباراة بساعة تقريباً.</p>';
    const data = await loadNews();
    const related = sorted((data?.items || []).filter(i => (i.teams || []).some(t => t === m.home.id || t === m.away.id))).slice(0, 4);
    view.innerHTML = `
      <a class="crumb" href="#/league/${esc(comp)}">${crest(c?.logo, 'clogo xs')}${esc(c?.ar || '')}</a>
      <section class="match-head">
        <a class="mh-team" href="#/team/${esc(m.home.id)}">${crest(m.home.logo, 'crest xl')}<b>${esc(m.home.name)}</b></a>
        <div class="mh-mid">${played ? `<div class="score big">${esc(m.home.score)}<i>-</i>${esc(m.away.score)}</div>` : `<div class="ko big">${hhmm(m.date)}</div>`}${statusTxt}
          ${m.venue ? `<small class="venue">${icon('pitch')}${esc(m.venue)}${m.city ? '، ' + esc(m.city) : ''}</small>` : ''}</div>
        <a class="mh-team" href="#/team/${esc(m.away.id)}">${crest(m.away.logo, 'crest xl')}<b>${esc(m.away.name)}</b></a>
        ${played ? `<ul class="mh-ev home">${side(m.home.id).map(evLine).join('')}</ul><span></span><ul class="mh-ev away">${side(m.away.id).map(evLine).join('')}</ul>` : ''}
      </section>
      <div class="layout">
        <div class="col-main">
          ${m.stats.length ? `<section class="panel"><div class="panel-h"><h2>الإحصائيات</h2></div>
            <div class="stats">${m.stats.map(s => { const a = parseFloat(s.home) || 0, b = parseFloat(s.away) || 0, t = a + b || 1;
              return `<div class="stat"><span dir="ltr">${esc(s.home)}</span><small>${esc(s.label)}</small><span dir="ltr">${esc(s.away)}</span>
                <div class="bars"><i style="width:${(100 * a / t).toFixed(0)}%"></i><i class="a" style="width:${(100 * b / t).toFixed(0)}%"></i></div></div>`; }).join('')}</div></section>` : ''}
          <section class="panel"><div class="panel-h"><h2>التشكيلة</h2></div>
            <div class="lineups"><div><h3>${crest(m.home.logo, 'crest sm')}${esc(m.home.name)}</h3>${lineup(m.lineups.home)}</div><div><h3>${crest(m.away.logo, 'crest sm')}${esc(m.away.name)}</h3>${lineup(m.lineups.away)}</div></div></section>
        </div>
        <aside class="col-side">
          <section class="panel"><div class="panel-h"><h2>أخبار الفريقين</h2></div>
            ${related.length ? related.map(i => storyCard(i, 'row')).join('') : '<p class="muted">ما فيه أخبار عن الفريقين الحين.</p>'}</section>
        </aside>
      </div>`;
    bindStories(view);
    stopLive();
    if (m.state === 'in' || (m.state === 'pre' && Date.parse(m.date) - Date.now() < 3600e3)) timer = setInterval(() => still('match/') && draw(true), 30000);
  };
  draw();
}

// ================= NEWS =================
export async function news(filter = 'all') {
  stopLive();
  view.innerHTML = `<div class="page-h"><h1>الأخبار</h1></div>${loading('نجيب الأخبار…')}`;
  const [data, T] = await Promise.all([loadNews(), loadTeams().catch(() => null)]);
  if (!still('news')) return;
  const items = data?.items || [];
  const comps = (T?.competitions || []).filter(c => items.some(i => (i.comps || []).includes(c.id)));
  const pick = f => f === 'all' ? items : f === 'video' ? items.filter(i => i.video) : f === 'transfers' ? items.filter(i => i.transfer) : items.filter(i => (i.comps || []).includes(f));
  const list = sorted(pick(filter));
  view.innerHTML = `<div class="page-h"><h1>الأخبار</h1><p class="muted">من BBC عربي، الجزيرة نت، RT عربي، فرانس 24، وقنوات يوتيوب الرسمية. ${data ? 'آخر تحديث ' + relTime(data.builtAt) : ''}</p></div>
    <nav class="chips scroll" aria-label="نوع الخبر">
      <a href="#/news" aria-current="${filter === 'all'}">الكل</a>
      <a href="#/news/transfers" aria-current="${filter === 'transfers'}">الانتقالات</a>
      <a href="#/news/video" aria-current="${filter === 'video'}">${icon('play')}فيديو</a>
      ${comps.map(c => `<a href="#/news/${c.id}" aria-current="${filter === c.id}">${esc(c.short)}</a>`).join('')}
    </nav>
    ${list.length ? `${filter === 'all' && list[0]?.image ? storyCard(list[0], 'lead') : ''}<div class="news-grid three">${(filter === 'all' && list[0]?.image ? list.slice(1) : list).slice(0, 60).map(i => storyCard(i, 'card')).join('')}</div>`
      : emptyBox('news', data ? 'ما فيه أخبار هنا الحين. جرّب قسم ثاني.' : 'ما قدرنا نجيب الأخبار. تأكد من الإنترنت.')}`;
  bindStories(view);
}

export async function transfers() {
  stopLive();
  view.innerHTML = `<div class="page-h"><h1>الانتقالات</h1></div>${loading()}`;
  const data = await loadNews();
  if (!still('transfers')) return;
  const list = sorted((data?.items || []).filter(i => i.transfer));
  view.innerHTML = `<div class="page-h"><h1>الانتقالات</h1><p class="muted">صفقات، عقود، إعارات ورحيل: كل خبر انتقال من مصادرنا، الأحدث أول.</p></div>
    ${list.length ? `<div class="news-grid three">${list.map(i => storyCard(i, 'card')).join('')}</div>` : emptyBox('news', 'ما فيه أخبار انتقالات الحين. ارجع بعد شوي.')}`;
  bindStories(view);
}

// ================= TRENDING =================
export async function trending(topic) {
  stopLive();
  view.innerHTML = `<div class="page-h"><h1>رائج الآن</h1></div>${loading()}`;
  const data = await loadNews();
  if (!still('trending')) return;
  const topics = data?.topics || [];
  const name = topic ? decodeURIComponent(topic) : topics[0]?.name;
  const items = sorted((data?.items || []).filter(i => i.trending?.includes(name)));
  const fresh = sorted((data?.items || []).filter(i => i.isNew)).slice(0, 6);
  view.innerHTML = `<div class="page-h"><h1>رائج الآن</h1><p class="muted">أكثر الأسماء في أخبار آخر 3 أيام · الموسم ${esc(data?.season || '')}</p></div>
    ${topics.length ? `<div class="topics wide">${topics.map(t => topicChip(t).replace('class="topic"', `class="topic" ${t.name === name ? 'aria-current="true"' : ''}`)).join('')}</div>
      <div class="news-grid three">${items.slice(0, 9).map(i => storyCard(i, 'card')).join('')}</div>` : emptyBox('trend', 'ما فيه شي رائج الحين.')}
    <div class="panel-h"><h2>جديد اليوم</h2><a class="more" href="#/news">كل الأخبار</a></div>
    ${fresh.length ? `<div class="news-grid three">${fresh.map(i => storyCard(i, 'card')).join('')}</div>` : emptyBox('news', 'ما نزل شي جديد اليوم.')}`;
  bindStories(view);
}

// ================= LEAGUES =================
export async function leagues() {
  stopLive();
  view.innerHTML = loading();
  const T = await loadTeams();
  if (!still('leagues')) return;
  const box = (title, kind) => `<section class="panel"><div class="panel-h"><h2>${title}</h2></div>
    <div class="league-grid">${T.competitions.filter(c => c.kind === kind).map(c => `<a class="league-tile" href="#/league/${c.id}">${crest(c.logo, 'clogo lg')}<b>${esc(c.ar)}</b>${c.country ? `<small>${esc(c.country)}</small>` : ''}</a>`).join('')}</div></section>`;
  view.innerHTML = `<div class="page-h"><h1>الدوريات والبطولات</h1><p class="muted">اختر بطولة لتشوف الترتيب والمباريات والأخبار، وتابع ناديك من صفحته.</p></div>
    ${box('الدوريات', 'league')}${box('البطولات القارية والكؤوس', 'cup')}${box('المنتخبات', 'nations')}`;
}

export async function league(id, tab = 'table') {
  stopLive();
  view.innerHTML = loading();
  const T = await loadTeams();
  const c = T.comp.get(id);
  if (!c) { view.innerHTML = emptyBox('info', 'ما لقينا هالبطولة.'); return; }
  if (!still('league/')) return;
  view.innerHTML = `<header class="league-head">${crest(c.logo, 'clogo xl')}<div><h1>${esc(c.ar)}</h1><small dir="ltr">${esc(c.en)}</small></div></header>
    <nav class="tabs-inline" aria-label="أقسام البطولة">
      <a href="#/league/${id}" aria-current="${tab === 'table'}">الترتيب</a>
      <a href="#/league/${id}/matches" aria-current="${tab === 'matches'}">المباريات</a>
      <a href="#/league/${id}/news" aria-current="${tab === 'news'}">الأخبار</a>
      ${c.kind === 'league' ? `<a href="#/league/${id}/teams" aria-current="${tab === 'teams'}">الأندية</a>` : ''}
    </nav><div id="lBody">${loading()}</div>`;
  const body = $('#lBody');
  try {
    if (tab === 'table') {
      const groups = await standings(id);
      const notes = [...new Map(groups.flatMap(g => g.rows).filter(r => r.note).map(r => [r.note.text, r.note.color])).entries()];
      body.innerHTML = groups.length ? groups.map(g => `<section class="panel">${groups.length > 1 ? `<div class="panel-h"><h2 dir="auto">${esc(g.name)}</h2></div>` : ''}${tableHTML(g.rows, { mark: followed() })}</section>`).join('')
        + (notes.length ? `<ul class="legend">${notes.map(([t, col]) => `<li><i style="--q:${esc(col)}"></i><span dir="ltr">${esc(t)}</span></li>`).join('')}</ul>` : '')
        : emptyBox('info', 'هالبطولة ما فيها جدول ترتيب الحين (أدوار إقصائية أو ما بدأت).');
    } else if (tab === 'matches') {
      const today = dayKey();
      const back = await Promise.all([-6, -5, -4, -3, -2, -1].map(n => scoreboard(id, addDays(today, n)).catch(() => [])));
      const ahead = await Promise.all([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map(n => scoreboard(id, addDays(today, n)).catch(() => [])));
      const seen = new Set();
      const uniq = l => l.flat().filter(e => !seen.has(e.id) && seen.add(e.id));
      const up = uniq(ahead).sort((a, b) => a.date.localeCompare(b.date));
      const done = uniq(back).sort((a, b) => b.date.localeCompare(a.date));
      const byDay = list => { const m = new Map(); for (const e of list) { const d = dayKey(new Date(e.date)); if (!m.has(d)) m.set(d, []); m.get(d).push(e); } return [...m.entries()]; };
      const dayBlocks = list => byDay(list).map(([d, evs]) => `<section class="comp-block"><div class="comp-h plain"><b>${esc(dayName(dayFromKey(d)))} ${esc(dateShort(dayFromKey(d)))}</b></div><div class="mlist">${evs.map(matchRow).join('')}</div></section>`).join('');
      body.innerHTML = `<div class="two-cols"><section><h2 class="sub-h">القادمة</h2>${up.length ? dayBlocks(up) : emptyBox('calendar', 'ما فيه مباريات في الأسبوعين الجايين.')}</section>
        <section><h2 class="sub-h">النتائج</h2>${done.length ? dayBlocks(done) : emptyBox('calendar', 'ما فيه نتائج في آخر أسبوع.')}</section></div>`;
    } else if (tab === 'news') {
      const data = await loadNews();
      const list = sorted((data?.items || []).filter(i => (i.comps || []).includes(id)));
      body.innerHTML = list.length ? `<div class="news-grid three">${list.slice(0, 30).map(i => storyCard(i, 'card')).join('')}</div>` : emptyBox('news', 'ما فيه أخبار عن هالبطولة الحين.');
      bindStories(body);
    } else {
      const teams = c.teams.map(t => T.byId.get(t)).filter(Boolean);
      const f = followed();
      body.innerHTML = `<div class="team-grid">${teams.map(t => `<a class="team-tile" href="#/team/${esc(t.id)}">${crest(t.logo, 'crest lg')}<b>${esc(t.ar || t.en)}</b>${f.includes(t.id) ? `<span class="following">${icon('star')}تتابعه</span>` : ''}</a>`).join('')}</div>`;
    }
  } catch { body.innerHTML = emptyBox('wifi', 'ما قدرنا نجيب البيانات. تأكد من الإنترنت.'); }
}

// ================= ONE CLUB =================
export async function team(id) {
  stopLive();
  view.innerHTML = loading();
  const T = await loadTeams();
  const t = T.byId.get(id);
  if (!t) { view.innerHTML = emptyBox('info', 'ما لقينا هالنادي.'); return; }
  const c = T.comp.get(t.league);
  const on = followed().includes(id);
  view.innerHTML = `<header class="league-head team-head">${crest(t.logo, 'crest xl')}<div><h1>${esc(t.ar || t.en)}</h1><small><a href="#/league/${esc(t.league)}">${esc(c?.ar || '')}</a></small></div>
      <button class="btn ${on ? 'btn-ghost' : 'btn-primary'} sm" id="followBtn" type="button" aria-pressed="${on}">${icon('star')}${on ? 'تتابعه' : 'تابع النادي'}</button></header>
    <div class="layout"><div class="col-main">
      <section class="panel"><div class="panel-h"><h2>المباريات القادمة</h2></div><div id="tNext">${loading()}</div></section>
      <section class="panel"><div class="panel-h"><h2>آخر النتائج</h2></div><div id="tLast">${loading()}</div></section>
      <section class="panel"><div class="panel-h"><h2>أخبار النادي</h2></div><div id="tNews">${loading()}</div></section>
    </div><aside class="col-side"><section class="panel"><div class="panel-h"><h2>الترتيب</h2><a class="more" href="#/league/${esc(t.league)}">الجدول كامل</a></div><div id="tTable">${loading()}</div></section></aside></div>`;
  $('#followBtn').addEventListener('click', () => { setFollow(id, !on); toast(on ? 'ألغيت المتابعة' : 'صار ناديك: تشوفه أول شي في الرئيسية'); team(id); });
  teamSchedule(t).then(s => {
    if (!$('#tNext')) return;
    $('#tNext').innerHTML = s.fixtures.length ? `<div class="mlist">${s.fixtures.slice(0, 5).map(e => `<div class="dated"><small>${esc(dateShort(new Date(e.date)))}${T.comp.get(e.comp) ? ' · ' + esc(T.comp.get(e.comp).ar) : ''}</small>${matchRow(e)}</div>`).join('')}</div>` : '<p class="muted">ما فيه مباريات معلنة.</p>';
    $('#tLast').innerHTML = s.results.length ? `<div class="mlist">${s.results.slice(0, 6).map(e => `<div class="dated"><small>${esc(dateShort(new Date(e.date)))}${T.comp.get(e.comp) ? ' · ' + esc(T.comp.get(e.comp).ar) : ''}</small>${matchRow(e)}</div>`).join('')}</div>` : '<p class="muted">ما فيه نتائج هالموسم.</p>';
  }).catch(() => { const el = $('#tNext'); if (el) el.innerHTML = emptyBox('wifi', 'ما قدرنا نجيب المباريات.'); const l = $('#tLast'); if (l) l.innerHTML = ''; });
  loadNews().then(data => {
    const list = sorted((data?.items || []).filter(i => (i.teams || []).includes(id))).slice(0, 8);
    const el = $('#tNews');
    if (!el) return;
    el.innerHTML = list.length ? `<div class="news-grid two">${list.map(i => storyCard(i, 'row')).join('')}</div>` : '<p class="muted">ما فيه أخبار عن النادي في آخر الأيام.</p>';
    bindStories(el);
  });
  if (!t.national) standings(t.league).then(g => {
    const el = $('#tTable');
    if (!el) return;
    const rows = g[0]?.rows || [];
    const i = rows.findIndex(r => r.id === id);
    el.innerHTML = rows.length ? tableHTML(rows.slice(Math.max(0, i - 3), Math.max(0, i - 3) + 7), { compact: true, mark: [id] }) : '<p class="muted">ما فيه جدول.</p>';
  }).catch(() => { const el = $('#tTable'); if (el) el.innerHTML = ''; });
  else $('#tTable').closest('.panel').remove();
}
