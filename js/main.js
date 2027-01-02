import { MIN_PLAYERS, MAX_PLAYERS, MAX_STREAM, FULL, STAKE, GUESS_PTS, worth, matchMinute, leagueTable, dailyKey, nextDailyAt } from './engine.js';
import { ROUND_TYPES, MIN_QUESTIONS, LENGTHS, availability, subjectLabel, ASIA } from './questions.js';
import { openRoom, newCode, validCode, isHostOf, markHosted, roomKind, SoloRoom } from './room.js';
import { resultImage, shareResult } from './share.js';
import { clipsSupported, clipsOn, clipList, clipExt, startClips, stopClips, clipTick } from './clips.js';
import { demoHTML, GAME_INFO } from './demos.js';
import { question, clueHTML, optionsHTML, questionHTML, answerHTML, creditHTML, tickClues } from './rounds-ui.js';
import { hub, friends } from './hub.js';
import { challengeMode } from './challenges.js';
import { duelScreen } from './duel.js';
import { boardScreen } from './board.js';
import { riddleScreen, quizScreen } from './day.js';
import { predictScreen, sendDaily, leagueOn } from './league.js';
import { shillaScreen, shillaOn, validGroup, groupPass, forgetGroup, groupLink, roomTable, leaveGroups } from './shilla.js';
import { leaveMode } from './challenge-kit.js';
import { gameScreen, stageScreen, challengeScreen, leavePlay, kicksHTML } from './play.js';
import { play, soundOn, setSound } from './sfx.js';
import { confetti } from './fx.js';
import { kitSVG } from './icons.js';
import { cleanNick, NICK_MSG } from './nick.js';
import { $, esc, ar, clean, icon, toast, sheet, copy, loading, currentRoute, homeRoute } from './ui.js';
import { openBank } from './bank.js';
import * as site from './site.js';
import { WHO_NAME, loadWho, whoPage, whoLobby, bindLobby, drawWho, whoEnd, whoClock } from './who-view.js';

const view = $('#view');

// ================= game types (names in Arabic, answers in English) =================
const KINDS = {
  mixed: { name: 'منوّعة', icon: 'mixed', text: 'من كل الألعاب' },
  ...Object.fromEntries(Object.entries(GAME_INFO).map(([k, g]) => [k, { name: g.name, icon: g.icon, text: g.short }])),
};
// the round types of a room's match ([] = all); older rooms name a single "game"
const gamesOf = s => s?.games || (s?.game && s.game !== 'mixed' ? [s.game] : []);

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

const sfxBtn = $('#sfxBtn');
function syncSfxBtn() {
  sfxBtn.innerHTML = icon(soundOn() ? 'sound' : 'mute');
  sfxBtn.setAttribute('aria-label', soundOn() ? 'اكتم الأصوات' : 'شغّل الأصوات');
  sfxBtn.setAttribute('aria-pressed', soundOn());
}
sfxBtn.addEventListener('click', () => { setSound(!soundOn()); syncSfxBtn(); toast(soundOn() ? 'الأصوات شغّالة' : 'كتمنا الأصوات'); });
syncSfxBtn();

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
  const get = f => fetch('data/' + f).then(r => { if (!r.ok) throw new Error(f + ' ' + r.status); return r.json(); });
  contentP ||= Promise.all([get('players.json'), get('story.json'), get('bank.json')])
    .then(([p, s, b]) => ({ players: p.players, clubs: p.clubs, leagues: p.leagues, countries: p.countries || {}, story: s, bank: openBank(b) }))
    .catch(e => { contentP = null; throw e; });
  return contentP;
}

// ================= router =================
let room = null;      // the open room (kept alive while the app is open)
let roomOff = [];
let clockTimer = null;
const SECTION = { '': 'home', matches: 'matches', match: 'matches', news: 'news', transfers: 'news', trending: 'news', leagues: 'matches', league: 'matches', team: 'matches', games: 'games', riddle: 'games', predict: 'games', s: 'games', who: 'games', vs: 'games', quiz: 'games', friends: 'games', m: 'games', g: 'games', c: 'games', r: 'games', article: 'games', daily: 'games', play: 'games', me: 'me' };

function route() {
  // a page with its own address (like /team/real-madrid/) names its section; a #/ link wins over it
  const home = homeRoute();
  const hash = currentRoute();
  const about = document.getElementById('about');
  if (about) about.hidden = hash !== home;
  const [name, arg, sub] = hash.split('/');
  clearInterval(clockTimer);
  site.stopLive();
  leavePlay();
  leaveMode();
  document.body.classList.remove('in-match', 'tv', 'who-on');
  document.querySelectorAll('.sheet-backdrop').forEach(b => b.remove());
  const sec = SECTION[name] ?? 'home';
  sfxBtn.hidden = sec !== 'games';
  document.querySelectorAll('[data-tab]').forEach(a => a.toggleAttribute('aria-current', a.dataset.tab === sec));
  document.querySelectorAll('[data-tab][aria-current]').forEach(a => a.setAttribute('aria-current', 'page'));
  if (name === 'r') return roomScreen((arg || '').toUpperCase(), sub === 'tv');
  if (room?.spectate || (room?.solo && name !== 'daily')) leaveRoom();
  const page = {
    '': () => site.home(), matches: () => site.matches(arg), match: () => site.matchPage(arg, sub), news: () => site.news(arg || 'all'),
    transfers: () => site.transfers(), trending: () => site.trending(arg), leagues: () => site.leagues(), league: () => site.league(arg, sub || 'table'),
    team: () => site.team(arg), games: () => hub(app), friends: () => friends(app), s: () => shillaScreen(app, arg), m: () => modePage(arg, sub), g: () => (sub ? stageScreen(app, arg, sub) : gameScreen(app, arg)), c: () => challengeScreen(app, arg), riddle: () => riddleScreen(app, arg), predict: () => predictScreen(app, arg), who: () => whoPage(app), vs: () => quizScreen(app), quiz: () => quizScreen(app), daily: dailyScreen, play: () => playAbout(arg), me: meScreen, article: () => { view.innerHTML = ''; },
  }[name] || (() => site.home());
  page();
  view.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
addEventListener('hashchange', route);
// phones keep the app open for days: someone who comes back after a while sees today's news, not the old page
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  const long = hiddenAt && Date.now() - hiddenAt > 15 * 60e3;
  if (long && ['', 'news', 'transfers', 'trending'].includes(currentRoute().split('/')[0]) && !document.querySelector('.sheet-backdrop, #view iframe, #view video')) route();
});

// ================= GAMES: the hub and the solo games (hub.js, play.js) get what they need from here =================
const app = {
  view,
  get profile() { return profile; },
  get room() { return room; },
  askProfile, loadContent, leaveRoom, leaveGroups, showDemo: k => showDemo(k, ''),
  every(ms, f) { clearInterval(clockTimer); clockTimer = setInterval(f, ms); },
  daily() { const day = dailyKey(); return { done: dailyResults()[day], label: dayLabel(day), until: nextDailyAt() }; },
  matchRooms: () => site.todaysQuizzes(),
  // a new room, with its settings already chosen: { ids } = clubs or leagues, { games } = round types
  async startRoom({ streamer = false, ids = null, games = null, who = null } = {}) {
    if (!profile) await askProfile({ title: 'قبل ما نبدأ', cta: 'افتح الغرفة' });
    if (room) leaveRoom();
    const code = newCode();
    markHosted(code, { streamer });
    if (ids || games || who) sessionStorage.setItem('mtch.preset.' + code, JSON.stringify({ ids, games, who }));
    location.hash = '#/r/' + code;
  },
};

function modePage(mode, arg) {
  if (mode === 'duel') return duelScreen(app, arg);
  if (mode === 'board') return boardScreen(app);
  if (['sprint', 'ladder', 'pick', 'timeline'].includes(mode)) return challengeMode(app, mode, arg);
  location.replace('#/games');
}

