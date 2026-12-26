// The solo games on screen: a game's stage map (a tactics board), the penalty shoot-out, the result and challenge links.
// The rules live in js/solo.js; the questions are drawn by js/rounds-ui.js, the same as in the rooms.
import {
  GAMES, STAGES, KICKS, PASS, STARS_PER_GAME, LINES, lineOf, sectionOf, validStage, makeStage, freshStage, kickPoints, removeTwo,
  readProgress, stageStars, stageBest, gameStars, totalStars, isOpen, nextStage, played, record, markSeen, rankOf, stageSum, packChallenge, openChallenge,
} from './solo.js';
import { questionHTML, creditHTML, tickClues, roundImages, preload, small } from './rounds-ui.js';
import { demoHTML, GAME_INFO } from './demos.js';
import { coverHTML, gameCardHTML } from './covers.js';
import { cleanNick } from './nick.js';
import { shirtSVG } from './icons.js';
import { $, esc, ar, icon, toast, sheet, copy, loading } from './ui.js';
import { resultImage, shareResult } from './share.js';
import { play } from './sfx.js';
import { confetti } from './fx.js';

// ---------- progress on this device ----------
const KEY = 'mtch.solo';
export function loadProgress() { try { return readProgress(JSON.parse(localStorage.getItem(KEY))); } catch { return readProgress(null); } }
function saveProgress(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { } }

// ---------- words ----------
export const starsWord = n => (n === 0 ? 'صفر نجوم' : n === 1 ? 'نجمة وحدة' : n === 2 ? 'نجمتين' : n >= 3 && n <= 10 ? `${ar(n)} نجوم` : `${ar(n)} نجمة`);
export const goalsWord = n => (n === 0 ? 'بدون أهداف' : n === 1 ? 'هدف واحد' : n === 2 ? 'هدفين' : `${ar(n)} أهداف`);
export const starsRow = (n, cls = 'stars3') => `<span class="${cls}" aria-hidden="true">${[1, 2, 3].map(i => icon('star', 'ic ' + (i <= n ? 'on' : ''))).join('')}</span>`;
// the five kicks as on TV: a goal, a miss, the kick being taken, and the ones to come
export function kicksHTML(marks, { now = -1, n = KICKS, cls = '' } = {}) {
  const goals = marks.filter(Boolean).length;
  return `<ol class="kicks ${cls}" aria-label="${goalsWord(goals)} من ${ar(n)} ركلات">${Array.from({ length: n }, (_, i) => `<li class="${i < marks.length ? (marks[i] ? 'goal' : 'miss') : i === now ? 'now' : ''}">${i < marks.length ? icon(marks[i] ? 'check' : 'x') : ''}</li>`).join('')}</ol>`;
}
const errorBox = text => `<div class="empty">${icon('wifi', 'ic big')}<p>${text}</p><a class="btn btn-ghost sm" href="#/games">${icon('games')}كل الألعاب</a></div>`;
const backLink = (href, text) => `<a class="crumb" href="${href}">${icon('back')}${text}</a>`;

