// The games page: the challenges, playing with friends, the stage games one section at a time, and the player's shirt.
// And the page for playing with friends (#/friends).
import { SECTIONS, GAMES, MAX_STARS, STARS_PER_GAME, gameStars, totalStars, nextStage, rankOf, played } from './solo.js';
import { GAME_INFO } from './demos.js';
import { gameCardHTML } from './covers.js';
import { loadProgress, starsWord } from './play.js';
import { MODE_INFO } from './modes.js';
import { loadBests, UNIT } from './challenge-kit.js';
import { riddleDone } from './day.js';
import { leagueOn } from './league.js';
import { shirtSVG } from './icons.js';
import { MAX_PLAYERS, MAX_STREAM } from './engine.js';
import { hostedCodes, validCode } from './room.js';
import { shillaCard, bindShillaCard, myGroups, validGroup } from './shilla.js';
import { $, esc, ar, icon, toast } from './ui.js';
import { WHO_PICS } from './homeview.js';

function meHTML(app, p) {
  const stars = totalStars(p), rank = rankOf(stars), name = app.profile?.name || '';
  // where to go on: the last game while it has stages left, else the game closest to done, else the first one
  const left = GAMES.filter(g => gameStars(p, g) < STARS_PER_GAME);
  const last = p.last && left.includes(p.last.g) ? p.last.g : left.find(g => played(p, g)) || left.find(g => !played(p, g)) || GAMES[0];
  const stage = nextStage(p, last), fresh = !p.last;
  return `<section class="hub-me" aria-labelledby="gH">
      <div class="me-shirt" aria-hidden="true">${shirtSVG()}<b class="nm" dir="auto">${esc(name || 'اسمك')}</b><b class="no ${stars > 99 ? 'long' : ''}">${ar(stars)}</b></div>
      <div class="me-text">
        <h2 id="gH">قميصك</h2>
        ${fresh ? `<p>اجمع النجوم من ألعاب المراحل.</p>`
          : `<p class="me-rank"><b>${rank.name}</b><span>${ar(stars)} من ${ar(MAX_STARS)} نجمة</span></p>
        <div class="rank-bar" aria-hidden="true"><i style="inline-size:${Math.round(rank.part * 100)}%"></i></div>
        <p class="me-next">${rank.next ? `باقي ${starsWord(rank.left)} وتصير ${rank.next.name}` : 'وصلت أعلى رتبة'}</p>`}
      </div>
      <a class="btn me-go" id="goOn" href="#/g/${last}/${stage}">${icon('play')}<span>${fresh ? 'ابدأ اللعب' : 'كمّل اللعب'}<small>${GAME_INFO[last].name} · المرحلة ${ar(stage)}</small></span></a>
    </section>`;
}
function friendsHTML() {
  return `<section class="hub-friends" aria-labelledby="fH">
      <div class="gh-faces" id="ghFaces" aria-hidden="true"></div>
      <h2 id="fH">غرفة سريعة</h2>
      <button class="btn" id="startRoom" type="button">${icon('play')}افتح غرفة<small>حتى ${ar(MAX_PLAYERS)} لاعب</small></button>
      <form class="join-row" id="joinForm">
        <label class="sr" for="joinCode">رمز الغرفة</label>
        <input id="joinCode" maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="عندك رمز؟">
        <button class="btn" type="submit">دخول</button>
      </form>
      <button class="stream-link" id="startStream" type="button">${icon('tv')}<span>غرفة بث<small>حتى ${ar(MAX_STREAM)} لاعب</small></span>${icon('next')}</button>
    </section>`;
}
const cardsHTML = (s, p, c) => `<div class="g-cards n${s.games.length}">${s.games.map(g => gameCardHTML(g, p, c)).join('')}</div>`;
const SEC = 'mtch.sec';
const openSection = p => { const saved = sessionStorage.getItem(SEC); return SECTIONS.find(s => s.id === saved) || SECTIONS.find(s => s.games.includes(p.last?.g)) || SECTIONS[0]; };
const roomChip = r => (r && !r.spectate && !r.solo ? `<a class="room-chip live" href="#/r/${r.code}"><span class="dot-live" aria-hidden="true"></span><b>ارجع للغرفة</b>${r.isGroup ? `<span dir="auto">${esc(myGroups().find(g => g.code === r.code)?.name || '')}</span>` : `<code>${r.code}</code>`}</a>` : '');