async function showDemo(kind, lead) {
  let content = null;
  try { content = await loadContent(); } catch { }
  sheet(`<div class="demo" id="demoBox">${demoHTML(kind, content, { lead })}</div>
    <div class="row" style="margin-top:14px">
      <button class="btn btn-ghost" type="button" id="again">${icon('again')}أعد</button>
      <button class="btn btn-primary" type="button" id="gotIt">${icon('check')}فهمت</button>
    </div>`, {
    onOpen(el, close) {
      el.querySelector('#gotIt').addEventListener('click', close);
      el.querySelector('#again').addEventListener('click', () => { el.querySelector('#demoBox').innerHTML = demoHTML(kind, content, { lead }); });
      el.querySelector('#gotIt').focus();
    },
  });
}

// ================= ROOM =================
const out = () => { const to = room.isGroup ? '#/s/' + room.code : '#/games'; leaveRoom(); location.hash = to; };
function leaveRoom() {
  stopClips();
  roomOff.forEach(f => f()); roomOff = [];
  room?.destroy(); room = null;
}

async function roomScreen(code, tv) {
  // the room of a group: for its members; everybody else meets its page first
  const group = shillaOn() && validGroup(code) ? groupPass(code) : null;
  if (validGroup(code) && (!group || !profile || tv)) { location.replace('#/s/' + code); return; }
  if (!group && !validCode(code)) { view.innerHTML = `<div class="empty">${icon('info', 'ic big')}<b>رابط الغرفة غير صحيح.</b><br><br><a class="btn btn-primary" href="#/games">ارجع للألعاب</a></div>`; return; }
  document.body.classList.add('in-match');
  if (tv) document.body.classList.add('tv');
  if (!tv && !profile) {
    view.innerHTML = `<div class="room-code"><small>غرفة</small><b>${code}</b></div>`;
    await askProfile();
  }
  if (!room || room.code !== code || !!room.spectate !== tv) {
    leaveRoom();
    view.innerHTML = `<div class="wait">${icon('ball', 'ic spin')}جاري الدخول للغرفة…</div>`;
    const withWho = roomKind(code) === 'who' || sessionStorage.getItem('mtch.preset.' + code)?.includes('"who":{');
    const getContent = async () => { const c = await loadContent(); if (withWho) c.who = await loadWho(); return c; };
    let opened;
    try { opened = await openRoom(code, profile || { id: 'tv' }, getContent, { spectate: tv, group }); }
    catch { view.innerHTML = `<div class="empty">${icon('wifi', 'ic big')}<b>ما قدرنا نحمّل الأسئلة.</b><br>تأكد من الإنترنت وحدّث الصفحة.</div>`; return; }
    if (room || !location.hash.startsWith('#/r/' + code)) { opened.destroy(); return; } // gone to another page meanwhile
    room = opened;
    // a room opened from a match: its subject is the two clubs
    const pre = sessionStorage.getItem('mtch.preset.' + code);
    if (pre && room.isHost) {
      sessionStorage.removeItem('mtch.preset.' + code);
      try { const { ids, games, who } = JSON.parse(pre), content = ids ? await loadContent() : null; if (!room) return; if (who) { room.setKind('who'); room.setWho(who); } else room.setSettings({ ...(ids ? { subject: { ids }, label: subjectLabel(content, { ids }) } : {}), ...(games ? { games } : {}) }); } catch { }
    }
    roomOff.push(room.on('view', (_, force) => location.hash.startsWith('#/r/' + code) && renderRoom(force === true)));
    roomOff.push(room.on('status', () => location.hash.startsWith('#/r/' + code) && renderRoom(true)));
    roomOff.push(room.on('no', op => toast(op === 'limit' ? 'السيرفر وصل حده اليوم. افتح غرفة جديدة وكمّلوا.' : op === 'rematch' ? 'خلصت الأسئلة الجديدة لهالموضوع. اختر موضوع ثاني.' : 'ما فيه أسئلة كافية لهالموضوع. اختر موضوع ثاني.')));
    roomOff.push(room.on('badname', async reason => {
      await askProfile({ title: 'غيّر اسمك', cta: 'دخول', error: NICK_MSG[reason] || NICK_MSG.bad });
    }));
  }
  lastSig = null;
  renderRoom(true);
  clockTimer = setInterval(updateClock, 200);
}