// ================= a game's page: 9 stages on a tactics board =================
// where each stage stands (percent from the right and from the top): three lines, attacking upwards
const SPOT = [null, [82, 88], [50, 91], [18, 88], [18, 54], [50, 57.5], [82, 54], [82, 20.5], [50, 15.5], [18, 20.5]].map(p => p && [100 - p[0], p[1]]);
const B = { w: 300, h: 420 };
function boardSVG(upTo) {
  const pt = s => `${B.w - (SPOT[s][0] / 100) * B.w} ${(SPOT[s][1] / 100) * B.h}`;
  const path = (a, b) => { let d = ''; for (let s = a; s <= b; s++) d += (s === a ? 'M' : 'L') + pt(s); return d; };
  return `<svg class="pitch" viewBox="0 0 ${B.w} ${B.h}" preserveAspectRatio="none" aria-hidden="true">
    <g class="lines"><rect x="8" y="8" width="284" height="404" rx="3"/><path d="M8 210H292"/><circle cx="150" cy="210" r="42"/><path d="M75 8v56h150V8M112 8v22h76V8M122 64a34 34 0 0 0 56 0"/><path d="M75 412v-56h150v56M112 412v-22h76v22M122 356a34 34 0 0 1 56 0"/></g>
    <path class="way" d="${path(1, STAGES)}"/>${upTo > 1 ? `<path class="way done" d="${path(1, upTo)}"/>` : ''}</svg>`;
}
export async function gameScreen(app, game) {
  if (!GAMES.includes(game)) { location.replace('#/games'); return; }
  const p = loadProgress(), info = GAME_INFO[game], sec = sectionOf(game), next = nextStage(p, game), stars = gameStars(p, game);
  const spot = s => {
    const st = stageStars(p, game, s), open = isOpen(p, game, s), best = stageBest(p, game, s);
    const state = st ? 'done' : open ? 'open' : 'locked';
    const label = `المرحلة ${ar(s)}، ${lineOf(s).name}${st ? '، ' + starsWord(st) + ' من 3' : open ? '، جاهزة للعب' : '، مقفلة'}`;
    const inside = `${shirtSVG()}<b class="no">${open ? ar(s) : icon('lock')}</b>${starsRow(st, 'spot-stars')}`;
    return `<li style="--x:${SPOT[s][0]}%;--y:${SPOT[s][1]}%">${open
      ? `<a class="spot ${state} ${s === next && st === 0 ? 'now' : ''}" href="#/g/${game}/${s}" data-stage="${s}" aria-label="${label}${best ? '، أفضل نتيجة ' + ar(best) : ''}">${inside}</a>`
      : `<button class="spot locked" type="button" data-locked="${s}" aria-label="${label}">${inside}</button>`}</li>`;
  };
  app.view.innerHTML = `<div class="game-page sec-${sec.id}">
      ${backLink('#/games', 'كل الألعاب')}
      <div class="game-cols">
        <section class="game-info" aria-labelledby="gT">
          <div class="cover" id="gCover">${coverHTML(game, null)}</div>
          <div class="gi-text"><h1 id="gT">${info.name}</h1><p>${info.how}</p></div>
          <p class="gi-stars">${icon('star')}<b>${ar(stars)}</b> من ${ar(STARS_PER_GAME)}</p>
          <div class="gi-act">
            <a class="btn btn-sec" id="playNext" href="#/g/${game}/${next}">${icon('play')}${stars ? `العب المرحلة ${ar(next)}` : 'ابدأ اللعب'}</a>
            <div class="row"><button class="btn btn-ghost" type="button" data-demo="${game}">${icon('show')}شوف مثال</button>
            <button class="btn btn-ghost" type="button" id="withFriends">${icon('user')}مع أصحابك</button></div>
          </div>
          <ul class="line-rules">${[...LINES].reverse().map((l, i) => `<li><b>${l.name}</b><span>${['المراحل 7 إلى 9', 'المراحل 4 إلى 6', 'المراحل 1 إلى 3'][i]}: ${l.text}</span></li>`).join('')}<li><b>الفوز</b><span>${ar(PASS)} أهداف من ${ar(KICKS)} تفتح المرحلة الجاية</span></li></ul>
        </section>
        <section class="tactics" aria-label="مراحل اللعبة">${boardSVG(next)}
          ${[...LINES].reverse().map((l, i) => `<span class="t-line l${i}"><b>${l.name}</b></span>`).join('')}
          <ol>${Array.from({ length: STAGES }, (_, i) => spot(i + 1)).join('')}</ol>
        </section>
      </div>
      <div class="panel-h"><h2>ألعاب ثانية من «${sec.name}»</h2></div>
      <div class="g-cards more" id="moreGames">${sec.games.filter(g => g !== game).map(g => gameCardHTML(g, p, null)).join('')}</div>
    </div>`;
  app.view.querySelectorAll('[data-locked]').forEach(b => b.addEventListener('click', () => { play('tap'); toast(`سجّل ${ar(PASS)} أهداف في المرحلة ${ar(+b.dataset.locked - 1)} وتنفتح`); }));
  app.view.querySelectorAll('[data-demo]').forEach(b => b.addEventListener('click', () => app.showDemo(b.dataset.demo)));
  $('#withFriends').addEventListener('click', () => app.startRoom({ games: game === 'mix' ? [] : [game] }));
  try {
    const c = await app.loadContent();
    if ($('#gCover')) $('#gCover').innerHTML = coverHTML(game, c);
    const more = $('#moreGames');
    if (more) more.innerHTML = sec.games.filter(g => g !== game).map(g => gameCardHTML(g, p, c)).join('');
  } catch { }
}

