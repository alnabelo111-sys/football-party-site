import { MIN_PLAYERS, MAX_PLAYERS, MAX_STREAM, matchMinute, leagueTable } from './engine.js';
import { ROUND_TYPES, MIN_QUESTIONS, LENGTHS, availability, subjectLabel } from './questions.js';
import { openRoom, newCode, validCode, hostedCodes, isHostOf, markHosted } from './room.js';
import { demoHTML, GAME_INFO } from './demos.js';
import { kitSVG } from './icons.js';
import { cleanNick, NICK_MSG } from './nick.js';
import { $, esc, ar, clean, icon, toast, sheet, copy, loading } from './ui.js';
import * as site from './site.js';

const view = $('#view');

// ================= game types (names in Arabic, answers in English) =================
const KINDS = {
  mixed: { name: 'منوّعة', icon: 'mixed', text: 'جولات من الثلاث ألعاب' },
  ...Object.fromEntries(Object.entries(GAME_INFO).map(([k, g]) => [k, { name: g.name, icon: g.icon, text: g.short }])),
};
const question = rd => rd.k === 'quote' ? 'مين قال هالجملة؟'
  : rd.k === 'grid' ? 'مين لعب للناديين؟'
  : rd.k === 'guess' ? 'مين أنا؟'
  : 'مسيرة مين هذي؟';

// ================= storage: profile (nickname only) =================
const P_KEY = 'mtch.profile';
function loadProfile() { try { const p = JSON.parse(localStorage.getItem(P_KEY)); return p?.id ? { id: p.id, name: p.name, createdAt: p.createdAt, stats: p.stats } : null; } catch { return null; } }
function saveProfile(p) { localStorage.setItem(P_KEY, JSON.stringify(p)); }
function makeProfile(name) {
  return { id: crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2), name, createdAt: Date.now(), stats: { played: 0, wins: 0, points: 0 } };
}
let profile = loadProfile();
const avatar = (name, color, cls = 'av') => `<span class="${cls}" style="--c:${esc(color || '#457B9D')}" aria-hidden="true">${esc([...String(name || '?')][0] || '?')}</span>`;

// ================= theme =================
const themeBtn = $('#themeBtn');
function currentTheme() {
  return document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
}
function setTheme(t) {
  if (t === 'system') { delete document.documentElement.dataset.theme; localStorage.removeItem('mtch.theme'); }
  else { document.documentElement.dataset.theme = t; localStorage.setItem('mtch.theme', t); }
  syncThemeBtn();
}
function syncThemeBtn() {
  const dark = currentTheme() === 'dark';
  themeBtn.innerHTML = icon(dark ? 'sun' : 'moon');
  themeBtn.setAttribute('aria-label', dark ? 'الوضع النهاري' : 'الوضع الليلي');
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.setAttribute('content', dark ? '#0B1424' : '#FFFFFF'));
}
themeBtn.addEventListener('click', () => setTheme(currentTheme() === 'dark' ? 'light' : 'dark'));
matchMedia('(prefers-color-scheme: light)').addEventListener('change', syncThemeBtn);
syncThemeBtn();
document.querySelectorAll('[data-icon]').forEach(el => { el.outerHTML = icon(el.dataset.icon); });

// nickname sheet: the only thing anyone is asked for
function askProfile({ title = 'وش اسمك في الغرفة؟', cta = 'يلا ندخل', error = '' } = {}) {
  return new Promise(resolve => {
    sheet(`
      <h2>${title}</h2>
      <form id="pf" novalidate>
        <div class="field">
          <label for="pfName">اسم مستعار</label>
          <input id="pfName" name="name" maxlength="16" autocomplete="nickname" required value="${esc(profile?.name || '')}" placeholder="مثلاً: أبو فهد">
          <small class="field-note" id="pfNote" role="alert">${esc(error) || 'من 2 إلى 16 حرف. ما نطلب أي شي ثاني.'}</small>
        </div>
        <button class="btn btn-primary" type="submit">${icon('check')}${cta}</button>
      </form>`, {
      dismissable: !!profile && !error,
      onOpen(el, close) {
        const inp = el.querySelector('#pfName');
        el.querySelector('#pf').addEventListener('submit', e => {
          e.preventDefault();
          const res = cleanNick(inp.value);
          if (!res.ok) { el.querySelector('#pfNote').textContent = NICK_MSG[res.reason]; el.querySelector('#pfNote').classList.add('bad'); inp.focus(); return; }
          profile = profile ? { ...profile, name: res.name } : makeProfile(res.name);
          saveProfile(profile);
          room?.updateProfile?.(profile);
          close();
          resolve(profile);
        });
        setTimeout(() => inp.focus(), 50);
      },
    });
  });
}

// ================= data =================
let contentP = null;
function loadContent() {
  contentP ||= Promise.all([fetch('data/players.json').then(r => r.json()), fetch('data/story.json').then(r => r.json())])
    .then(([p, s]) => ({ players: p.players, clubs: p.clubs, leagues: p.leagues, story: s }))
    .catch(e => { contentP = null; throw e; });
  return contentP;
}

// ================= router =================
let room = null;      // the open room (kept alive while the app is open)
let roomOff = [];
let clockTimer = null;
const SECTION = { '': 'home', matches: 'matches', match: 'matches', news: 'news', transfers: 'transfers', trending: 'news', leagues: 'leagues', league: 'leagues', team: 'leagues', games: 'games', r: 'games', me: 'me' };