let lastSig = null, lastKey = null, lastSoft = null;
function renderRoom(force) {
  if (!room) return;
  const v = room.view;
  const status = room.status;
  if (status === 'no-group') { const c = room.code; forgetGroup(c); leaveRoom(); location.replace('#/s/' + c); return; }
  if (['no-host', 'blocked', 'kicked', 'locked', 'full', 'limit'].includes(status)) {
    const msg = {
      kicked: ['kick', 'المضيف أخرجك من الغرفة', 'ما تقدر ترجع لهالغرفة.'],
      locked: ['lock', 'الغرفة مقفلة', 'المضيف قفل الغرفة على لاعبين جدد.'],
      full: ['host', 'الغرفة ممتلئة', 'جرّب غرفة ثانية.'],
      limit: ['clock', 'السيرفر وصل حده اليوم', 'افتحوا غرفة عادية وكمّلوا.'],
      'no-host': ['wifi', 'الغرفة مقفلة الحين', 'صاحب الغرفة لازم يكون فاتح الموقع. أول ما يفتحه تدخل وحدك.'],
      blocked: ['wifi', 'شبكتكم تمنع الاتصال', 'ادخلوا على نفس الواي فاي، أو غيّر من الواي فاي لنت الجوال. إذا اشتغل تدخل وحدك.'],
    }[status];
    view.innerHTML = `<div class="empty">${icon(msg[0], 'ic big')}<b>${msg[1]}</b><br>${msg[2]}<br><br>
      <div class="stack">${['no-host', 'blocked'].includes(status) ? `<button class="btn btn-ghost" id="retry">${icon('again')}حاول مرة ثانية</button>` : ''}
      <a class="btn btn-primary" href="#/friends">${icon('games')}افتح غرفة جديدة</a></div>${room.diag && ['no-host', 'blocked'].includes(status) ? `<p class="hint" dir="ltr">${room.code} · ${room.diag}</p>` : ''}</div>`;
    $('#retry')?.addEventListener('click', () => { const c = room.code, t = room.spectate; leaveRoom(); roomScreen(c, t); });
    return;
  }
  if (!v) {
    view.innerHTML = `${room.isGroup ? '' : `<div class="room-code"><small>غرفة</small><b>${room.code}</b></div>`}<div class="wait">${icon('ball', 'ic spin')}${status === 'offline' ? 'ما فيه اتصال بالإنترنت… نحاول' : room.isGroup ? 'ندخل للغرفة…' : 'نتصل بالمضيف…'}</div>`;
    return;
  }
  const sig = JSON.stringify({ ...v, now: 0 }) + status;
  if (!force && sig === lastSig) return;
  lastSig = sig;
  // when only "who has answered" changed, just that line changes: the picture or the clues are left alone
  const soft = v.match?.stage === 'q' ? JSON.stringify({ ...v, now: 0, match: { ...v.match, answered: 0, done: 0 } }) + status : null;
  if (!force && soft && soft === lastSoft && $('#whoIn')) { $('#whoIn').innerHTML = room.spectate ? tvIn(v) : whoInHTML(v); return; }
  lastSoft = soft;
  const key = (v.kind || '') + v.phase + ':' + v.match?.no + ':' + v.match?.ri + ':' + v.match?.stage;
  const fresh = key !== lastKey;
  lastKey = key;
  const scrollY = window.scrollY;
  document.body.classList.toggle('who-on', v.kind === 'who' && v.phase === 'playing' && !room.spectate);
  if (v.kind === 'who' && !room.spectate) return renderWho(v, fresh, scrollY);
  if (room.spectate) { clipTick(v, v.match ? sinceOpen(v.match) : 0); view.innerHTML = tvHTML(v); }
  else if (v.phase === 'lobby') view.innerHTML = lobbyHTML(v);
  else if (v.phase === 'fulltime' && room.solo) return finishDaily(v);
  else if (v.phase === 'fulltime') view.innerHTML = fulltimeHTML(v);
  else view.innerHTML = matchHTML(v);
  if (!fresh) window.scrollTo(0, scrollY);
  else if (v.phase === 'playing') window.scrollTo(0, 0);
  bindRoom(v);
  updateClock();
  if (fresh && !force) roomSound(v);
}
// "who is my player": its screens are in who-view.js; every phone reads the players from data/who.json itself
let whoData = null;
function renderWho(v, fresh, scrollY) {
  if (!whoData) {
    if (v.phase !== 'lobby') view.innerHTML = `<div class="wait">${icon('ball', 'ic spin')}نجهّز اللاعبين…</div>`;
    loadWho().then(D => { whoData = D; room && renderRoom(true); }).catch(() => { view.innerHTML = `<div class="empty">${icon('wifi', 'ic big')}<b>ما قدرنا نحمّل اللاعبين.</b><br>تأكد من الإنترنت وحدّث الصفحة.</div>`; });
    if (v.phase !== 'lobby') return;
  }
  const leave = `<div class="row" style="margin-top:14px">${room.isHost ? '' : `<button class="btn btn-ghost" id="editMe" type="button">${icon('edit')}تعديل اسمي</button>`}<button class="btn btn-ghost" id="leave" type="button">${icon('exit')}خروج</button></div>`;
  if (v.phase === 'playing') { drawWho(room, view, whoData, { host: room.isHost, menu: whoMenu, banner: statusBanner() }); updateClock(); return; }
  if (v.phase === 'lobby') view.innerHTML = whoLobby(v, { host: room.isHost, avatar, banner: statusBanner(), code: room.code, group: room.isGroup ? groupHead() : '', bottom: leagueBlock(v) + leave });
  else {
    const end = whoEnd(room, whoData, { host: room.isHost, banner: statusBanner(), league: leagueBlock(v), leave });
    view.innerHTML = end.html;
    if (end.first) {
      play('end'); if (end.won) confetti();
      if (profile) { profile.stats ||= { played: 0, wins: 0, points: 0 }; profile.stats.played += 1; if (end.won) profile.stats.wins += 1; saveProfile(profile); }
    }
  }
  window.scrollTo(0, fresh ? 0 : scrollY);
  bindRoom(v); bindLobby(room, view);
}
const kindSwitch = v => (room.isHost && !v.streamer ? `<div class="seg kind-seg" role="group" aria-label="اللعبة">${[['quiz', 'أسئلة سريعة'], ['who', WHO_NAME]].map(([k, n]) => `<button type="button" data-kind="${k}" aria-pressed="${(v.kind || 'quiz') === k}">${n}</button>`).join('')}</div>` : '');
function whoMenu() {
  const v = room.view;
  sheet(`<h2>${WHO_NAME}</h2><div class="stack">
    <button class="btn btn-ghost" type="button" data-do="sound">${icon(soundOn() ? 'sound' : 'mute')}${soundOn() ? 'اكتم الأصوات' : 'شغّل الأصوات'}</button>
    <button class="btn btn-ghost" type="button" data-do="link">${icon('link')}نسخ رابط الدعوة</button>
    ${room.isHost ? `${room.isGroup ? '' : `<button class="btn btn-ghost" type="button" data-do="players">${icon('user')}اللاعبين</button>`}
    ${v.who.game?.set.play === 'phone' ? `<button class="btn btn-ghost" type="button" data-do="skip">${icon('skip')}تخطَّ الدور</button>` : ''}
    <button class="btn btn-ghost" type="button" data-do="end">${icon('stop')}إنهاء الماتش</button>` : ''}
    <button class="btn btn-ghost" type="button" data-do="leave">${icon('exit')}خروج</button></div>`, {
    onOpen(el, close) {
      el.querySelectorAll('[data-do]').forEach(b => b.addEventListener('click', () => {
        close();
        ({
          sound: () => { setSound(!soundOn()); syncSfxBtn(); }, link: () => copy(shareUrl(), 'نسخنا رابط الدعوة'), players: playersSheet, skip: () => room.skip(),
          end: () => { if (confirm('إنهاء الماتش الحين؟ النتيجة ما تنحسب.')) room.endMatch(); },
          leave: () => { if (room.isHost && !room.onServer && !confirm('لو طلعت، الغرفة تتقفل لأصحابك. متأكد؟')) return; out(); },
        })[b.dataset.do]();
      }));
    },
  });
}
// the room's sounds and the winner's confetti, once per moment
function roomSound(v) {
  const m = v.match;
  if (v.phase === 'fulltime') { play('end'); if (room.spectate || (m.winners || []).includes(v.me)) confetti(); return; }
  if (v.phase !== 'playing' || !m) return;
  if (m.stage === 'q') play(m.ri === 0 ? 'start' : 'tap');
  else if (m.stage === 'intro') play('help');
  else if (m.stage === 'call' || m.stage === 'duel') play('start');
  else if (m.stage === 'duelEnd') { play('end'); if (m.duel.won && m.duel.won === v.me) confetti(); }
  else if (m.stage === 'reveal' && !m.last?.skipped) {
    play('kick');
    if (m.duel) play(m.last?.first?.length ? 'goal' : 'miss');
    else if (m.last?.first?.includes(v.me)) play('up');
    else play(room.spectate || m.last?.gained?.[v.me] ? 'goal' : 'miss');
  }
}

const meIn = v => v.players.find(p => p.id === v.me);
const serverNow = () => Date.now() + (room?.offset || 0);
function statusBanner() {
  const s = room.status;
  if (s === 'offline' || s === 'reconnecting') return `<div class="status-line warn" role="status">${icon('wifi')}انقطع الاتصال… نعيد المحاولة</div>`;
  if (s === 'reclaiming') return `<div class="status-line" role="status">${icon('clock')}نجهّز الغرفة…</div>`;
  if (room.isHost && room.onServer === false && room.view?.phase === 'lobby') return `<div class="status-line" role="status">${icon('info')}خلّ هذي الصفحة مفتوحة حتى يدخلون أصحابك</div>`;
  if (s?.startsWith?.('error')) return `<div class="status-line warn" role="status">${icon('info')}مشكلة في الاتصال. جرّب تحدّث الصفحة.</div>`;
  return '';
}
function shareUrl(code = room.code) {
  if (room?.isGroup) return groupLink(code);
  const u = new URL(location.href);
  u.pathname = '/'; u.search = ''; u.hash = '#/r/' + code; // invites always open the home address
  return u.toString();
}
const groupHead = () => `<div class="sq-room"><b dir="auto">${esc(room.group?.name || 'شلّتك')}</b><button class="btn btn-ghost" id="copyLink" type="button">${icon('link')}ادعُ صاحب</button></div>`;
function inviteHTML(compact = false) {
  if (room.isGroup) return compact ? '' : groupHead();
  return `<div class="invite">
    ${compact ? '' : `<div class="room-code"><small>رمز الغرفة</small><b>${room.code}</b></div>`}
    <button class="btn btn-primary" id="copyLink" type="button">${icon('link')}نسخ رابط الدعوة</button>
    <div class="row">
      <button class="btn btn-discord" id="discordBtn" type="button">${icon('chat')}ديسكورد</button>
      <button class="btn btn-ghost" id="copyCode" type="button">${icon('copy')}نسخ الرمز</button>
    </div>
  </div>`;
}