// ================= the shoot-out =================
let S = null; // the stage on screen
export function leavePlay() { if (S) { clearInterval(S.timer); document.removeEventListener('keydown', S.onKey); S = null; } document.body.classList.remove('solo'); }

export async function stageScreen(app, game, stageArg, ch = null) {
  const stage = +stageArg;
  if (!GAMES.includes(game) || !validStage(stage)) { location.replace('#/games'); return; }
  const p = loadProgress();
  if (!ch && !isOpen(p, game, stage)) { toast(`المرحلة ${ar(stage)} مقفلة: افتح اللي قبلها أول`); location.replace('#/g/' + game); return; }
  leavePlay();
  const here = location.hash;
  document.body.classList.add('in-match', 'solo');
  app.view.innerHTML = loading('نجهّز الركلات…');
  let content;
  try { content = await app.loadContent(); } catch { app.view.innerHTML = errorBox('ما قدرنا نحمّل الأسئلة. تأكد من الإنترنت وحدّث الصفحة.'); return; }
  const made = ch ? { seed: ch.seed, rounds: makeStage(content, game, stage, ch.seed) } : freshStage(content, game, stage, new Set(p.seen));
  if (!made?.rounds) { app.view.innerHTML = errorBox('ما قدرنا نجهّز هالمرحلة. جرّب لعبة ثانية.'); return; }
  if (location.hash !== here) return; // left meanwhile
  const line = lineOf(stage);
  S = { app, game, stage, line, seed: made.seed, rounds: made.rounds, i: 0, marks: [], points: 0, picks: [], phase: 'load', mine: null, removed: [], helped: false, at: 0, ch, timer: 0 };
  S.onKey = e => {
    if (!S || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('.sheet-backdrop')) return;
    const n = +e.key;
    if (S.phase === 'q' && n >= 1 && n <= 6) app.view.querySelector(`[data-answer="${n - 1}"]`)?.click();
  };
  document.addEventListener('keydown', S.onKey);
  const first = preload(roundImages(S.rounds[0]));
  // the first time a game is opened, its 5-second example comes before the first kick
  if (!played(p, game) && !ch) {
    app.view.innerHTML = `<div class="first-look sec-${sectionOf(game).id}"><div class="demo">${demoHTML(game, content, { lead: `${ar(PASS)} أجوبة صح من ${ar(KICKS)} تفتح المرحلة الجاية` })}</div>
      <button class="btn btn-sec" id="kickOff" type="button">${icon('whistle')}ابدأ</button><a class="link-btn" href="#/g/${game}">${icon('back')}رجوع</a></div>`;
    const mine = S;
    $('#kickOff').addEventListener('click', async e => { e.currentTarget.disabled = true; await first; if (S === mine) takeKick(true); });
    $('#kickOff').focus({ preventScroll: true });
    S.rounds.slice(1).forEach(r => preload(roundImages(r)));
    return;
  }
  const mine = S;
  await first;
  if (S !== mine) return;
  S.rounds.slice(1).forEach(r => preload(roundImages(r)));
  takeKick(true);
}