function route() {
  const hash = location.hash.replace(/^#\/?/, '');
  const [name, arg, sub] = hash.split('/');
  clearInterval(clockTimer);
  site.stopLive();
  document.body.classList.remove('in-match', 'tv');
  document.querySelectorAll('.sheet-backdrop').forEach(b => b.remove());
  const sec = SECTION[name] ?? 'home';
  document.querySelectorAll('[data-tab]').forEach(a => a.toggleAttribute('aria-current', a.dataset.tab === sec));
  document.querySelectorAll('[data-tab][aria-current]').forEach(a => a.setAttribute('aria-current', 'page'));
  if (name === 'r') return roomScreen((arg || '').toUpperCase(), sub === 'tv');
  if (room?.spectate) leaveRoom();
  const page = {
    '': () => site.home(), matches: () => site.matches(arg), match: () => site.matchPage(arg, sub), news: () => site.news(arg || 'all'),
    transfers: () => site.transfers(), trending: () => site.trending(arg), leagues: () => site.leagues(), league: () => site.league(arg, sub || 'table'),
    team: () => site.team(arg), games, me: meScreen,
  }[name] || (() => site.home());
  page();
  view.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
addEventListener('hashchange', route);

// ================= GAMES (party rooms) =================
async function games() {
  const codes = hostedCodes().slice(0, 3);
  const live = room && !room.spectate ? `<a class="room-chip live" href="#/r/${room.code}"><span class="dot-live" aria-hidden="true"></span><b>ارجع للغرفة</b><code>${room.code}</code></a>` : '';
  view.innerHTML = `
    ${live}
    <section class="games-hero" aria-labelledby="gH">
      <div class="gh-text">
        <h1 id="gH">ألعاب كرة مع أصحابك</h1>
        <p>افتح غرفة وانسخ الرابط لأصحابك. كل واحد يلعب من جواله وتشوفون مين يعرف كرة أكثر. بدون تسجيل، بس اسم مستعار.</p>
        <div class="gh-actions">
          <button class="btn btn-primary" id="startRoom" type="button">${icon('play')}ابدأ غرفة<small>حتى ${ar(MAX_PLAYERS)} لاعب</small></button>
          <form class="join-row" id="joinForm">
            <label class="sr" for="joinCode">رمز الغرفة</label>
            <input id="joinCode" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="عندك رمز؟">
            <button class="btn btn-ghost" type="submit">دخول</button>
          </form>
        </div>
      </div>
      <div class="gh-faces" id="ghFaces" aria-hidden="true"></div>
    </section>

    <div class="panel-h"><h2>الألعاب</h2><span class="muted">اضغط أي لعبة تشوف مثال 5 ثواني</span></div>
    <div class="game-tiles" id="tiles">${ROUND_TYPES.map(k => `
      <button class="game-tile" type="button" data-demo="${k}">
        <span class="tile-ic">${icon(GAME_INFO[k].icon)}</span>
        <b>${GAME_INFO[k].name}</b><span>${GAME_INFO[k].how}</span>
        <small class="tile-try">${icon('play')}شوف مثال</small></button>`).join('')}
    </div>
    <button class="twist-row" type="button" data-demo="quote">${icon('quote')}<span><b>مفاجأة: ${GAME_INFO.quote.name}</b><small>${GAME_INFO.quote.how}</small></span></button>

    <div class="rules">
      <div>${icon('check')}<span><b>4 خيارات وجواب واحد صح</b><small>ما فيه كتابة، وكل سؤال له جواب واحد ثابت.</small></span></div>
      <div>${icon('clock')}<span><b>100 نقطة + 50 للأسرع</b><small>الجواب بعد ما يخلص الوقت ما ينحسب.</small></span></div>
      <div>${icon('again')}<span><b>ما يتكرر سؤال</b><small>لا في الغرفة ولا في إعادة الماتش.</small></span></div>
    </div>

    <button class="stream-cta" id="startStream" type="button">${icon('tv')}<span><b>غرفة بث</b><small>للستريمرز: حتى ${ar(MAX_STREAM)} لاعب، شاشة للبث، وإخفاء الرمز</small></span></button>

    ${codes.length ? `<div class="panel-h"><h2>غرفك</h2></div>
    <div class="recent-rooms">${codes.map(c => `<a class="room-chip" href="#/r/${c}">${icon('games')}<code>${c}</code><span>جدول الدوري محفوظ</span></a>`).join('')}</div>` : ''}
    <p class="foot">أسماء اللاعبين والأندية من ويكي بيانات (Wikidata). صور اللاعبين من ويكيميديا كومنز برخص حرة، واسم المصوّر يظهر مع الجواب.</p>`;

  const open = async streamer => {
    if (!profile) await askProfile({ title: 'قبل ما نبدأ', cta: 'افتح الغرفة' });
    if (room) leaveRoom();
    const code = newCode();
    markHosted(code, { streamer });
    location.hash = '#/r/' + code;
  };
  $('#startRoom').addEventListener('click', () => open(false));
  $('#startStream').addEventListener('click', () => open(true));
  $('#joinForm').addEventListener('submit', e => {
    e.preventDefault();
    const code = $('#joinCode').value.trim().toUpperCase();
    if (!validCode(code)) { toast('الرمز 5 حروف وأرقام، مثل K7PQ2'); $('#joinCode').focus(); return; }
    location.hash = '#/r/' + code;
  });
  view.querySelectorAll('[data-demo]').forEach(b => b.addEventListener('click', () => showDemo(b.dataset.demo)));
  try {
    const c = await loadContent();
    const el = $('#ghFaces');
    if (el) el.innerHTML = c.players.filter(p => p.img).slice(0, 6).map(p => `<img src="data/img/${esc(p.img)}" alt="" loading="lazy">`).join('');
  } catch { }
}

async function showDemo(kind) {
  let content = null;
  try { content = await loadContent(); } catch { }
  sheet(`<div class="demo" id="demoBox">${demoHTML(kind, content)}</div>
    <div class="row" style="margin-top:14px">
      <button class="btn btn-ghost" type="button" id="again">${icon('again')}أعد</button>
      <button class="btn btn-primary" type="button" id="gotIt">${icon('check')}فهمت</button>
    </div>`, {
    onOpen(el, close) {
      el.querySelector('#gotIt').addEventListener('click', close);
      el.querySelector('#again').addEventListener('click', () => { el.querySelector('#demoBox').innerHTML = demoHTML(kind, content); });
      el.querySelector('#gotIt').focus();
    },
  });
}

// ================= ROOM =================
function leaveRoom() {
  roomOff.forEach(f => f()); roomOff = [];
  room?.destroy(); room = null;
}

async function roomScreen(code, tv) {
  if (!validCode(code)) { view.innerHTML = `<div class="empty">${icon('info', 'ic big')}<b>رابط الغرفة غير صحيح.</b><br><br><a class="btn btn-primary" href="#/games">ارجع للألعاب</a></div>`; return; }
  document.body.classList.add('in-match');
  if (tv) document.body.classList.add('tv');
  if (!tv && !profile) {
    view.innerHTML = `<div class="room-code"><small>غرفة</small><b>${code}</b></div>`;
    await askProfile();
  }
  if (!room || room.code !== code || !!room.spectate !== tv) {
    leaveRoom();
    view.innerHTML = `<div class="wait">${icon('ball', 'ic spin')}جاري الدخول للغرفة…</div>`;
    let content = null;
    if (!tv && isHostOf(code)) {
      try { content = await loadContent(); }
      catch { view.innerHTML = `<div class="empty">${icon('wifi', 'ic big')}<b>ما قدرنا نحمّل الأسئلة.</b><br>تأكد من الإنترنت وحدّث الصفحة.</div>`; return; }
    }
    room = openRoom(code, profile || { id: 'tv' }, content, { spectate: tv });
    if (content) room.content = content;
    roomOff.push(room.on('view', () => location.hash.startsWith('#/r/' + code) && renderRoom()));
    roomOff.push(room.on('status', () => location.hash.startsWith('#/r/' + code) && renderRoom(true)));
    roomOff.push(room.on('badname', async reason => {
      await askProfile({ title: 'غيّر اسمك', cta: 'دخول', error: NICK_MSG[reason] || NICK_MSG.bad });
    }));
  }
  lastSig = null;
  renderRoom(true);
  clockTimer = setInterval(updateClock, 200);
}

let lastSig = null, lastKey = null;
function renderRoom(force) {
  if (!room) return;
  const v = room.view;
  const status = room.status;
  if (['no-host', 'kicked', 'locked', 'full'].includes(status)) {
    const msg = {
      kicked: ['kick', 'المضيف أخرجك من الغرفة', 'ما تقدر ترجع لهالغرفة.'],
      locked: ['lock', 'الغرفة مقفلة', 'المضيف قفل الغرفة على لاعبين جدد.'],
      full: ['host', 'الغرفة ممتلئة', 'جرّب غرفة ثانية.'],
      'no-host': ['wifi', 'الغرفة مقفلة الحين', 'صاحب الغرفة لازم يكون فاتح الموقع. اطلب منه يفتح الرابط، أو افتح غرفة جديدة.'],
    }[status];
    view.innerHTML = `<div class="empty">${icon(msg[0], 'ic big')}<b>${msg[1]}</b><br>${msg[2]}<br><br>
      <div class="stack">${status === 'no-host' ? `<button class="btn btn-ghost" id="retry">${icon('again')}حاول مرة ثانية</button>` : ''}
      <a class="btn btn-primary" href="#/games">${icon('games')}افتح غرفة جديدة</a></div></div>`;
    $('#retry')?.addEventListener('click', () => { const c = room.code, t = room.spectate; leaveRoom(); roomScreen(c, t); });
    return;
  }
  if (!v) {
    view.innerHTML = `<div class="room-code"><small>غرفة</small><b>${room.code}</b></div><div class="wait">${icon('ball', 'ic spin')}${status === 'offline' ? 'ما فيه اتصال بالإنترنت… نحاول' : 'نتصل بالمضيف…'}</div>`;
    return;
  }
  const sig = JSON.stringify({ ...v, now: 0 }) + status;
  if (!force && sig === lastSig) return;
  lastSig = sig;
  const key = v.phase + ':' + v.match?.no + ':' + v.match?.ri + ':' + v.match?.stage;
  const fresh = key !== lastKey;
  lastKey = key;
  const scrollY = window.scrollY;
  if (room.spectate) view.innerHTML = tvHTML(v);
  else if (v.phase === 'lobby') view.innerHTML = lobbyHTML(v);
  else if (v.phase === 'fulltime') view.innerHTML = fulltimeHTML(v);
  else view.innerHTML = matchHTML(v);
  if (!fresh) window.scrollTo(0, scrollY);
  else if (v.phase === 'playing') window.scrollTo(0, 0);
  bindRoom(v);
  updateClock();
}

const meIn = v => v.players.find(p => p.id === v.me);
const serverNow = () => Date.now() + (room?.offset || 0);
function statusBanner() {
  const s = room.status;
  if (s === 'offline' || s === 'reconnecting') return `<div class="status-line warn" role="status">${icon('wifi')}انقطع الاتصال… نعيد المحاولة</div>`;
  if (s === 'reclaiming') return `<div class="status-line" role="status">${icon('clock')}نجهّز الغرفة…</div>`;
  if (s?.startsWith?.('error')) return `<div class="status-line warn" role="status">${icon('info')}مشكلة في الاتصال. جرّب تحدّث الصفحة.</div>`;
  return '';
}
function shareUrl(code = room.code) {
  const u = new URL(location.href);
  u.search = ''; u.hash = '#/r/' + code;
  return u.toString();
}
function inviteHTML(compact = false) {
  return `<div class="invite">
    ${compact ? '' : `<div class="room-code"><small>رمز الغرفة</small><b>${room.code}</b></div>`}
    <button class="btn btn-primary" id="copyLink" type="button">${icon('link')}نسخ رابط الدعوة</button>
    <div class="row">
      <button class="btn btn-discord" id="discordBtn" type="button">${icon('chat')}ديسكورد</button>
      <button class="btn btn-ghost" id="copyCode" type="button">${icon('copy')}نسخ الرمز</button>
    </div>
  </div>`;
}

let content = null; // the host's question data (for the lobby's counts)
function lobbyHTML(v) {
  const online = v.players.filter(p => p.online);
  const host = room.isHost;
  const max = v.streamer ? MAX_STREAM : MAX_PLAYERS;
  content = room.content || null;
  const s = v.settings;
  let avail = null, typesOk = [];
  if (host && content) {
    avail = availability(content, s.subject, room.usedKeys(), room.blocked());
    typesOk = ROUND_TYPES.filter(t => avail[t] >= MIN_QUESTIONS);
  }
  const gameOk = g => g === 'mixed' ? typesOk.length > 0 : typesOk.includes(g);
  const canStart = online.length >= MIN_PLAYERS && (!host || gameOk(s.game));
  const shown = v.players.slice(0, v.streamer ? 60 : 24);
  return `
    ${statusBanner()}
    ${v.streamer ? `<div class="stream-tag">${icon('tv')}غرفة بث · حتى ${ar(max)} لاعب</div>` : ''}
    ${inviteHTML()}
    ${host && v.streamer ? `<a class="btn btn-ghost" style="margin-top:10px" href="#/r/${room.code}/tv" target="_blank" rel="noopener">${icon('tv')}افتح شاشة البث في تبويب جديد</a>` : ''}

    <section class="setup" aria-label="إعدادات اللعبة">
      <div class="setup-row"><span class="setup-l">الموضوع</span>
        ${host ? `<button class="subject-btn" id="pickSubject" type="button"><b dir="auto">${esc(s.label || subjectLabelSafe(s))}</b><span>تغيير</span></button>`
          : `<b class="subject-ro" dir="auto">${esc(s.label || 'الأشهر')}</b>`}
      </div>
      <div class="setup-l">نوع الجولات</div>
      <div class="types" role="group" aria-label="نوع الجولات">
        ${['mixed', ...ROUND_TYPES].map(g => {
          const ok = !host || !avail || gameOk(g);
          const n = avail && g !== 'mixed' ? avail[g] : null;
          const why = avail && !ok ? (g === 'mixed' ? 'ما فيه أسئلة كافية' : `فيه ${ar(n)} سؤال بس (نحتاج ${ar(MIN_QUESTIONS)})`) : '';
          return `<button class="type ${ok ? '' : 'off'}" type="button" data-game="${g}" aria-pressed="${s.game === g}" ${host && ok ? '' : 'disabled'}>
            ${icon(KINDS[g].icon)}<b>${KINDS[g].name}</b><small>${why || (n != null ? `${ar(n)} سؤال` : KINDS[g].text)}</small></button>`;
        }).join('')}
      </div>
      <div class="setup-row"><span class="setup-l">عدد الجولات</span>
        <div class="seg seg-sm" role="group" aria-label="عدد الجولات">${LENGTHS.map(n => `<button type="button" data-len="${n}" aria-pressed="${s.length === n}" ${host ? '' : 'disabled'}>${ar(n)}</button>`).join('')}</div>
      </div>
    </section>

    <div class="section-h"><h3>اللاعبين (${ar(online.length)}/${ar(max)})</h3>
      ${host ? `<button class="link-btn" id="lockBtn" type="button">${icon(v.locked ? 'lock' : 'unlock')}${v.locked ? 'الغرفة مقفلة' : 'قفل الغرفة'}</button>` : (v.locked ? `<span class="hint">${icon('lock')}مقفلة</span>` : '')}
    </div>
    <div class="players">
      ${shown.map(p => `<div class="player ${p.online ? '' : 'off'} ${p.id === v.me ? 'me' : ''}">
        ${p.id === v.hostId ? `<span class="tag" title="المضيف">${icon('host')}</span>` : ''}
        ${avatar(p.name, p.color)}<span class="nm" dir="auto">${esc(p.name)}</span>
        ${host && p.id !== v.me ? `<button class="kick-btn" data-kick="${esc(p.id)}" aria-label="إخراج ${esc(p.name)}">إخراج</button>` : ''}
      </div>`).join('')}
      ${v.players.length > shown.length ? `<div class="player more">+${ar(v.players.length - shown.length)}</div>` : ''}
    </div>
    ${host
      ? `<button class="btn btn-green" id="kickoffBtn" ${canStart ? '' : 'disabled'}>${icon('whistle')}ابدأ الماتش</button>
         <p class="hint">${online.length < MIN_PLAYERS ? 'تحتاج لاعب ثاني على الأقل. أرسل رابط الدعوة.' : gameOk(s.game) ? `${ar(s.length)} جولات · 4 خيارات · 100 نقطة للصح و50 للسرعة` : 'اختر نوع جولات متاح أو موضوع ثاني'}</p>`
      : `<div class="wait">${icon('ball', 'ic spin')}بانتظار ${esc(v.players.find(p => p.id === v.hostId)?.name || 'المضيف')} يبدأ الماتش</div>`}
    ${leagueBlock(v)}
    <div style="margin-top:18px" class="row">
      ${room.isHost ? '' : `<button class="btn btn-ghost" id="editMe" type="button">${icon('edit')}تعديل اسمي</button>`}
      <button class="btn btn-ghost" id="leave" type="button">${icon('exit')}خروج</button>
    </div>`;
}
function subjectLabelSafe(s) { return content ? subjectLabel(content, s.subject) : 'الأشهر'; }

function leagueBlock(v) {
  const rows = leagueTable({ league: v.league || {} }).slice(0, v.streamer ? 10 : 30);
  if (!rows.length) return '';
  return `<div class="section-h"><h3>دوري الغرفة</h3><span class="hint">${ar(v.matchNo)} ماتش</span></div>
    <table class="league">
      <thead><tr><th>#</th><th style="text-align:start">اللاعب</th><th>لعب</th><th>فاز</th><th>تعادل</th><th>خسر</th><th>نقاط</th></tr></thead>
      <tbody>${rows.map((r, i) => `<tr class="${r.id === v.me ? 'me' : ''}"><td>${ar(i + 1)}</td><td class="nm" dir="auto">${esc(r.name)}</td><td>${ar(r.p)}</td><td>${ar(r.w)}</td><td>${ar(r.d)}</td><td>${ar(r.l)}</td><td>${ar(r.pts)}</td></tr>`).join('')}</tbody>
    </table>`;
}

// ---------- subject picker: search, most famous, mix ----------
const normAr = s => String(s || '').toLowerCase().replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
function subjectThumb(c, id) {
  const club = c.clubs.find(x => x.id === id);
  if (club?.logo) return `<img class="crest-img" src="${esc(club.logo)}" alt="" loading="lazy" referrerpolicy="no-referrer">`;
  if (club?.colours) return kitSVG(club.colours);
  const lg = c.leagues.find(x => x.id === id);
  const first = lg && c.clubs.find(x => lg.clubs.includes(x.id) && x.logo);
  return first ? `<img class="crest-img" src="${esc(first.logo)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : icon('pitch');
}
function subjectCard(c, item, pressed) {
  const isLeague = !!item.clubs;
  return `<button type="button" class="subj" data-sid="${item.id}" aria-pressed="${!!pressed}">
    <span class="subj-img">${subjectThumb(c, item.id)}</span>
    <span class="subj-t"><b dir="ltr">${esc(item.nameEn)}</b><small>${isLeague ? 'دوري' : 'نادي'}${item.nameAr ? ' · ' + esc(item.nameAr) : ''}</small></span></button>`;
}
function pickSubject() {
  const c = room.content;
  if (!c) return;
  const famousClubs = c.clubs.slice(0, 16);
  const famousLeagues = c.leagues.slice(0, 8);
  let tab = 'famous';
  let mix = new Set((room.view.settings.subject.ids || []).filter(x => x !== '*'));
  const choose = (ids) => {
    const subject = { ids };
    room.setSettings({ subject, label: subjectLabel(c, subject) });
  };
  sheet(`<h2>وش موضوع الأسئلة؟</h2>
    <div class="seg" role="tablist">
      <button type="button" data-tab="search" role="tab">${icon('search')}بحث</button>
      <button type="button" data-tab="famous" role="tab">${icon('star')}الأشهر</button>
      <button type="button" data-tab="mix" role="tab">${icon('shuffle')}ميكس</button>
    </div>
    <div id="subjBody"></div>`, {
    onOpen(el, close) {
      const body = el.querySelector('#subjBody');
      const draw = () => {
        el.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === tab));
        if (tab === 'search') {
          body.innerHTML = `<div class="field"><label class="sr" for="sq">ابحث</label><input id="sq" type="search" placeholder="اكتب اسم نادي أو دوري، عربي أو إنجليزي" autocomplete="off"></div><div class="subj-list" id="sres"></div>`;
          const inp = body.querySelector('#sq');
          const run = () => {
            const q = normAr(inp.value.trim());
            const all = [...c.clubs, ...c.leagues];
            const hits = q.length < 2 ? [] : all.filter(x => normAr(x.nameEn).includes(q) || normAr(x.nameAr).includes(q)).slice(0, 20);
            body.querySelector('#sres').innerHTML = hits.length ? hits.map(x => subjectCard(c, x)).join('')
              : `<p class="hint">${q.length < 2 ? 'اكتب حرفين على الأقل' : 'ما لقينا شي بهالاسم'}</p>`;
            body.querySelectorAll('[data-sid]').forEach(b => b.addEventListener('click', () => { choose([b.dataset.sid]); close(); }));
          };
          inp.addEventListener('input', run);
          setTimeout(() => inp.focus(), 50);
          run();
        } else if (tab === 'famous') {
          body.innerHTML = `<button type="button" class="subj subj-all" id="allFamous"><span class="subj-img">${icon('star')}</span><span class="subj-t"><b>كل الأشهر</b><small>أشهر اللاعبين والأندية والمباريات</small></span></button>
            <div class="setup-l">أندية</div><div class="subj-list">${famousClubs.map(x => subjectCard(c, x)).join('')}</div>
            <div class="setup-l">دوريات</div><div class="subj-list">${famousLeagues.map(x => subjectCard(c, x)).join('')}</div>`;
          body.querySelector('#allFamous').addEventListener('click', () => { choose([]); close(); });
          body.querySelectorAll('[data-sid]').forEach(b => b.addEventListener('click', () => { choose([b.dataset.sid]); close(); }));
        } else {
          body.innerHTML = `<button type="button" class="subj subj-all" id="mixAll"><span class="subj-img">${icon('shuffle')}</span><span class="subj-t"><b>ميكس من كل شي</b><small>كل اللاعبين والأندية والمباريات عندنا</small></span></button>
            <p class="hint">أو اختر لين 5 أندية ودوريات:</p>
            <div class="subj-list">${[...famousClubs, ...famousLeagues].map(x => subjectCard(c, x, mix.has(x.id))).join('')}</div>
            <button class="btn btn-primary" id="mixGo" type="button" ${mix.size ? '' : 'disabled'}>${icon('check')}ميكس من ${ar(mix.size)} مواضيع</button>`;
          body.querySelector('#mixAll').addEventListener('click', () => { choose(['*']); close(); });
          body.querySelectorAll('[data-sid]').forEach(b => b.addEventListener('click', () => {
            const id = b.dataset.sid;
            if (mix.has(id)) mix.delete(id);
            else if (mix.size < 5) mix.add(id);
            else { toast('5 مواضيع كحد أقصى'); return; }
            draw();
          }));
          body.querySelector('#mixGo').addEventListener('click', () => { choose([...mix]); close(); });
        }
      };
      el.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; draw(); }));
      draw();
    },
  });
}

// ---------- the match ----------
function scoreboard(v) {
  const m = v.match;
  const rd = m.round || {};
  const kind = KINDS[rd.k] || KINDS.mixed;
  const mine = m.scores[v.me] ?? 0;
  const ranked = Object.entries(m.scores).sort((a, b) => b[1] - a[1]);
  const pos = ranked.findIndex(([id]) => id === v.me) + 1;
  return `<div class="scoreboard" role="group" aria-label="لوحة النتيجة">
      <div class="minute" id="minute" aria-label="الدقيقة">0'</div>
      <div class="what"><b>${icon(kind.icon)}${kind.name}</b><small>جولة ${ar(m.ri + 1)} من ${ar(m.n)}</small></div>
      <div class="mine">${ar(mine)}<small>${pos ? 'المركز ' + ar(pos) : 'نقاطك'}</small></div>
    </div>
    <div class="timebar" aria-hidden="true"><i id="timebar"></i></div>
    ${rd.k === 'quote' ? `<div class="twist-chip">${icon('quote')}مفاجأة: مين قال؟</div>` : ''}`;
}

// the clue. Guess Who clues and Career Path clubs appear on the room clock (see updateClock), so every phone sees them at once.
const clubBadge = c => c.logo ? `<img class="crest" src="${esc(c.logo)}" alt="" referrerpolicy="no-referrer">` : `<span class="kit-mini">${kitSVG(c.colours || ['#8A94A6', '#D9DEE7'])}</span>`;
function clueHTML(rd, revealed) {
  if (rd.k === 'grid') {
    const b = rd.board;
    const filled = new Map(b.filled.map(f => [f.r + ':' + f.c, f]));
    const cell = (i, j) => {
      const f = filled.get(i + ':' + j);
      const target = rd.cell[0] === i && rd.cell[1] === j;
      if (f) return `<span class="g-cell done"><img src="${esc(f.img)}" alt=""><small dir="ltr">${esc(f.name)}</small></span>`;
      if (target && revealed) return `<span class="g-cell target done"><img src="${esc(rd.rv.img)}" alt=""><small dir="ltr">${esc(rd.rv.name)}</small></span>`;
      return `<span class="g-cell ${target ? 'target' : ''}">${target ? '?' : ''}</span>`;
    };
    return `<div class="g-board" style="--cols:${b.cols.length}"><span class="g-corner">${icon('grid')}</span>
      ${b.cols.map(c => `<span class="g-h">${clubBadge(c)}<small dir="ltr">${esc(c.name)}</small></span>`).join('')}
      ${b.rows.map((r, i) => `<span class="g-h row">${clubBadge(r)}<small dir="ltr">${esc(r.name)}</small></span>${b.cols.map((_, j) => cell(i, j)).join('')}`).join('')}</div>
      <p class="g-ask">لعب في <b dir="ltr">${esc(b.rows[rd.cell[0]].name)}</b> و <b dir="ltr">${esc(b.cols[rd.cell[1]].name)}</b></p>`;
  }
  if (rd.k === 'guess') {
    return `<ol class="clues">${rd.clues.map((c, i) => `<li ${revealed ? '' : `data-at="${rd.clueAt[i]}"`} class="${revealed || !rd.clueAt[i] ? 'on' : ''}"><span class="n">${ar(i + 1)}</span>${esc(c)}</li>`).join('')}</ol>`;
  }
  if (rd.k === 'career') {
    const step = rd.ms * 0.6 / Math.max(1, rd.clubs.length - 1);
    return `<ol class="path">${rd.clubs.map((c, i) => `<li ${revealed ? '' : `data-at="${Math.round(i * step)}"`} class="${revealed || i === 0 ? 'on' : ''}"><span class="pc">${clubBadge(c)}</span><small dir="ltr">${esc(c.name)}</small></li>`).join('')}</ol>`;
  }
  return `<blockquote class="story-card quote">${icon('quote', 'ic qmark')}<p>${esc(rd.text)}</p></blockquote>`;
}
// photo credits (shown with the answer: the credit link would name the player)
function creditHTML(rd) {
  const list = (rd.rv?.credits || (rd.rv?.credit ? [rd.rv.credit] : [])).filter(Boolean);
  if (!list.length) return '';
  return `<p class="credit">الصور من Wikimedia Commons: ${list.map(c => `<a href="${esc(c.src)}" target="_blank" rel="noopener" dir="ltr">${esc(clean(c.by))}</a> <span dir="ltr">(${esc(c.lic)})</span>`).join('، ')}</p>`;
}
function optionsHTML(rd, m, interactive) {
  const revealed = m.stage === 'reveal';
  const total = revealed ? (m.last?.picks || []).reduce((a, b) => a + b, 0) : 0;
  const pics = rd.optImg && rd.optImg.length === rd.opts.length;
  return `<div class="options ${pics ? 'with-pics' : ''}">${rd.opts.map((o, i) => {
    const cls = revealed ? (i === rd.ans ? 'right' : (m.mine === i ? 'wrong' : 'dim')) : '';
    const n = revealed ? m.last?.picks?.[i] || 0 : 0;
    return `<button class="opt ${cls}" ${interactive ? `data-answer="${i}"` : ''} aria-pressed="${m.mine === i}" ${!interactive || m.mine != null || revealed ? 'disabled' : ''}>
      ${pics ? `<img src="${esc(rd.optImg[i])}" alt="" draggable="false">` : ''}<span dir="ltr">${esc(o)}</span>${revealed && total ? `<small class="picks">${ar(n)}</small>` : ''}</button>`;
  }).join('')}</div>`;
}
function topPoints(v, deltas = {}) {
  const m = v.match;
  const rows = v.players.filter(p => p.id in m.scores).map(p => ({ p, d: deltas[p.id] || 0, total: m.scores[p.id] || 0 })).sort((a, b) => b.total - a.total);
  const top = rows.slice(0, 10);
  const meRow = rows.find(r => r.p.id === v.me);
  if (meRow && !top.includes(meRow)) top.push(meRow);
  return `<ol class="points">${top.map(r => `<li class="${r.p.id === v.me ? 'me' : ''}"><span class="pos">${ar(rows.indexOf(r) + 1)}</span>${avatar(r.p.name, r.p.color)}<span class="nm" dir="auto">${esc(r.p.name)}</span>
      ${r.d ? `<span class="pt plus" dir="ltr">+${ar(r.d)}</span>` : '<span class="pt"></span>'}<span class="tot">${ar(r.total)}</span></li>`).join('')}</ol>`;
}

// an answer this phone sent that the host has not confirmed yet: keeps the choices locked meanwhile
let pending = null;
function matchHTML(v) {
  let m = v.match;
  if (m.mine == null && pending && pending.no === m.no && pending.ri === m.ri && m.stage === 'q') m = { ...m, mine: pending.v };
  const rd = m.round;
  let body = '';
  if (!rd) body = `<div class="wait">${icon('ball', 'ic spin')}لحظة…</div>`;
  else if (m.stage === 'intro') {
    body = `<div class="demo">${demoHTML(rd.tw === 'quote' ? 'quote' : rd.k, room.content || demoContent)}</div><p class="hint">مثال سريع… الجولة تبدأ بعد لحظات</p>`;
  } else if (m.stage === 'q') {
    body = `<p class="q-h">${question(rd)}</p>${clueHTML(rd, false)}${optionsHTML(rd, m, !m.late)}
      ${m.late ? `<div class="wait" role="status">${icon('clock')}دخلت وسط السؤال: تلعب من الجولة الجاية</div>` : m.mine != null ? `<div class="wait" role="status">${icon('check')}تم. بانتظار الباقين (${ar(m.answered)}/${ar(v.players.filter(p => p.online).length)})</div>`
        : `<p class="hint">${icon('clock')}جاوب بسرعة: 100 نقطة للصح و50 زيادة للأسرع</p>`}`;
  } else if (m.stage === 'reveal') {
    const got = m.last?.gained?.[v.me] || 0;
    const res = m.last?.skipped ? `<p class="verdict">المضيف تخطّى السؤال</p>`
      : m.mine == null ? `<p class="verdict">ما جاوبت</p>`
      : got ? `<p class="verdict ok">${icon('check')}صح! <span dir="ltr">+${ar(got)}</span></p>` : `<p class="verdict no">${icon('x')}خطأ</p>`;
    body = `${clueHTML(rd, true)}
      <div class="answer-reveal">${rd.rv?.img ? `<img src="${esc(rd.rv.img)}" alt="">` : ''}<span><small>الجواب</small><b dir="ltr">${esc(rd.rv?.name)}</b></span></div>
      ${res}${optionsHTML(rd, m, false)}${creditHTML(rd)}
      ${topPoints(v, m.last?.gained)}
      ${m.paused ? `<div class="status-line">${icon('pause')}المضيف وقّف اللعب مؤقتاً</div>` : ''}
      <button class="link-btn flag" id="flagBtn" type="button" ${m.last?.flags?.includes?.(v.me) ? 'disabled' : ''}>${icon('flag')}${m.last?.flags?.includes?.(v.me) ? 'وصلنا بلاغك' : 'السؤال فيه خطأ؟'}</button>`;
  }
  return statusBanner() + scoreboard(v) + body + (room.isHost ? hostBar(v) : '');
}

function hostBar(v) {
  const m = v.match;
  return `<div class="hostbar" role="group" aria-label="تحكم المضيف">
    <button type="button" id="skipBtn">${icon('skip')}<span>${m.stage === 'reveal' ? 'التالي' : 'تخطّي'}</span></button>
    <button type="button" id="pauseBtn" aria-pressed="${!!m.paused}">${icon(m.paused ? 'play' : 'pause')}<span>${m.paused ? 'كمّل' : 'وقفة'}</span></button>
    <button type="button" id="lockBtn" aria-pressed="${!!v.locked}">${icon(v.locked ? 'lock' : 'unlock')}<span>${v.locked ? 'مقفلة' : 'قفل'}</span></button>
    <button type="button" id="playersBtn">${icon('user')}<span>${ar(v.players.filter(p => p.online).length)}</span></button>
    <button type="button" id="endMatch">${icon('x')}<span>إنهاء</span></button>
  </div>`;
}

function fulltimeHTML(v) {
  const m = v.match;
  const winners = (m.winners || []).map(id => v.players.find(p => p.id === id)).filter(Boolean);
  countMatch(v);
  const rank = (m.ranking || []).map(r => ({ ...r, p: v.players.find(p => p.id === r.id) })).filter(r => r.p);
  const top = rank.slice(0, 10);
  const meRow = rank.find(r => r.id === v.me);
  if (meRow && !top.includes(meRow)) top.push(meRow);
  return `${statusBanner()}
    <div class="scoreboard"><div class="minute">90'</div><div class="what"><b>${icon('whistle')}صافرة النهاية</b><small>${ar(m.n)} جولات</small></div><div class="mine">${ar(m.scores[v.me] ?? 0)}<small>نقاطك</small></div></div>
    <div class="winner">
      ${icon('trophy', 'ic trophy')}
      <b dir="auto">${winners.length > 1 ? 'تعادل: ' + winners.map(w => esc(w.name)).join(' و') : winners.length ? esc(winners[0].name) : 'ما أحد سجّل'}</b>
      ${winners.length === 1 ? '<small>بطل الماتش</small>' : ''}
    </div>
    <ol class="points">${top.map(r => `<li class="${r.id === v.me ? 'me' : ''}"><span class="pos">${ar(rank.indexOf(r) + 1)}</span>${avatar(r.p.name, r.p.color)}<span class="nm" dir="auto">${esc(r.p.name)}</span><span class="tot">${ar(r.score)}</span></li>`).join('')}</ol>
    ${room.isHost
      ? `<button class="btn btn-green" id="rematchBtn">${icon('again')}إعادة الماتش</button><p class="hint">أسئلة جديدة كل مرة، وما يتكرر سؤال في هالغرفة</p>
         <button class="btn btn-ghost" id="toLobby" style="margin-top:8px">${icon('edit')}غيّر الموضوع أو نوع الجولات</button>`
      : `<div class="wait">${icon('ball', 'ic spin')}بانتظار المضيف يضغط «إعادة الماتش»</div>`}
    ${leagueBlock(v)}
    <div class="section-h"><h3>ادعُ أحد</h3></div>
    ${inviteHTML(true)}
    <div class="row" style="margin-top:12px"><button class="btn btn-ghost" id="leave">${icon('exit')}خروج</button></div>`;
}

// personal stats: count each finished match once
function countMatch(v) {
  if (!profile || !v.me) return;
  const key = 'mtch.counted.' + room.code + '.' + v.matchNo;
  if (localStorage.getItem(key)) return;
  localStorage.setItem(key, '1');
  profile.stats ||= { played: 0, wins: 0, points: 0 };
  profile.stats.played += 1;
  profile.stats.points += v.match.scores[v.me] ?? 0;
  if ((v.match.winners || []).length === 1 && v.match.winners[0] === v.me) profile.stats.wins += 1;
  saveProfile(profile);
}

// ---------- the stream screen (a spectator: never sees the answer before the reveal) ----------
let codeHidden = false;
function tvHTML(v) {
  codeHidden = sessionStorage.getItem('mtch.hide.' + room.code) === '1';
  const m = v.match;
  const online = v.players.filter(p => p.online);
  const codeBox = `<div class="tv-code ${codeHidden ? 'hidden' : ''}">
      <div class="tv-code-in"><small>ادخل من الموقع بالرمز</small><b>${room.code}</b><span dir="ltr">${esc(shareUrl().replace(/^https?:\/\//, ''))}</span></div>
      <div class="tv-cover">${icon('lock')}الرمز مخفي</div>
    </div>
    <button class="link-btn" id="hideCode" type="button">${icon(codeHidden ? 'show' : 'hide')}${codeHidden ? 'أظهر الرمز' : 'أخفِ الرمز'}</button>`;
  let main = '';
  if (v.phase === 'lobby' || !m) {
    main = `<h1 class="tv-h">انضموا للغرفة</h1><p class="tv-sub">${ar(online.length)} لاعب جاهز · الموضوع: <span dir="auto">${esc(v.settings.label || 'الأشهر')}</span></p>
      <div class="tv-names">${online.slice(0, 60).map(p => `<span dir="auto" style="--c:${esc(p.color)}">${esc(p.name)}</span>`).join('')}</div>`;
  } else if (v.phase === 'fulltime') {
    const rank = (m.ranking || []).slice(0, 10).map(r => ({ ...r, p: v.players.find(p => p.id === r.id) })).filter(r => r.p);
    main = `<h1 class="tv-h">${icon('trophy', 'ic')} صافرة النهاية</h1>
      <ol class="points big">${rank.map((r, i) => `<li><span class="pos">${ar(i + 1)}</span>${avatar(r.p.name, r.p.color)}<span class="nm" dir="auto">${esc(r.p.name)}</span><span class="tot">${ar(r.score)}</span></li>`).join('')}</ol>`;
  } else {
    const rd = m.round;
    if (m.stage === 'intro') main = `<div class="demo">${demoHTML(rd.tw === 'quote' ? 'quote' : rd.k, demoContent)}</div>`;
    else if (rd) {
      main = `<div class="tv-q"><div class="tv-top"><span>${icon(KINDS[rd.k].icon)}${KINDS[rd.k].name} · جولة ${ar(m.ri + 1)} من ${ar(m.n)}</span>${rd.k === 'quote' ? `<span class="twist-chip">${icon('quote')}مفاجأة</span>` : ''}</div>
        <p class="q-h">${question(rd)}</p>
        <div class="timebar" aria-hidden="true"><i id="timebar"></i></div>
        <div class="tv-grid"><div>${clueHTML(rd, m.stage === 'reveal')}</div><div>${m.stage === 'reveal' ? `<div class="answer-reveal"><small>الجواب</small><b dir="ltr">${esc(rd.rv?.name)}</b></div>` : ''}${optionsHTML(rd, { ...m, mine: null }, false)}
        ${m.stage === 'q' ? `<p class="hint">جاوبوا من جوالاتكم · ${ar(m.answered)} جاوبوا</p>` : creditHTML(rd)}</div></div></div>`;
    }
  }
  const board = m ? `<aside class="tv-board"><h2>الترتيب</h2>${topPoints({ ...v, me: null }, m.stage === 'reveal' ? m.last?.gained : {})}</aside>` : '';
  return `<div class="tv-wrap"><header class="tv-head"><span class="brand-sm">${icon('ball')}ماتش الشلة</span>${codeBox}</header>
    <div class="tv-body ${board ? '' : 'solo'}"><section class="tv-main">${main}</section>${board}</div></div>`;
}

function bindRoom(v) {
  $('#copyLink')?.addEventListener('click', () => copy(shareUrl(), 'نسخنا رابط الدعوة'));
  $('#copyCode')?.addEventListener('click', () => copy(room.code, 'نسخنا رمز الغرفة'));
  $('#discordBtn')?.addEventListener('click', async () => {
    await copy(shareUrl(), 'نسخنا الرابط. الصقه في ديسكورد');
    window.open('https://discord.com/channels/@me', '_blank', 'noopener');
  });
  $('#hideCode')?.addEventListener('click', () => { sessionStorage.setItem('mtch.hide.' + room.code, codeHidden ? '0' : '1'); renderRoom(true); });
  $('#pickSubject')?.addEventListener('click', pickSubject);
  view.querySelectorAll('[data-game]').forEach(b => b.addEventListener('click', () => room.setSettings({ game: b.dataset.game })));
  view.querySelectorAll('[data-len]').forEach(b => b.addEventListener('click', () => room.setSettings({ length: +b.dataset.len })));
  $('#kickoffBtn')?.addEventListener('click', () => { if (!room.start()) toast('ما فيه أسئلة كافية لهالموضوع. اختر موضوع ثاني.'); });
  $('#rematchBtn')?.addEventListener('click', () => { if (!room.rematch()) { toast('خلصت الأسئلة الجديدة لهالموضوع. اختر موضوع ثاني.'); room.endMatch(); } });
  $('#toLobby')?.addEventListener('click', () => room.endMatch());
  $('#endMatch')?.addEventListener('click', () => { if (confirm('إنهاء الماتش الحين؟ النتيجة ما تنحسب في الدوري.')) room.endMatch(); });
  $('#skipBtn')?.addEventListener('click', () => room.skip());
  $('#pauseBtn')?.addEventListener('click', () => room.pause(!v.match?.paused));
  $('#lockBtn')?.addEventListener('click', () => { room.lock(!v.locked); toast(v.locked ? 'الغرفة مفتوحة للاعبين جدد' : 'قفلنا الغرفة: ما يدخل أحد جديد'); });
  $('#playersBtn')?.addEventListener('click', () => playersSheet());
  $('#flagBtn')?.addEventListener('click', () => { room.act({ type: 'flag' }); toast('شكراً، وصل البلاغ'); });
  $('#leave')?.addEventListener('click', () => {
    if (room.isHost && !confirm('لو طلعت، الغرفة تتقفل لأصحابك. متأكد؟')) return;
    leaveRoom(); location.hash = '#/games';
  });
  $('#editMe')?.addEventListener('click', () => askProfile({ title: 'عدّل اسمك', cta: 'حفظ' }));
  view.querySelectorAll('[data-kick]').forEach(b => b.addEventListener('click', () => { if (confirm('إخراج هذا اللاعب؟ ما يقدر يرجع لهالغرفة.')) room.kick(b.dataset.kick); }));
  view.querySelectorAll('[data-answer]').forEach(b => b.addEventListener('click', () => {
    view.querySelectorAll('[data-answer]').forEach(x => { x.disabled = true; x.setAttribute('aria-pressed', x === b); });
    navigator.vibrate?.(30);
    pending = { no: v.match.no, ri: v.match.ri, v: +b.dataset.answer };
    room.act({ type: 'answer', ri: v.match.ri, value: +b.dataset.answer });
  }));
}

function playersSheet() {
  const v = room.view;
  sheet(`<h2>اللاعبين</h2><ul class="plist">${v.players.filter(p => p.id !== v.me).map(p => `<li class="${p.online ? '' : 'off'}">${avatar(p.name, p.color)}<span dir="auto">${esc(p.name)}</span>
    <button class="btn btn-ghost sm" data-k="${esc(p.id)}">${icon('kick')}إخراج</button></li>`).join('') || '<li class="hint">ما فيه لاعبين غيرك</li>'}</ul>`, {
    onOpen(el, close) {
      el.querySelectorAll('[data-k]').forEach(b => b.addEventListener('click', () => {
        if (confirm('إخراج هذا اللاعب؟ ما يقدر يرجع لهالغرفة.')) { room.kick(b.dataset.k); close(); }
      }));
    },
  });
}

// clock, time bar and clue effects, without re-rendering
function updateClock() {
  const v = room?.view;
  if (!v?.match) return;
  const now = serverNow();
  const m = v.match;
  const min = $('#minute');
  if (min && v.phase === 'playing') min.textContent = `${matchMinute(m, now)}'`;
  const bar = $('#timebar');
  if (bar && m.endsAt) {
    bar.style.transform = `scaleX(${m.stage === 'reveal' ? 0 : Math.min(1, Math.max(0, m.endsAt - now) / Math.max(1, m.endsAt - m.stageStart))})`;
  }
  if (m.stage !== 'q') return;
  const elapsed = Math.max(0, now - m.stageStart);
  view.querySelectorAll('[data-at]').forEach(el => el.classList.toggle('on', elapsed >= +el.dataset.at));
}

// ================= example content for the 5-second demos =================
let demoContent = null;
loadContent().then(c => { demoContent = c; }).catch(() => { });

// ================= ME (optional account) =================
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
function meScreen() {
  const st = profile?.stats || { played: 0, wins: 0, points: 0 };
  const theme = localStorage.getItem('mtch.theme') || 'system';
  const standalone = matchMedia('(display-mode: standalone)').matches;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  view.innerHTML = `
    <h1 class="screen-title">حسابي</h1>
    ${profile ? `
      <div class="me-card">${avatar(profile.name, '#1747D1', 'av big')}<div><b dir="auto">${esc(profile.name)}</b><small>محفوظ على هذا الجهاز فقط</small></div></div>
      <div class="stats"><div><b>${ar(st.played)}</b><small>ماتش</small></div><div><b>${ar(st.wins)}</b><small>فوز</small></div><div><b>${ar(st.points)}</b><small>نقطة</small></div></div>
      <button class="btn btn-ghost" id="edit">${icon('edit')}تعديل الاسم</button>`
    : `<p class="lede">الحساب اختياري. تقدر تلعب بدونه، والحساب يحفظ اسمك وإحصائياتك على جهازك فقط.</p>
      <button class="btn btn-primary" id="create">${icon('user')}سوّ حسابي</button>`}

    <div class="section-h"><h3>المظهر</h3></div>
    <div class="seg" role="group" aria-label="المظهر">
      <button data-theme-set="light" aria-pressed="${theme === 'light'}">${icon('sun')}نهاري</button>
      <button data-theme-set="dark" aria-pressed="${theme === 'dark'}">${icon('moon')}ليلي</button>
      <button data-theme-set="system" aria-pressed="${theme === 'system'}">${icon('phone')}تلقائي</button>
    </div>

    ${standalone ? '' : `<div class="section-h"><h3>ثبّت التطبيق</h3></div>
      ${installEvt ? `<button class="btn btn-green" id="install">${icon('download')}ثبّت على الشاشة الرئيسية</button>`
      : `<p class="lede">${ios ? 'في سفاري: اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية».' : 'من قائمة المتصفح اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».'}</p>`}`}

    ${profile ? `<div class="section-h"><h3>انقل حسابك</h3></div>
      <p class="lede">عندك جوال ثاني؟ انسخ الرمز والصقه هناك.</p>
      <div class="row"><button class="btn btn-ghost" id="exportBtn">${icon('upload')}انسخ رمزي</button><button class="btn btn-ghost" id="importBtn">${icon('download')}ألصق رمز</button></div>
      <button class="btn btn-ghost" id="logout" style="margin-top:12px">${icon('trash')}احذف حسابي من هذا الجهاز</button>`
    : `<button class="btn btn-ghost" id="importBtn" style="margin-top:12px">${icon('download')}عندي رمز حساب من جوال ثاني</button>`}
    <p class="foot">ما نجمع أي بيانات. ما فيه إعلانات. حسابك يبقى على جهازك.</p>`;
  $('#edit')?.addEventListener('click', async () => { await askProfile({ title: 'عدّل اسمك', cta: 'حفظ' }); meScreen(); });
  $('#create')?.addEventListener('click', async () => { await askProfile({ title: 'سوّ حسابك', cta: 'حفظ' }); meScreen(); });
  view.querySelectorAll('[data-theme-set]').forEach(b => b.addEventListener('click', () => { setTheme(b.dataset.themeSet); meScreen(); }));
  $('#install')?.addEventListener('click', async () => { installEvt.prompt(); await installEvt.userChoice; installEvt = null; meScreen(); });
  $('#exportBtn')?.addEventListener('click', () => copy('MTCH1:' + btoa(unescape(encodeURIComponent(JSON.stringify(profile)))), 'نسخنا رمز حسابك'));
  $('#importBtn')?.addEventListener('click', () => {
    sheet(`<h2>ألصق رمز حسابك</h2><textarea class="code-box" id="imp" placeholder="MTCH1:…"></textarea>
      <button class="btn btn-primary" id="impGo" style="margin-top:12px">${icon('download')}استرجاع الحساب</button>`, {
      onOpen(el, close) {
        el.querySelector('#impGo').addEventListener('click', () => {
          try {
            const raw = el.querySelector('#imp').value.trim();
            if (!raw.startsWith('MTCH1:')) throw 0;
            const p = JSON.parse(decodeURIComponent(escape(atob(raw.slice(6)))));
            const nick = cleanNick(p.name);
            if (!p.id || !nick.ok) throw 0;
            profile = { id: String(p.id), name: nick.name, createdAt: p.createdAt || Date.now(), stats: p.stats || { played: 0, wins: 0, points: 0 } };
            saveProfile(profile); close(); toast('رجع حسابك'); meScreen();
          } catch { toast('الرمز غير صحيح. تأكد إنك نسخته كامل.'); }
        });
      },
    });
  });
  $('#logout')?.addEventListener('click', () => {
    if (!confirm('حذف اسمك وإحصائياتك من هذا الجهاز؟ (جداول الغرف تبقى)')) return;
    localStorage.removeItem(P_KEY); profile = null; meScreen();
  });
}

// ================= boot =================
if ('serviceWorker' in navigator && location.protocol !== 'file:' && !new URLSearchParams(location.search).has('nosw')) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }));
}
route();