let typesOpen = false; // the list of games in the lobby
let content = null; // the host's question data (for the lobby's counts)
function lobbyHTML(v) {
  const online = v.players.filter(p => p.online);
  const host = room.isHost;
  const max = v.streamer ? MAX_STREAM : MAX_PLAYERS;
  content = room.content?.players ? room.content : null;
  const s = v.settings;
  let avail = null, typesOk = [];
  if (host && content) {
    avail = availability(content, s.subject, room.usedKeys(), room.blocked());
    typesOk = ROUND_TYPES.filter(t => avail[t] >= MIN_QUESTIONS);
  }
  const gameOk = g => g === 'mixed' ? typesOk.length > 0 : typesOk.includes(g);
  const chosen = gamesOf(s);
  const ready = chosen.length ? chosen.some(gameOk) : gameOk('mixed');
  const canStart = online.length >= MIN_PLAYERS && (!host || ready);
  const shown = v.players.slice(0, v.streamer ? 60 : 24);
  return `
    ${statusBanner()}
    ${kindSwitch(v)}
    ${v.streamer ? `<div class="stream-tag">${icon('tv')}غرفة بث · حتى ${ar(max)} لاعب</div>` : ''}
    ${inviteHTML()}
    ${host && v.streamer ? `<a class="btn btn-ghost" style="margin-top:10px" href="#/r/${room.code}/tv" target="_blank" rel="noopener">${icon('tv')}افتح شاشة البث في تبويب جديد</a>` : ''}

    <section class="setup" aria-label="إعدادات اللعبة">
      <div class="setup-row"><span class="setup-l">الموضوع</span>
        ${host ? `<button class="subject-btn" id="pickSubject" type="button"><b dir="auto">${esc(s.label || subjectLabelSafe(s))}</b><span>تغيير</span></button>`
          : `<b class="subject-ro" dir="auto">${esc(s.label || 'الأشهر')}</b>`}
      </div>
      <details class="types-box" id="typesBox" ${typesOpen ? 'open' : ''}><summary><span class="setup-l">الألعاب</span><b>${chosen.length ? chosen.map(g => KINDS[g].name).join('، ') : KINDS.mixed.name}</b>${host ? '<span class="chg">تغيير</span>' : ''}</summary>
      <div class="types" role="group" aria-label="نوع الجولات">
        ${['mixed', ...ROUND_TYPES].map(g => {
          const ok = !host || !avail || gameOk(g);
          const n = avail && g !== 'mixed' ? avail[g] : null;
          const why = avail && !ok ? (g === 'mixed' ? 'ما فيه أسئلة كافية' : `فيه ${ar(n)} سؤال بس (نحتاج ${ar(MIN_QUESTIONS)})`) : '';
          return `<button class="type ${ok ? '' : 'off'}" type="button" data-game="${g}" aria-pressed="${g === 'mixed' ? !chosen.length : chosen.includes(g)}" ${host && ok ? '' : 'disabled'}>
            ${icon(KINDS[g].icon)}<b>${KINDS[g].name}</b><small>${why || (n != null ? `${ar(n)} سؤال` : KINDS[g].text)}</small></button>`;
        }).join('')}
      </div></details>
      <div class="setup-row"><span class="setup-l">عدد الجولات</span>
        <div class="seg seg-sm" role="group" aria-label="عدد الجولات">${LENGTHS.map(n => `<button type="button" data-len="${n}" aria-pressed="${s.length === n}" ${host ? '' : 'disabled'}>${ar(n)}</button>`).join('')}</div>
      </div>
    </section>

    <div class="section-h"><h3>اللاعبين (${ar(online.length)}/${ar(max)})</h3>
      ${room.isGroup ? '' : host ? `<button class="link-btn" id="lockBtn" type="button">${icon(v.locked ? 'lock' : 'unlock')}${v.locked ? 'الغرفة مقفلة' : 'قفل الغرفة'}</button>` : (v.locked ? `<span class="hint">${icon('lock')}مقفلة</span>` : '')}
    </div>
    <div class="players">
      ${shown.map(p => `<div class="player ${p.online ? '' : 'off'} ${p.id === v.me ? 'me' : ''}">
        ${p.id === v.hostId ? `<span class="tag" title="المضيف">${icon('host')}</span>` : ''}
        ${avatar(p.name, p.color)}<span class="nm" dir="auto">${esc(p.name)}</span>
        ${host && !room.isGroup && p.id !== v.me ? `<button class="kick-btn" data-kick="${esc(p.id)}" aria-label="إخراج ${esc(p.name)}">إخراج</button>` : ''}
      </div>`).join('')}
      ${v.players.length > shown.length ? `<div class="player more">+${ar(v.players.length - shown.length)}</div>` : ''}
    </div>
    ${host
      ? `<button class="btn btn-green" id="kickoffBtn" ${canStart ? '' : 'disabled'}>${icon('whistle')}ابدأ الماتش</button>
         <p class="hint">${online.length < MIN_PLAYERS ? 'تحتاج لاعب ثاني على الأقل. أرسل رابط الدعوة.' : ready ? `${ar(s.length)} جولة · أول جواب صح ياخذ ${ar(FULL)} نقطة` : 'اختر نوع جولات متاح أو موضوع ثاني'}</p>`
      : `<div class="wait">${icon('ball', 'ic spin')}بانتظار ${esc(v.players.find(p => p.id === v.hostId)?.name || 'المضيف')} يبدأ الماتش</div>`}
    ${leagueBlock(v)}
    <div style="margin-top:18px" class="row">
      ${room.isHost ? '' : `<button class="btn btn-ghost" id="editMe" type="button">${icon('edit')}تعديل اسمي</button>`}
      <button class="btn btn-ghost" id="leave" type="button">${icon('exit')}خروج</button>
    </div>`;
}
function subjectLabelSafe(s) { return content ? subjectLabel(content, s.subject) : 'الأشهر'; }