const now = () => Date.now();
function takeKick(first = false) {
  S.phase = 'q'; S.mine = null; S.removed = []; S.at = now(); S.ticked = 0; S.late = false;
  if (first) play('start');
  draw();
  clearInterval(S.timer);
  S.timer = setInterval(beat, 100);
  beat();
}
function beat() {
  if (!S || S.phase !== 'q') return;
  const rd = S.rounds[S.i], t = now() - S.at, left = rd.ms - t;
  const bar = $('#timebar');
  if (bar) bar.style.transform = `scaleX(${Math.max(0, Math.min(1, left / rd.ms))})`;
  tickClues(S.app.view, t);
  if (!S.line.clock) return;
  const sec = Math.ceil(left / 1000);
  if (sec <= 3 && sec > 0 && S.ticked !== sec) { S.ticked = sec; play('tick'); $('.timebar')?.classList.add('low'); }
  if (left <= 0) shoot(null);
}
function shoot(v) {
  if (!S || S.phase !== 'q') return;
  const rd = S.rounds[S.i], ms = now() - S.at, right = v === rd.ans;
  S.phase = 'reveal'; S.mine = v; S.late = v == null;
  const pts = kickPoints(rd, right, ms);
  S.gain = pts; S.points += pts; S.marks.push(right); S.picks.push(v);
  clearInterval(S.timer);
  const p = loadProgress(); markSeen(p, rd.key); saveProgress(p);
  navigator.vibrate?.(right ? 30 : [20, 40, 20]);
  play('kick'); play(right ? 'goal' : 'miss');
  draw();
  $('#nextKick')?.focus({ preventScroll: true });
}
// the goal: the ball in the corner, or the keeper's save
const goalSVG = ok => `<svg class="goal-pic ${ok ? 'in' : 'saved'}" viewBox="0 0 120 64" aria-hidden="true">
  <g class="net">${Array.from({ length: 9 }, (_, i) => `<path d="M${20 + i * 10} 10V54"/>`).join('')}${Array.from({ length: 5 }, (_, i) => `<path d="M12 ${17 + i * 8}H108"/>`).join('')}</g>
  <path class="posts" d="M12 56V8H108V56"/><g class="keeper"><path d="M60 33v13M60 36l-10-9M60 36l10-9M60 46l-6 10M60 46l6 10"/><circle cx="60" cy="27" r="4.5"/></g><circle class="b" cx="60" cy="58" r="5"/></svg>`;
function verdict() {
  const n = S.marks.length, right = S.marks[n - 1];
  const three = right && n >= 3 && S.marks[n - 2] && S.marks[n - 3] && !(n > 3 && S.marks[n - 4]);
  return right ? { ok: true, t: three ? 'هاتريك!' : 'هدف!', s: `<span dir="ltr">+${ar(S.gain)}</span> نقطة` }
    : { ok: false, t: S.late ? 'خلص الوقت' : 'تصدّى لها الحارس', s: `الجواب: <b dir="auto">${esc(S.rounds[S.i].rv.name)}</b>` };
}
function draw() {
  const { app, game, stage, line, i, phase } = S, rd = S.rounds[i], info = GAME_INFO[game], done = phase === 'reveal';
  const m = { stage: phase, mine: S.mine, removed: S.removed, last: null };
  const v = done ? verdict() : null, last = i === KICKS - 1;
  const below = done ? creditHTML(rd) : `<div class="q-tools">${line.help ? `<button class="btn btn-ghost sm" id="help" type="button" ${S.helped ? 'disabled' : ''}>${icon('scissors')}${S.helped ? 'استخدمت الحذف' : 'احذف خيارين'}</button>` : ''}
      <p class="hint">${line.clock ? icon('clock') + 'أسرع = نقاط أكثر' : 'ما فيه وقت يخلص، بس الأسرع ياخذ نقاط أكثر'}</p></div>`;
  app.view.innerHTML = `<div class="solo sec-${sectionOf(game).id} ${done ? 'answered' : ''}">
      <header class="play-head">
        <a class="icon-btn" id="quit" href="${S.ch ? '#/games' : '#/g/' + game}" aria-label="خروج من المرحلة">${icon('x')}</a>
        <div class="what"><b>${icon(info.icon)}${info.name}</b><small>المرحلة ${ar(stage)} · ${line.name}</small></div>
        <div class="mine"><b>${ar(S.points)}</b><small>نقطة</small></div>
        ${kicksHTML(S.marks, { now: i })}
        ${S.ch ? `<p class="target">${esc(S.ch.name || 'صاحبك')}: <b>${ar(S.ch.points)}</b> نقطة · ${goalsWord(S.ch.goals)}</p>` : ''}
      </header>
      <div class="timebar ${line.clock ? '' : 'soft'}" aria-hidden="true"><i id="timebar" ${done ? 'style="transform:scaleX(0)"' : ''}></i></div>
      ${questionHTML(rd, m, { interactive: !done, elapsed: now() - S.at, below })}
      ${done ? `<div class="kick-bar ${v.ok ? 'ok' : 'no'}" role="status">${goalSVG(v.ok)}<p><b>${v.t}</b><small>${v.s}</small></p>
        <button class="btn" id="nextKick" type="button">${last ? 'شوف النتيجة' : 'الركلة الجاية'}${icon('next')}</button></div>` : ''}
    </div>`;
  app.view.querySelectorAll('[data-answer]').forEach(b => b.addEventListener('click', () => shoot(+b.dataset.answer)));
  $('#help')?.addEventListener('click', () => { S.helped = true; S.removed = removeTwo(rd); play('help'); draw(); beat(); });
  $('#nextKick')?.addEventListener('click', async e => {
    if (last) return finish();
    e.currentTarget.disabled = true;
    const mine = S, k = i + 1;
    await preload(roundImages(S.rounds[k]), 2500);
    if (S !== mine) return;
    S.i = k; takeKick(); window.scrollTo(0, 0);
  });
}