export async function hub(app) {
  const p = loadProgress(), bests = loadBests(), day = app.daily();
  let open = openSection(p), content = null;
  const tile = m => `<a class="mt m-${m}" href="#/m/${m}" data-mode="${m}">${icon(MODE_INFO[m].icon)}<b>${MODE_INFO[m].name}</b><small>${bests[m]?.best && UNIT[m] ? `أفضل نتيجة: ${ar(bests[m].best)}` : MODE_INFO[m].short}</small></a>`;
  app.view.innerHTML = `${roomChip(app.room)}
    <h1 class="sr">الألعاب</h1>
    <div class="hub">
      <section class="hub-modes" aria-label="التحديات">
        <a class="mt mt-big m-duel" href="#/m/duel" data-mode="duel"><span class="vs2" aria-hidden="true"><i></i><i></i></span><span><b>${MODE_INFO.duel.name}</b><small>${MODE_INFO.duel.short}</small></span></a>
        <a class="mt mt-big m-who" href="#/who"><span class="wall" aria-hidden="true">${WHO_PICS.map((f, i) => `<img class="${[1, 3, 4, 6].includes(i) ? 'x' : ''}" src="data/img/${f}" alt="">`).join('')}</span><span><b>مين لاعبي؟</b><small>خمّنوا اللاعب السري</small></span></a>
        <a class="mt m-riddle" href="#/riddle">${icon('search')}<b>لغز اليوم</b><small>${riddleDone() ? 'حليته اليوم' : 'مين هو اللاعب؟'}</small></a>
        <a class="mt m-daily" href="#/daily">${icon('calendar')}<b>تحدي اليوم</b><small>${day.done ? `لعبته: ${ar(day.done.right)} من ${ar(day.done.n)}` : '5 أسئلة كل يوم'}</small></a>
        ${leagueOn() ? `<a class="mt m-predict" href="#/predict">${icon('trophy')}<b>توقع النتائج</b><small>ترتيب لكل اللاعبين</small></a>` : ''}
        ${['sprint', 'board', 'pick', 'timeline', 'ladder'].map(tile).join('')}
      </section>
      <a class="friends-bar" href="#/friends">${icon('user')}<b>العب مع أصحابك</b>${icon('next')}</a>
      <section class="hub-games" id="hubGames" aria-labelledby="gsH">
        <div class="panel-h"><h2 id="gsH">ألعاب المراحل</h2></div>
        <div class="sec-tabs" role="group" aria-label="نوع الألعاب">${SECTIONS.map(s => `<button type="button" class="sec-${s.id}" data-sec="${s.id}" aria-pressed="${s === open}">${s.name}</button>`).join('')}</div>
        <div id="secCards"></div>
      </section>
      ${meHTML(app, p)}
    </div>`;
  const draw = () => { const el = $('#secCards'); if (el) el.innerHTML = `<div class="g-section sec-${open.id}">${cardsHTML(open, p, content)}</div>`; };
  app.view.querySelectorAll('[data-sec]').forEach(b => b.addEventListener('click', () => {
    open = SECTIONS.find(s => s.id === b.dataset.sec); sessionStorage.setItem(SEC, open.id);
    app.view.querySelectorAll('[data-sec]').forEach(x => x.setAttribute('aria-pressed', x === b)); draw();
  }));
  draw();
  try { content = await app.loadContent(); draw(); } catch { }
}

// playing with friends: open a room or enter a code
export async function friends(app) {
  const codes = hostedCodes().slice(0, 3);
  app.view.innerHTML = `${roomChip(app.room)}
    <div class="friends-page">
      <a class="crumb" href="#/games">${icon('back')}كل الألعاب</a>
      ${shillaCard()}
      ${friendsHTML()}
      <a class="friends-bar who-bar" href="#/who">${icon('guess')}<b>مين لاعبي؟</b>${icon('next')}</a>
      <div class="fr-more"><div class="panel-h"><h2>غرف جاهزة</h2></div>
        <div id="gMatchDay"></div>
        <a class="daily-card" href="#/play/asia" id="asiaCard">${icon('trophy')}<span><b>كأس آسيا 2027</b></span><span class="go">${icon('play')}</span></a>
        ${codes.length ? `<div class="panel-h"><h2>غرفك</h2></div>
        <div class="recent-rooms">${codes.map(c => `<a class="room-chip" href="#/r/${c}">${icon('games')}<code>${c}</code></a>`).join('')}</div>` : ''}</div>
    </div>`;
  bindShillaCard(app);
  $('#startRoom').addEventListener('click', () => app.startRoom());
  $('#startStream').addEventListener('click', () => app.startRoom({ streamer: true }));
  $('#joinForm').addEventListener('submit', e => {
    e.preventDefault();
    const code = $('#joinCode').value.trim().toUpperCase();
    if (validGroup(code)) { location.hash = '#/s/' + code; return; }
    if (!validCode(code)) { toast('الرمز 5 حروف وأرقام، مثل K7PQ2'); $('#joinCode').focus(); return; }
    location.hash = '#/r/' + code;
  });
  app.matchRooms().then(cards => { const el = $('#gMatchDay'); if (el) el.innerHTML = cards.join(''); }).catch(() => { });
  try {
    const c = await app.loadContent();
    if ($('#ghFaces')) $('#ghFaces').innerHTML = ['Cristiano Ronaldo', 'Mohamed Salah', 'Lionel Messi', 'Riyad Mahrez', 'Kylian Mbappé'].map(n => c.players.find(x => x.nameEn === n)).filter(Boolean).map(x => `<img src="data/img/${esc(x.img)}" alt="" loading="lazy">`).join('');
  } catch { }
}