function leagueBlock(v) {
  if (room.isGroup) return room.group && v.phase === 'fulltime' ? roomTable(room.group, v.me, room.code) : '';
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
  const c = room.content; if (!c?.players) return;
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
            <button type="button" class="subj subj-all" id="asiaPack"><span class="subj-img">${icon('trophy')}</span><span class="subj-t"><b>كأس آسيا</b><small>لاعبين من منتخبات آسيا: العراق، السعودية، اليابان، كوريا وغيرها</small></span></button>
            <div class="setup-l">أندية</div><div class="subj-list">${famousClubs.map(x => subjectCard(c, x)).join('')}</div>
            <div class="setup-l">دوريات</div><div class="subj-list">${famousLeagues.map(x => subjectCard(c, x)).join('')}</div>`;
          body.querySelector('#allFamous').addEventListener('click', () => { choose([]); close(); });
          body.querySelector('#asiaPack').addEventListener('click', () => { choose([ASIA]); close(); });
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
// the same order as the room's: more points first, then the lower total answer time
const better = m => (a, b) => (m.scores[b] || 0) - (m.scores[a] || 0) || (m.times?.[a] || 0) - (m.times?.[b] || 0);
function scoreboard(v) {
  const m = v.match;
  const rd = m.round || {};
  const kind = KINDS[rd.k] || KINDS.mixed;
  const mine = m.scores[v.me] ?? 0;
  const pos = Object.keys(m.scores).sort(better(m)).indexOf(v.me) + 1;
  return `<div class="scoreboard" role="group" aria-label="لوحة النتيجة">
      <div class="minute" id="minute" aria-label="الدقيقة">0'</div>
      <div class="what"><b>${m.duel ? icon('duel') + 'نزال' : icon(kind.icon) + kind.name}</b><small>${m.duel ? 'أفضل من 3 أسئلة' : `جولة ${ar(m.pos + 1)} من ${ar(m.n)}`}</small></div>
      <div class="mine">${ar(mine)}<small>${pos && !room?.solo ? 'المركز ' + ar(pos) : 'نقاطك'}</small></div>
    </div>
    ${room?.solo ? kicksHTML(room.marks.slice(0, m.stage === 'reveal' ? m.ri + 1 : m.ri), { now: m.ri, n: m.n, cls: 'plain' }) : ''}
    <div class="timebar" aria-hidden="true"><i id="timebar"></i></div>`;
}

// the name of the next game, large in the middle of the screen
const titleCard = rd => `<div class="title-card">${icon(KINDS[rd.k].icon)}<b>${KINDS[rd.k].name}</b></div>`;

// ---------- a duel ----------
const playerOf = (v, id) => v.players.find(p => p.id === id) || { name: '؟', color: '#5B6880' };
const nameOf = (v, id) => `<bdi>${esc(playerOf(v, id).name)}</bdi>`;
// the two players and their goals. guess: the names are buttons for the others
function duelSides(v, { guess = false } = {}) {
  const d = v.match.duel;
  const side = id => {
    const p = playerOf(v, id), inner = `${avatar(p.name, p.color, 'av big')}<b dir="auto">${esc(p.name)}</b>`;
    return guess ? `<button type="button" class="duel-p" data-guess="${esc(id)}" aria-pressed="${d.mine === id}" ${d.mine ? 'disabled' : ''}>${inner}</button>`
      : `<div class="duel-p ${d.won === id ? 'won' : ''}">${inner}</div>`;
  };
  return `<div class="duel-sides">${side(d.a)}<span class="duel-mid" dir="rtl">${v.match.stage === 'duel' ? 'ضد' : `${ar(d.goals[d.a] || 0)} - ${ar(d.goals[d.b] || 0)}`}</span>${side(d.b)}</div>`;
}
function duelHTML(v) {
  const m = v.match, d = m.duel, tv = room.spectate, mine = !m.watch;
  if (m.stage === 'call') {
    const me = d.caller === v.me;
    return `<div class="duel"><h2>${icon('duel')}نزال</h2>${me
      ? `<p class="duel-say">اختر خصمك</p><div class="duel-list">${d.list.map(id => `<button type="button" data-call="${esc(id)}">${avatar(playerOf(v, id).name, playerOf(v, id).color)}<b dir="auto">${esc(playerOf(v, id).name)}</b><span>${ar(m.scores[id] || 0)}</span></button>`).join('')}</div>`
      : `<p class="duel-say">${nameOf(v, d.caller)} يختار خصمه</p>`}</div>`;
  }
  if (m.stage === 'duel') return `<div class="duel"><h2>${icon('duel')}نزال</h2>${duelSides(v, { guess: !mine && !tv })}
    <p class="duel-say">${mine ? `الفايز ياخذ ${ar(STAKE)} نقطة من الخاسر` : d.mine ? 'وصل توقعك' : `مين يفوز؟ ${tv ? '' : `<span dir="ltr">+${ar(GUESS_PTS)}</span>`}`}</p></div>`;
  const right = d.right?.includes(v.me);
  return `<div class="duel"><h2>${icon(d.won ? 'trophy' : 'duel')}${d.won ? `فاز ${nameOf(v, d.won)}` : 'تعادل'}</h2>${duelSides(v)}
    ${d.won ? `<p class="duel-say">${nameOf(v, d.won)} <span class="up" dir="ltr">+${ar(STAKE)}</span> · ${nameOf(v, d.won === d.a ? d.b : d.a)} <span class="down" dir="ltr">-${ar(d.lost)}</span></p>` : '<p class="duel-say">ما أحد خسر نقاط</p>'}
    ${right ? `<p class="verdict ok">${icon('check')}توقعك صح <span dir="ltr">+${ar(GUESS_PTS)}</span></p>` : d.mine && d.won ? `<p class="verdict no">${icon('x')}توقعك غلط</p>` : ''}</div>`;
}

function topPoints(v, deltas = {}) {
  const m = v.match;
  const rows = v.players.filter(p => p.id in m.scores).map(p => ({ p, d: deltas[p.id] || 0, total: m.scores[p.id] || 0 })).sort((a, b) => better(m)(a.p.id, b.p.id));
  const top = rows.slice(0, 10);
  const meRow = rows.find(r => r.p.id === v.me);
  if (meRow && !top.includes(meRow)) top.push(meRow);
  const first = m.stage === 'reveal' ? m.last?.first || [] : [], tk = m.stage === 'reveal' ? m.last?.tk || [] : [];
  return `<ol class="points">${top.map(r => `<li class="${r.p.id === v.me ? 'me' : ''} ${first.includes(r.p.id) ? 'gold' : ''}"><span class="pos">${ar(rows.indexOf(r) + 1)}</span>${avatar(r.p.name, r.p.color)}<span class="nm" dir="auto">${esc(r.p.name)}</span>
      ${first.includes(r.p.id) ? icon('star') : tk.includes(r.p.id) ? icon('ticket') : ''}${r.d ? `<span class="pt plus" dir="ltr">+${ar(r.d)}</span>` : '<span class="pt"></span>'}<span class="tot">${ar(r.total)}</span></li>`).join('')}</ol>`;
}

// who has answered (never what they answered)
function whoInHTML(v) {
  const m = v.match, here = v.players.filter(p => p.online);
  if (m.duel) return `<p class="hint">${m.watch ? `${icon('show')}النزال بين ${nameOf(v, m.duel.a)} و${nameOf(v, m.duel.b)}` : m.mine != null || pendingFor(m) ? `${icon('check')}تم` : `${icon('clock')}أول جواب صح ياخذ السؤال`}</p>`;
  const done = m.mine != null || m.ticketed || pendingFor(m);
  const text = m.late ? `${icon('clock')}دخلت وسط السؤال: تلعب من الجولة الجاية` : done ? `${icon('check')}تم. بانتظار الباقين (${ar(m.answered)}/${ar(here.length)})` : room.solo ? `${icon('clock')}جاوب بسرعة: 100 نقطة للصح و50 زيادة للأسرع` : `${icon('star')}أول جواب صح ياخذ ${ar(FULL)}`;
  const faces = here.length > 1 && here.length <= 24 && Array.isArray(m.done) ? `<div class="who-in" aria-hidden="true">${here.map(p => `<span class="${m.done.includes(p.id) ? 'in' : ''}">${avatar(p.name, p.color)}${icon('check')}</span>`).join('')}</div>` : '';
  return `<p class="hint" ${done ? 'role="status"' : ''}>${text}</p>${faces}`;
}
const pendingFor = m => pending && pending.no === m.no && pending.ri === m.ri && m.stage === 'q';
const sinceOpen = m => Math.max(0, serverNow() - m.stageStart);

// an answer this phone sent that the host has not confirmed yet: keeps the choices locked meanwhile
let pending = null;
// when this question appeared here: the host is told how long this phone had it
let shown = { key: '', at: 0 };
const hadFor = () => Math.round(performance.now() - shown.at);
// the ticket: skips the question and takes what it is worth now
const ticketHTML = m => (m.tickets > 0 && !m.duel && !m.late && m.mine == null && !m.ticketed ? `<button class="ticket" id="ticketBtn" type="button" aria-label="تذكرة عبور: تخطَّ السؤال وخذ نقاطه">${icon('ticket')}<span>تذكرة عبور</span><b id="ticketNow" dir="ltr">+${ar(worth(sinceOpen(m), m.round.ms))}</b></button>` : '');
function matchHTML(v) {
  let m = v.match;
  if (m.mine == null && !m.ticketed && pendingFor(m)) m = pending.tk ? { ...m, ticketed: true } : { ...m, mine: pending.v };
  const rd = m.round;
  let body = '';
  if (['call', 'duel', 'duelEnd'].includes(m.stage)) body = duelHTML(v) + (m.stage === 'duelEnd' ? topPoints(v) : '');
  else if (!rd) body = `<div class="wait">${icon('ball', 'ic spin')}لحظة…</div>`;
  else if (m.stage === 'intro') body = titleCard(rd);
  else if (m.stage === 'q') {
    const key = m.no + ':' + m.ri;
    if (shown.key !== key) shown = { key, at: performance.now() };
    body = (m.duel ? duelSides(v) : '') + questionHTML(rd, m, { interactive: !m.late && !m.watch && !m.ticketed, elapsed: sinceOpen(m), below: `${ticketHTML(m)}<div id="whoIn">${whoInHTML(v)}</div>` });
  } else if (m.stage === 'reveal') {
    const got = m.last?.gained?.[v.me] || 0, first = m.last?.first || [];
    const res = m.last?.skipped ? `<p class="verdict">المضيف تخطّى السؤال</p>`
      : m.duel ? `<p class="verdict ${first.length ? 'ok' : ''}">${first.length ? `${icon('ball')}السؤال لـ${first.map(id => nameOf(v, id)).join(' و')}` : 'ما أحد جاوبها'}</p>`
      : m.ticketed ? `<p class="verdict ok">${icon('ticket')}تذكرة عبور <span dir="ltr">+${ar(got)}</span></p>`
      : first.includes(v.me) ? `<p class="verdict gold">${icon('star')}أول واحد! <span dir="ltr">+${ar(got)}</span></p>`
      : m.mine == null ? `<p class="verdict">ما جاوبت</p>`
      : got ? `<p class="verdict ok">${icon('check')}صح! <span dir="ltr">+${ar(got)}</span></p>` : `<p class="verdict no">${icon('x')}خطأ</p>`;
    body = `${m.duel ? duelSides(v) : ''}<div class="reveal-row">${res}${answerHTML(rd)}</div>${questionHTML(rd, m, { interactive: false, below: creditHTML(rd) })}
      ${room.solo || m.duel ? '' : topPoints(v, m.last?.gained)}
      ${m.paused ? `<div class="status-line">${icon('pause')}المضيف وقّف اللعب مؤقتاً</div>` : ''}
      ${room.solo ? '' : `<button class="link-btn flag" id="flagBtn" type="button" ${m.last?.flags?.includes?.(v.me) ? 'disabled' : ''}>${icon('flag')}${m.last?.flags?.includes?.(v.me) ? 'وصلنا بلاغك' : 'السؤال فيه خطأ؟'}</button>`}`;
  }
  return statusBanner() + scoreboard(v) + body + (room.isHost ? hostBar(v) : '');
}

function hostBar(v) {
  const m = v.match;
  return `<div class="hostbar" role="group" aria-label="تحكم المضيف">
    <button type="button" id="skipBtn">${icon('skip')}<span>${['reveal', 'duelEnd'].includes(m.stage) ? 'التالي' : 'تخطّي'}</span></button>
    <button type="button" id="pauseBtn" aria-pressed="${!!m.paused}">${icon(m.paused ? 'play' : 'pause')}<span>${m.paused ? 'كمّل' : 'وقفة'}</span></button>
    ${room.isGroup ? '' : `<button type="button" id="lockBtn" aria-pressed="${!!v.locked}">${icon(v.locked ? 'lock' : 'unlock')}<span>${v.locked ? 'مقفلة' : 'قفل'}</span></button>
    <button type="button" id="playersBtn">${icon('user')}<span>${ar(v.players.filter(p => p.online).length)}</span></button>`}
    <button type="button" id="endMatch">${icon('x')}<span>إنهاء</span></button>
  </div>`;
}

function winnerHTML(v) {
  const w = (v.match.winners || []).map(id => v.players.find(p => p.id === id)).filter(Boolean);
  return `<div class="winner">
      ${icon('trophy', 'ic trophy')}
      <b dir="auto">${w.length > 1 ? 'تعادل: ' + w.map(x => esc(x.name)).join(' و') : w.length ? esc(w[0].name) : 'ما أحد سجّل'}</b>
      ${w.length === 1 ? '<small>بطل الماتش</small>' : ''}
    </div>`;
}
// the first three on their steps (from three players up, and only when somebody scored)
function podiumHTML(rank) {
  if (rank.length < 3 || !rank[0].score) return '';
  return `<div class="podium" aria-hidden="true">${[1, 0, 2].map(i => `<div class="step s${i + 1}">${avatar(rank[i].p.name, rank[i].p.color, 'av big')}<b dir="auto">${esc(rank[i].p.name)}</b><span>${ar(i + 1)}</span></div>`).join('')}</div>`;
}
// the final ranking, ties already settled by time: the first ten, and me
const finalRank = v => (v.match.ranking || []).map(r => ({ ...r, p: v.players.find(p => p.id === r.id) })).filter(r => r.p);
function finalHTML(rank, me) {
  const top = rank.slice(0, 10), mine = rank.find(r => r.id === me);
  if (mine && !top.includes(mine)) top.push(mine);
  return `<ol class="points">${top.map(r => `<li class="${r.id === me ? 'me' : ''}"><span class="pos">${ar(rank.indexOf(r) + 1)}</span>${avatar(r.p.name, r.p.color)}<span class="nm" dir="auto">${esc(r.p.name)}</span><span class="tot">${ar(r.score)}</span></li>`).join('')}</ol>`;
}
function fulltimeHTML(v) {
  const m = v.match, rank = finalRank(v);
  countMatch(v);
  return `${statusBanner()}
    <div class="scoreboard"><div class="minute">90'</div><div class="what"><b>${icon('whistle')}صافرة النهاية</b><small>${ar(m.n)} جولة</small></div><div class="mine">${ar(m.scores[v.me] ?? 0)}<small>نقاطك</small></div></div>
    ${winnerHTML(v)}
    ${podiumHTML(rank)}
    ${finalHTML(rank, v.me)}
    ${rank.some(r => r.id === v.me) ? `<button class="btn btn-ghost" id="shareResult" type="button">${icon('share')}شارك نتيجتك</button>` : ''}
    ${room.isHost
      ? `<button class="btn btn-green" id="rematchBtn">${icon('again')}إعادة الماتش</button><p class="hint">أسئلة جديدة كل مرة، وما يتكرر سؤال في هالغرفة</p>
         <button class="btn btn-ghost" id="toLobby" style="margin-top:8px">${icon('edit')}غيّر الموضوع أو نوع الجولات</button>`
      : `<div class="wait">${icon('ball', 'ic spin')}بانتظار المضيف يضغط «إعادة الماتش»</div>`}
    ${leagueBlock(v)}
    ${room.isGroup ? '' : '<div class="section-h"><h3>ادعُ أحد</h3></div>'}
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

// ================= the daily challenge: 5 questions, the same for everyone today, once a day =================
const DR_KEY = 'mtch.daily.results';
const dailyResults = () => { try { return JSON.parse(localStorage.getItem(DR_KEY)) || {}; } catch { return {}; } };
function saveDailyResult(day, r) {
  const all = { ...dailyResults(), [day]: r };
  localStorage.setItem(DR_KEY, JSON.stringify(Object.fromEntries(Object.keys(all).sort().slice(-30).map(k => [k, all[k]]))));
}
const dayLabel = day => new Date(day + 'T12:00:00Z').toLocaleDateString('ar-u-nu-latn', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const dailyUrl = () => new URL('/daily/', location.origin).toString();
function savedDailyInPlay(day) {
  try { const s = JSON.parse(localStorage.getItem('mtch.daily.state')); return s?.day === day && s.me === profile?.id && s.state?.phase === 'playing'; } catch { return false; }
}

// a room about a match: the subject is the clubs in the link (#/play/Q1,Q2)
async function playAbout(arg) {
  const ids = arg === ASIA ? [ASIA] : String(arg || '').split(',').filter(x => /^Q\d+$/.test(x)).slice(0, 5);
  if (!ids.length) return hub(app);
  if (!profile) await askProfile({ title: 'قبل ما نبدأ', cta: 'افتح الغرفة' });
  if (currentRoute() !== 'play/' + arg) return;
  if (room) leaveRoom();
  const code = newCode();
  markHosted(code);
  sessionStorage.setItem('mtch.preset.' + code, JSON.stringify({ ids }));
  location.replace(location.pathname + location.search + '#/r/' + code); // Back does not open a second room
}

async function dailyScreen() {
  const day = dailyKey();
  const done = dailyResults()[day];
  if (done) return dailyDone(day, done);
  if ((room?.solo && room.day === day) || savedDailyInPlay(day)) return playDaily(day);
  view.innerHTML = `<section class="daily-intro">
      <span class="daily-date">${icon('calendar')}${dayLabel(day)}</span>
      <h1>تحدي اليوم</h1>
      <p>5 أسئلة عن أشهر اللاعبين. نفس الأسئلة للكل اليوم، ومرة وحدة بس. شارك نتيجتك وشوف مين من أصحابك يغلبك.</p>
      <ul class="daily-facts">
        <li>${icon('check')}4 خيارات وجواب واحد صح</li>
        <li>${icon('clock')}100 نقطة للصح، و50 زيادة للأسرع</li>
        <li>${icon('calendar')}تحدي جديد كل يوم الساعة 12 بالليل بتوقيت بغداد والرياض</li>
      </ul>
      <button class="btn btn-primary" id="dailyGo" type="button">${icon('play')}ابدأ التحدي</button>
    </section>`;
  $('#dailyGo').addEventListener('click', () => playDaily(day));
}

async function playDaily(day) {
  if (!profile) await askProfile({ title: 'اسمك على النتيجة', cta: 'يلا نبدأ' });
  let content;
  try { content = await loadContent(); }
  catch { view.innerHTML = `<div class="empty">${icon('wifi', 'ic big')}<b>ما قدرنا نحمّل الأسئلة.</b><br>تأكد من الإنترنت وحدّث الصفحة.</div>`; return; }
  if (currentRoute() !== 'daily') return;
  if (!(room?.solo && room.day === day)) {
    leaveRoom();
    room = new SoloRoom(profile, content, day);
    if (!room.state) { leaveRoom(); toast('ما قدرنا نجهّز تحدي اليوم. جرّب بعد شوي.'); return; }
    roomOff.push(room.on('view', () => currentRoute() === 'daily' && renderRoom()));
  }
  document.body.classList.add('in-match');
  lastSig = null;
  renderRoom(true);
  clearInterval(clockTimer);
  clockTimer = setInterval(updateClock, 200);
}

function finishDaily(v) {
  const day = room.day;
  const n = v.match.n || room.marks.length;
  const marks = Array.from({ length: n }, (_, i) => !!room.marks[i]);
  const r = { score: v.match.scores[v.me] ?? 0, right: marks.filter(Boolean).length, n, marks, name: profile?.name || '' };
  saveDailyResult(day, r);
  sendDaily(day, r.right);
  localStorage.removeItem('mtch.daily.state');
  leaveRoom();
  clearInterval(clockTimer);
  document.body.classList.remove('in-match');
  dailyDone(day, r);
}

function dailyDone(day, r) {
  const left = Math.max(0, nextDailyAt() - Date.now());
  const h = Math.floor(left / 3600e3), mm = Math.floor((left % 3600e3) / 60e3);
  view.innerHTML = `<section class="daily-done">
      <span class="daily-date">${icon('calendar')}تحدي اليوم · ${dayLabel(day)}</span>
      <div class="daily-score"><b>${ar(r.score)}</b><small>نقطة</small></div>
      <p class="daily-right">${ar(r.right)} من ${ar(r.n)} صح</p>
      <div class="daily-marks" aria-label="${ar(r.right)} صح من ${ar(r.n)}">${r.marks.map(ok => `<span class="${ok ? 'ok' : 'no'}">${icon(ok ? 'check' : 'x')}</span>`).join('')}</div>
      <div class="stack">
        <button class="btn btn-primary" id="dailyShare" type="button">${icon('share')}شارك نتيجتك وتحدّى أصحابك</button>
        <button class="btn btn-ghost" id="dailyCopy" type="button">${icon('copy')}انسخ النتيجة</button>
        ${leagueOn() ? `<a class="btn btn-ghost" href="#/predict">${icon('trophy')}توقع النتائج</a>` : ''}
        <a class="btn btn-ghost" href="#/games">${icon('games')}العب مع أصحابك في غرفة</a>
      </div>
      <p class="hint">${icon('clock')}التحدي الجاي بعد <b dir="ltr">${h}:${String(mm).padStart(2, '0')}</b></p>
    </section>`;
  const line = `ماتش الشلة · تحدي اليوم ${dayLabel(day)}\n${r.right} من ${r.n} صح · ${r.score} نقطة\nتقدر تغلبني؟`;
  $('#dailyCopy').addEventListener('click', () => copy(line + '\n' + dailyUrl(), 'نسخنا النتيجة مع الرابط'));
  $('#dailyShare').addEventListener('click', async e => {
    e.currentTarget.disabled = true;
    try {
      const blob = await resultImage({ kicker: dayLabel(day), title: 'تحدي اليوم', big: ar(r.score), unit: 'نقطة', line: `${ar(r.right)} من ${ar(r.n)} صح`, marks: r.marks, name: r.name, footer: 'تقدر تغلبني؟ ' + location.host + '/daily' });
      await shareResult(blob, line, dailyUrl());
    } finally { const b = $('#dailyShare'); if (b) b.disabled = false; }
  });
}

async function shareRoomResult(v) {
  const m = v.match;
  const rank = m.ranking || [];
  const pos = rank.findIndex(r => r.id === v.me) + 1;
  const pts = m.scores[v.me] ?? 0;
  const winners = (m.winners || []).map(id => v.players.find(p => p.id === id)?.name).filter(Boolean);
  const url = new URL('/games/', location.origin).toString();
  const line = `خلصنا ماتش في ماتش الشلة: جبت ${pts} نقطة وطلعت ${pos} من ${rank.length}. تقدر تغلبني؟`;
  const blob = await resultImage({ kicker: subjectLabelSafe(v.settings), title: 'صافرة النهاية', big: ar(pts), unit: 'نقطة', line: `المركز ${ar(pos)} من ${ar(rank.length)}`, name: winners.length ? 'بطل الماتش: ' + winners.join(' و') : '', footer: 'العب مع أصحابك: ' + location.host + '/games' });
  await shareResult(blob, line, url);
}

// ---------- clips recorded on the stream screen ----------
function showClips() {
  const list = clipList().slice().reverse();
  const name = c => `mtch-${new Date(c.at).toISOString().slice(0, 10)}-round-${c.round}.${clipExt()}`;
  sheet(`<h2>المقاطع</h2><p class="hint">مقاطع طولية جاهزة لتيك توك وريلز وشورتس. تنحفظ هنا بس، وتروح إذا سكرت الصفحة.</p>
    <div class="clip-list">${list.map((c, i) => `<div class="clip-row"><video src="${URL.createObjectURL(c.blob)}" muted playsinline preload="metadata"></video><span><b>${esc(c.label)}</b><small>${ar(c.secs)} ثانية</small></span><a class="btn btn-ghost" download="${name(c)}" href="${URL.createObjectURL(c.blob)}" data-i="${i}">${icon('download')}حفظ</a></div>`).join('')}</div>`, {
    onOpen(el) { el.querySelectorAll('.clip-row video').forEach(vd => vd.addEventListener('click', () => (vd.paused ? vd.play() : vd.pause()))); },
  });
}

const tvIn = v => v.match.duel ? `${nameOf(v, v.match.duel.a)} ضد ${nameOf(v, v.match.duel.b)}` : `جاوبوا من جوالاتكم · ${ar(v.match.answered)} جاوبوا`;
// ---------- the stream screen (a spectator: never sees the answer before the reveal) ----------
// One 16:9 picture that never scrolls: the code large in the lobby, then question and ranking, then the podium.
let codeHidden = false;
function tvHTML(v) {
  codeHidden = sessionStorage.getItem('mtch.hide.' + room.code) === '1';
  const m = v.match, lobby = v.phase === 'lobby' || !m, end = v.phase === 'fulltime';
  const online = v.players.filter(p => p.online);
  const codeBox = `<div class="tv-code ${codeHidden ? 'hidden' : ''}">
      <div class="tv-code-in"><small>ادخل <b dir="ltr">${esc(location.host)}/games</b> واكتب الرمز</small><b class="c">${room.code}</b></div>
      <div class="tv-cover">${icon('lock')}الرمز مخفي</div>
    </div>`;
  const tools = `<span class="tv-tools"><button class="link-btn" id="hideCode" type="button">${icon(codeHidden ? 'show' : 'hide')}${codeHidden ? 'أظهر الرمز' : 'أخفِ الرمز'}</button>
    ${clipsSupported() ? `<button class="link-btn ${clipsOn() ? 'rec' : ''}" id="clipsBtn" type="button">${icon(clipsOn() ? 'stop' : 'record')}${clipsOn() ? 'وقّف التسجيل' : 'سجّل مقاطع'}</button>${clipList().length ? `<button class="link-btn" id="clipsList" type="button">${icon('download')}المقاطع (${ar(clipList().length)})</button>` : ''}` : ''}</span>`;
  let main = '';
  if (lobby) {
    main = `<div class="tv-join"><h1 class="tv-h">انضموا للغرفة</h1>${codeBox}
      <p class="tv-sub">${ar(online.length)} لاعب جاهز · الموضوع: <span dir="auto">${esc(v.settings.label || 'الأشهر')}</span></p>
      <div class="tv-names">${online.slice(0, 60).map(p => `<span dir="auto" style="--c:${esc(p.color)}">${esc(p.name)}</span>`).join('')}</div></div>`;
  } else if (end) {
    main = `<div class="tv-end">${winnerHTML(v)}${podiumHTML(finalRank(v))}</div>`;
  } else if (m.stage === 'intro') main = titleCard(m.round);
  else if (['call', 'duel', 'duelEnd'].includes(m.stage)) {
    main = duelHTML(v);
  } else if (m.round) {
    const rd = m.round, revealed = m.stage === 'reveal', clue = clueHTML(rd, revealed, sinceOpen(m));
    main = `<div class="tv-q k-${rd.k}"><div class="tv-top"><span>${icon(KINDS[rd.k].icon)}${KINDS[rd.k].name}${m.duel ? '' : ` · جولة ${ar(m.pos + 1)} من ${ar(m.n)}`}</span>${m.duel ? `<span class="duel-chip">${icon('duel')}${nameOf(v, m.duel.a)} <b>${ar(m.duel.goals[m.duel.a])} - ${ar(m.duel.goals[m.duel.b])}</b> ${nameOf(v, m.duel.b)}</span>` : ''}</div>
        <div class="tv-ask"><p class="q-h">${question(rd)}</p>${revealed ? answerHTML(rd) : ''}</div>
        <div class="timebar" aria-hidden="true"><i id="timebar"></i></div>
        <div class="tv-grid ${clue ? '' : 'alone'}">${clue ? `<div>${clue}</div>` : ''}<div>${optionsHTML(rd, { ...m, mine: null }, false)}</div></div>
        <div class="tv-foot">${revealed ? creditHTML(rd) : `<p class="hint" id="whoIn">${tvIn(v)}</p>`}</div></div>`;
  }
  const board = lobby ? '' : `<aside class="tv-board ${end ? 'end' : ''}"><h2>الترتيب</h2>${end ? finalHTML(finalRank(v)) : topPoints({ ...v, me: null }, m.stage === 'reveal' ? m.last?.gained : {})}</aside>`;
  return `<div class="tv-wrap"><header class="tv-head"><span class="brand-sm">${icon('ball')}ماتش الشلة</span>${lobby ? '' : codeBox}${tools}</header>
    <div class="tv-body ${board ? '' : 'solo'}"><section class="tv-main">${main}</section>${board}</div></div>`;
}

function bindRoom(v) {
  $('#typesBox')?.addEventListener('toggle', e => { typesOpen = e.target.open; });
  view.querySelectorAll('[data-kind]').forEach(b => b.addEventListener('click', async () => {
    if (b.dataset.kind === 'who') { try { const D = await loadWho(); (room.content ||= {}).who = D; } catch { toast('ما قدرنا نحمّل اللاعبين. تأكد من الإنترنت.'); return; } }
    room?.setKind(b.dataset.kind);
  }));
  $('#copyLink')?.addEventListener('click', () => copy(shareUrl(), 'نسخنا رابط الدعوة'));
  $('#copyCode')?.addEventListener('click', () => copy(room.code, 'نسخنا رمز الغرفة'));
  $('#discordBtn')?.addEventListener('click', async () => {
    await copy(shareUrl(), 'نسخنا الرابط. الصقه في ديسكورد');
    window.open('https://discord.com/channels/@me', '_blank', 'noopener');
  });
  $('#hideCode')?.addEventListener('click', () => { sessionStorage.setItem('mtch.hide.' + room.code, codeHidden ? '0' : '1'); renderRoom(true); });
  $('#clipsBtn')?.addEventListener('click', () => {
    if (clipsOn()) { stopClips(); return; }
    startClips(() => room && renderRoom(true));
    toast('بدأ التسجيل. كل جولة تنحفظ مقطع طولي');
  });
  $('#clipsList')?.addEventListener('click', showClips);
  $('#pickSubject')?.addEventListener('click', pickSubject);
  view.querySelectorAll('[data-game]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.game, on = new Set(gamesOf(v.settings));
    if (k === 'mixed') on.clear(); else if (!on.delete(k)) on.add(k);
    room.setSettings({ games: [...on] });
  }));
  view.querySelectorAll('[data-len]').forEach(b => b.addEventListener('click', () => room.setSettings({ length: +b.dataset.len })));
  $('#kickoffBtn')?.addEventListener('click', () => { if (!room.start()) toast('ما فيه أسئلة كافية لهالموضوع. اختر موضوع ثاني.'); });
  $('#rematchBtn')?.addEventListener('click', () => { if (!room.rematch()) { toast('خلصت الأسئلة الجديدة لهالموضوع. اختر موضوع ثاني.'); room.endMatch(); } });
  $('#toLobby')?.addEventListener('click', () => room.endMatch());
  $('#endMatch')?.addEventListener('click', () => { if (confirm('إنهاء الماتش الحين؟ النتيجة ما تنحسب في الدوري.')) room.endMatch(); });
  // a press meant for the example (or the answer) that lands just as the next question opens must not skip that question
  $('#skipBtn')?.addEventListener('click', () => { if (sinceOpen(room.view.match) > 700) room.skip(); });
  $('#pauseBtn')?.addEventListener('click', () => room.pause(!v.match?.paused));
  $('#lockBtn')?.addEventListener('click', () => { room.lock(!v.locked); toast(v.locked ? 'الغرفة مفتوحة للاعبين جدد' : 'قفلنا الغرفة: ما يدخل أحد جديد'); });
  $('#playersBtn')?.addEventListener('click', () => playersSheet());
  $('#shareResult')?.addEventListener('click', () => shareRoomResult(v));
  $('#flagBtn')?.addEventListener('click', () => { room.act({ type: 'flag' }); toast('شكراً، وصل البلاغ'); });
  $('#leave')?.addEventListener('click', () => {
    if (room.isHost && !room.onServer && !confirm('لو طلعت، الغرفة تتقفل لأصحابك. متأكد؟')) return;
    out();
  });
  $('#editMe')?.addEventListener('click', () => askProfile({ title: 'عدّل اسمك', cta: 'حفظ' }));
  view.querySelectorAll('[data-kick]').forEach(b => b.addEventListener('click', () => { if (confirm('إخراج هذا اللاعب؟ ما يقدر يرجع لهالغرفة.')) room.kick(b.dataset.kick); }));
  view.querySelectorAll('[data-answer]').forEach(b => b.addEventListener('click', () => {
    view.querySelectorAll('[data-answer]').forEach(x => { x.disabled = true; x.setAttribute('aria-pressed', x === b); });
    navigator.vibrate?.(30); play('tap');
    pending = { no: v.match.no, ri: v.match.ri, v: +b.dataset.answer };
    room.act({ type: 'answer', ri: v.match.ri, value: +b.dataset.answer, ms: hadFor() });
  }));
  $('#ticketBtn')?.addEventListener('click', e => {
    e.currentTarget.disabled = true;
    view.querySelectorAll('[data-answer]').forEach(x => { x.disabled = true; });
    navigator.vibrate?.(30); play('tap');
    pending = { no: v.match.no, ri: v.match.ri, tk: true };
    room.act({ type: 'ticket', ri: v.match.ri, ms: hadFor() });
  });
  for (const type of ['guess', 'call']) view.querySelectorAll(`[data-${type}]`).forEach(b => b.addEventListener('click', () => {
    view.querySelectorAll(`[data-${type}]`).forEach(x => { x.disabled = true; x.setAttribute('aria-pressed', x === b); });
    play('tap');
    room.act({ type, id: b.dataset[type] });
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

let lastTick = '';
// clock, time bar and clue effects, without re-rendering
function updateClock() {
  const v = room?.view;
  if (v?.kind === 'who') { whoClock(v, serverNow()); return; }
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
  tickClues(view, elapsed);
  const tk = $('#ticketNow');
  if (tk && m.round) tk.textContent = `+${ar(worth(elapsed, m.round.ms))}`;
  const left = Math.ceil((m.endsAt - now) / 1000);
  if (left <= 3 && left > 0 && m.mine == null && lastTick !== m.ri + ':' + left && !room.spectate) { lastTick = m.ri + ':' + left; play('tick'); }
}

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
    <p class="foot">نعدّ الزيارات بس، بدون كوكيز وبدون ما نعرف مين أنت. ما فيه إعلانات. حسابك يبقى على جهازك.</p>`;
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