// ================= the result =================
const recapHTML = s => `<ol class="recap">${s.rounds.map((rd, i) => {
  const pic = rd.rv.img || rd.rv.logo && small(rd.rv.logo, 96);
  return `<li class="${s.marks[i] ? 'ok' : 'no'}">${icon(s.marks[i] ? 'check' : 'x')}${pic ? `<img class="${rd.rv.img ? '' : 'logo'}" src="${esc(pic)}" alt="" referrerpolicy="no-referrer">` : ''}<span><b dir="auto">${esc(rd.rv.name)}</b>${s.marks[i] ? '' : `<small>${s.picks[i] == null ? 'خلص الوقت' : 'جوابك: <span dir="auto">' + esc(rd.opts[s.picks[i]]) + '</span>'}</small>`}</span></li>`;
}).join('')}</ol>`;

function finish() {
  const s = S, { app, game, stage, ch } = s;
  clearInterval(s.timer);
  const p = loadProgress();
  const counts = !ch || isOpen(p, game, stage);
  const res = counts ? record(p, { game, stage, marks: s.marks, points: s.points })
    : { goals: s.marks.filter(Boolean).length, stars: 0, passed: false, newBest: false, opened: false, rankUp: null };
  if (counts) saveProgress(p);
  leavePlay();
  document.body.classList.remove('in-match');
  play('end');
  const info = GAME_INFO[game], sec = sectionOf(game), rank = rankOf(totalStars(p));
  const title = ch ? (s.points > ch.points ? 'فزت بالتحدي!' : s.points === ch.points ? 'تعادل!' : 'خسرت التحدي')
    : res.goals === KICKS ? 'خماسية كاملة!' : res.goals === KICKS - 1 ? 'أداء كبير!' : res.passed ? 'فزت بالمرحلة!' : 'قريب! ما فتحت المرحلة';
  const won = ch ? s.points >= ch.points : res.passed;
  const line = ch ? '' : res.passed ? (res.opened ? `فتحت المرحلة ${ar(stage + 1)}` : stage === STAGES ? 'آخر مرحلة في اللعبة' : '') : `تحتاج ${ar(PASS)} أهداف من ${ar(KICKS)}. جرّب مرة ثانية بأسئلة جديدة.`;
  const me = app.profile?.name || 'أنت';
  app.view.innerHTML = `<section class="solo-done sec-${sec.id}">
      <div class="done-card ${won ? 'won' : ''}">
        <p class="done-kick">${icon(info.icon)}${info.name} · المرحلة ${ar(stage)}</p>
        ${ch ? '' : starsRow(res.stars, 'stars3 big')}
        <h1>${title}</h1>
        ${ch ? `<div class="versus">${[[me, s.marks, s.points], [ch.name || 'صاحبك', ch.marks, ch.points]].map(([n, mk, pt], i) => `<div class="${i ? '' : 'me'}"><b class="nm" dir="auto">${esc(n)}</b><b class="pt">${ar(pt)}</b><small>نقطة</small>${kicksHTML(mk)}</div>`).join('<span class="vs">ضد</span>')}</div>
          ${ch.sum && ch.sum !== stageSum(s.rounds) ? '<p class="hint">أسئلة الموقع تحدّثت من وقت التحدي، فممكن تختلف شوي عن أسئلة صاحبك.</p>' : ''}`
        : `${kicksHTML(s.marks, { cls: 'big' })}
          <p class="done-pts"><b>${ar(s.points)}</b> نقطة${res.newBest ? '<em>أفضل نتيجة لك</em>' : stageBest(p, game, stage) > s.points ? `<small>أفضل نتيجة لك ${ar(stageBest(p, game, stage))}</small>` : ''}</p>`}
        ${line ? `<p class="done-line">${line}</p>` : ''}
        ${res.rankUp ? `<p class="rank-up">${icon('host')}ترقّيت! رتبتك الحين: <b>${res.rankUp.name}</b></p>` : ''}
        <div class="stack">
          ${!ch && res.passed && stage < STAGES ? `<a class="btn btn-sec" id="nextStage" href="#/g/${game}/${stage + 1}">${icon('play')}المرحلة ${ar(stage + 1)}</a>` : ''}
          ${!ch && !(res.passed && stage < STAGES) ? `<button class="btn btn-sec" id="replay" type="button">${icon('again')}${res.passed ? 'العبها مرة ثانية' : 'حاول مرة ثانية'}</button>` : ''}
          <button class="btn ${ch ? 'btn-sec' : 'btn-ghost'}" id="challenge" type="button">${icon('share')}${ch ? 'ردّ التحدي بنتيجتك' : 'تحدَّ صاحبك بنفس الأسئلة'}</button>
          <div class="row">
            ${ch ? `<a class="btn btn-ghost" href="#/g/${game}">${icon(info.icon)}العب اللعبة</a>` : res.passed && stage < STAGES ? `<button class="btn btn-ghost" id="replay" type="button">${icon('again')}مرة ثانية</button>` : ''}
            <a class="btn btn-ghost" href="${ch ? '#/games' : '#/g/' + game}">${icon(ch ? 'games' : 'pitch')}${ch ? 'كل الألعاب' : 'كل المراحل'}</a>
          </div>
        </div>
        ${ch ? '' : `<p class="done-rank">${icon('star')}<span>عندك ${starsWord(totalStars(p))} · ${rank.name}${rank.next ? ` · باقي ${starsWord(rank.left)} وتصير ${rank.next.name}` : ''}</span></p>`}
      </div>
      <div class="done-side"><div class="panel-h"><h2>أجوبة المرحلة</h2></div>${recapHTML(s)}</div>
    </section>`;
  window.scrollTo(0, 0);
  app.view.querySelectorAll('.stars3.big .on').forEach((el, i) => { el.style.setProperty('--i', i); setTimeout(() => play('star', i), 500 + i * 260); });
  if (won && (ch || res.goals >= 4 || res.rankUp)) confetti();
  if (res.rankUp) setTimeout(() => play('up'), 1400);
  $('#replay')?.addEventListener('click', () => stageScreen(app, game, stage));
  $('#challenge').addEventListener('click', () => challengeSheet(app, s));
}

// ================= challenges =================
async function challengeSheet(app, s) {
  if (!app.profile) await app.askProfile({ title: 'اسمك على التحدي', cta: 'كمّل' });
  const info = GAME_INFO[s.game], goals = s.marks.filter(Boolean).length;
  const url = `${location.origin}/#/c/${packChallenge({ game: s.game, stage: s.stage, seed: s.seed, name: app.profile.name, points: s.points, marks: s.marks, sum: stageSum(s.rounds) })}`;
  const line = `جبت ${s.points} نقطة في «${info.name}» المرحلة ${s.stage} (${goals} من ${KICKS}). نفس الأسئلة عندك، تقدر تغلبني؟`;
  sheet(`<h2>تحدَّ صاحبك</h2>
    <p class="lede">الرابط يفتح له نفس الأسئلة بالضبط، ويشوف نتيجتك قدامه.</p>
    <div class="ch-card">${kicksHTML(s.marks)}<b>${ar(s.points)} نقطة</b><small>${info.name} · المرحلة ${ar(s.stage)}</small></div>
    <div class="stack">
      <button class="btn btn-primary" id="chCopy" type="button">${icon('link')}انسخ رابط التحدي</button>
      <div class="row"><button class="btn btn-discord" id="chDiscord" type="button">${icon('chat')}ديسكورد</button>
      <button class="btn btn-ghost" id="chPic" type="button">${icon('picture')}صورة النتيجة</button></div>
    </div>`, {
    onOpen(el) {
      el.querySelector('#chCopy').dataset.url = url;
      el.querySelector('#chCopy').addEventListener('click', () => copy(line + '\n' + url, 'نسخنا رابط التحدي'));
      el.querySelector('#chDiscord').addEventListener('click', async () => { await copy(line + '\n' + url, 'نسخنا الرابط. الصقه في ديسكورد'); window.open('https://discord.com/channels/@me', '_blank', 'noopener'); });
      el.querySelector('#chPic').addEventListener('click', async e => {
        const b = e.currentTarget; b.disabled = true;
        try {
          const blob = await resultImage({ kicker: `المرحلة ${ar(s.stage)}`, title: info.name, big: ar(s.points), unit: 'نقطة', line: `${goalsWord(goals)} من ${ar(KICKS)}`, marks: s.marks, name: app.profile.name, footer: 'تقدر تغلبني؟ ' + location.host });
          await shareResult(blob, line, url);
        } finally { b.disabled = false; }
      });
    },
  });
}
export function challengeScreen(app, token) {
  const ch = openChallenge(token);
  if (!ch) { app.view.innerHTML = errorBox('رابط التحدي غير صحيح أو ناقص. اطلب من صاحبك ينسخه مرة ثانية.'); return; }
  const nick = cleanNick(ch.name);
  ch.name = nick.ok ? nick.name : 'صاحبك'; // names in links go through the same filter as in the rooms
  const info = GAME_INFO[ch.game], line = lineOf(ch.stage);
  app.view.innerHTML = `<section class="ch-intro sec-${sectionOf(ch.game).id}">
      <p class="done-kick">${icon(info.icon)}${info.name} · المرحلة ${ar(ch.stage)}</p>
      <h1>تحدٍّ من <span dir="auto">${esc(ch.name)}</span></h1>
      <div class="ch-card"><b>${ar(ch.points)} نقطة</b>${kicksHTML(ch.marks, { cls: 'big' })}<small>${goalsWord(ch.goals)} من ${ar(KICKS)}</small></div>
      <p class="ch-how">${info.how}<br><b>نفس الأسئلة بالضبط: تقدر تجيب أكثر؟</b><br><small>${line.text}</small></p>
      <button class="btn btn-sec" id="acceptCh" type="button">${icon('whistle')}اقبل التحدي</button>
      <a class="link-btn" href="#/games">${icon('games')}كل الألعاب</a>
    </section>`;
  $('#acceptCh').addEventListener('click', () => stageScreen(app, ch.game, ch.stage, ch));
  app.loadContent().then(c => { const r = makeStage(c, ch.game, ch.stage, ch.seed); if (r) preload(roundImages(r[0])); }).catch(() => { });
}
