// The riddle of the day (#/riddle, /riddle/<day>/) and the ten questions about one or two clubs (/quiz/…, /vs/…).
// Their first screen is already in the page (js/dayview.js); this makes it work.
import { riddleFor, newRiddle, openClue, pickName, resultLine, isDay } from './riddle-rules.js';
import { riddleBody, riddleShell, longDay } from './dayview.js';
import { clubQuiz, newSeed, packMode, openMode, QUIZ } from './modes.js';
import { every, leaveMode, noData, onKeys, addSeen } from './challenge-kit.js';
import { question, questionHTML, creditHTML, tickClues, roundImages, preload } from './rounds-ui.js';
import { loadLinks } from './scores.js';
import { dailyKey, nextDailyAt } from './engine.js';
import { resultImage, shareResult } from './share.js';
import { cleanNick } from './nick.js';
import { $, esc, ar, icon, copy, loading, pageShell, homeRoute, currentRoute } from './ui.js';
import { play } from './sfx.js';
import { confetti } from './fx.js';

const KEY = 'mtch.riddle';
const saved = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const save = (day, s) => { const all = { ...saved(), [day]: s }; try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.keys(all).sort().slice(-60).map(k => [k, all[k]])))); } catch { } };
export const riddleDone = () => !!saved()[dailyKey()]?.done;
const fromPage = (el, name) => { try { return JSON.parse(el?.dataset[name]); } catch { return null; } };

export async function riddleScreen(app, arg) {
  const today = dailyKey(), day = arg || today, here = arg ? 'riddle/' + arg : 'riddle';
  if (!isDay(day) || day > today) { location.replace('#/riddle'); return; }
  if (homeRoute() === here) app.view.innerHTML = pageShell;
  let rd = fromPage(app.view.querySelector('[data-riddle]'), 'riddle');
  if (rd?.day !== day) {   // another day than the page was built for, or opened from inside the site
    app.view.innerHTML = loading();
    rd = (await loadLinks()).riddles?.[day];
    if (!rd && arg) { location.href = `/riddle/${day}/`; return; }
    if (!rd) try { rd = riddleFor(await app.loadContent(), day); } catch { }
    if (currentRoute() !== here) return;
    if (!rd) return noData(app);
    app.view.innerHTML = riddleShell(rd, { today: day === today });
  }
  const s = saved()[day] || newRiddle(), body = $('#rdBody');
  const draw = fresh => {
    body.innerHTML = (s.done ? doneHTML(rd, s, day === today) : '') + riddleBody(rd, s);
    $('#rdMore')?.addEventListener('click', () => { openClue(s); save(day, s); play('tap'); draw(); });
    body.querySelectorAll('[data-pick]').forEach(b => b.addEventListener('click', () => {
      pickName(s, rd, +b.dataset.pick); save(day, s);
      play(s.won ? 'goal' : 'miss'); if (!s.won) navigator.vibrate?.(60);
      draw(true);
      if (s.done) { window.scrollTo(0, 0); if (s.won) confetti(); }
    }));
    $('#rdShare')?.addEventListener('click', async e => {
      const b = e.currentTarget; b.disabled = true;
      const url = `${location.origin}/riddle/${day === today ? '' : day + '/'}`, line = `لغز ${longDay(day, false)}: ${resultLine(s)}. تقدر عليه؟`;
      try { await shareResult(await resultImage({ kicker: longDay(day, false), title: 'مين هو اللاعب؟', big: s.won ? ar(s.open) : 'X', unit: s.won ? (s.open === 1 ? 'تلميح' : 'تلميحات') : '', line: resultLine(s), marks: [], name: app.profile?.name || '', footer: location.host + '/riddle' }), line, url); } finally { b.disabled = false; }
    });
    const left = $('#rdLeft');
    if (left) { const t = () => { const m = Math.max(0, Math.ceil((nextDailyAt() - Date.now()) / 60000)); left.textContent = `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; }; t(); if (!fresh || s.done) app.every(20000, () => left.isConnected && t()); }
  };
  draw();
}
const doneHTML = (rd, s, today) => `<div class="rd-done ${s.won ? 'won' : ''}">
    <img src="data/img/${esc(rd.img)}" alt="" width="132" height="132">
    <div><b class="rd-name" dir="ltr">${esc(rd.name)}</b><p role="status">${resultLine(s)}</p></div>
    <button class="btn btn-primary" id="rdShare" type="button">${icon('share')}شارك اللغز</button>
    <a class="btn btn-ghost" href="${today ? '#/m/duel' : '/riddle/'}">${icon('play')}${today ? 'العب الأسرع يجاوب' : 'لغز اليوم'}</a>
    ${today ? `<p class="hint">${icon('clock')}لغز جديد بعد <b dir="ltr" id="rdLeft"></b></p>` : ''}
    ${rd.credit ? `<small class="credit">الصورة: <a href="${esc(rd.credit.src)}" target="_blank" rel="noopener" dir="ltr">${esc(rd.credit.by)}</a>، ${esc(rd.credit.lic)}</small>` : ''}
  </div>`;

// ================= ten questions about a club, or two =================
export function quizScreen(app) {
  if (homeRoute() !== currentRoute()) { location.replace('#/games'); return; } // these live only at their own address
  app.view.innerHTML = pageShell;
  const q = fromPage(app.view.querySelector('[data-quiz]'), 'quiz');
  if (!q) { location.replace('#/games'); return; }
  let ch = openMode(new URLSearchParams(location.search).get('c'));
  if (ch?.mode !== 'quiz') ch = null;
  if (ch) {
    const nick = cleanNick(ch.name); ch.name = nick.ok ? nick.name : 'صاحبك';
    const t = $('#qzTarget'); t.hidden = false; t.innerHTML = `<b dir="auto">${esc(ch.name)}</b> جاب ${ar(ch.score)} من ${ar(QUIZ.n)}. نفس الأسئلة عندك: تقدر تغلبه؟`;
  }
  const load = app.loadContent(); load.catch(() => { });
  const go = async again => {
    const b = $('#quizGo'); if (b) b.disabled = true;
    let content; try { content = await load; } catch { return noData(app); }
    leaveMode(); play('start');
    const mine = ch && !again;
    // a friend's link gives the same questions, so what this phone saw does not count there
    const seed = mine ? ch.seed : newSeed(), rounds = clubQuiz(content, q.ids, seed);
    runQuiz(app, q, rounds, { seed, ch: mine ? ch : null, again: () => go(true) });
  };
  $('#quizGo').addEventListener('click', () => go(false));
}
function runQuiz(app, q, rounds, { seed, ch, again }) {
  document.body.classList.add('in-match', 'solo', 'mode-on');
  const marks = [], log = [];
  let i = 0, at = 0, phase = 'load', mine = null, ticked = 0;
  const cur = () => rounds[i];
  const draw = () => {
    const rd = cur(), done = phase === 'reveal', ok = mine === rd.ans;
    app.view.innerHTML = `<div class="mode m-quiz"><header class="mode-head m-quiz"><button class="icon-btn" id="quit" type="button" aria-label="خروج">${icon('x')}</button><b class="mh-name">${esc(q.title)}</b><span class="mh-side"><b>${ar(i + 1)}/${ar(rounds.length)}</b></span></header>
      <ol class="qz-marks" aria-label="${ar(marks.filter(Boolean).length)} صح">${rounds.map((_, n) => `<li class="${n < marks.length ? (marks[n] ? 'ok' : 'no') : n === i ? 'now' : ''}"></li>`).join('')}</ol>
      <div class="timebar"><i id="timebar" ${done ? 'style="transform:scaleX(0)"' : ''}></i></div>
      ${questionHTML(rd, { stage: done ? 'reveal' : 'q', mine, removed: [], last: null }, { interactive: !done, elapsed: Date.now() - at, below: done ? `<p class="m-say ${ok ? 'ok' : 'no'}" role="status">${ok ? 'صح!' : `الجواب: <b dir="auto">${esc(rd.rv.name)}</b>`}</p>${creditHTML(rd)}<button class="btn btn-mode" id="goNext" type="button">${i + 1 < rounds.length ? 'السؤال الجاي' : 'شوف النتيجة'}${icon('next')}</button>` : '' })}</div>`;
    $('#quit').addEventListener('click', () => { leaveMode(); document.body.classList.remove('in-match', 'solo'); quizScreen(app); });
    app.view.querySelectorAll('[data-answer]').forEach(b => b.addEventListener('click', () => answer(+b.dataset.answer)));
    $('#goNext')?.addEventListener('click', next);
  };
  const answer = v => {
    if (phase !== 'q') return;
    phase = 'reveal'; mine = v; const ok = v === cur().ans;
    marks.push(ok); log.push({ ok, q: question(cur()), a: cur().rv.name }); addSeen([cur().key]);
    play(ok ? 'goal' : 'miss'); navigator.vibrate?.(ok ? 30 : 60); draw(); $('#goNext').focus({ preventScroll: true });
  };
  const show = async () => {
    phase = 'load'; await preload(roundImages(cur()), 2500);
    if (phase !== 'load' || !document.body.classList.contains('mode-on')) return;
    if (rounds[i + 1]) preload(roundImages(rounds[i + 1]));
    phase = 'q'; mine = null; at = Date.now(); ticked = 0; draw(); window.scrollTo(0, 0);
  };
  const next = () => { if (phase !== 'reveal') return; i++; if (cur()) return show(); phase = 'over'; finish(); };
  const finish = () => {
    leaveMode(); document.body.classList.remove('in-match', 'solo'); play('end');
    const n = marks.filter(Boolean).length, won = ch ? n > ch.score : n >= 7;
    app.view.innerHTML = `<section class="solo-done mode-done m-quiz"><div class="done-card ${won ? 'won' : ''}">
        <p class="done-kick">${icon('whistle')}${esc(q.title)}</p>
        <h1>${ch ? (n > ch.score ? 'فزت بالتحدي!' : n === ch.score ? 'تعادل!' : 'خسرت التحدي') : n >= 9 ? 'خبير!' : n >= 7 ? 'مشجع أصلي!' : n >= 4 ? 'مو بطال!' : 'جرّب مرة ثانية'}</h1>
        <p class="done-pts"><b>${ar(n)}</b> من ${ar(rounds.length)}</p>
        ${ch ? `<p class="done-line">${esc(ch.name)}: ${ar(ch.score)} من ${ar(rounds.length)}</p>` : ''}
        <div class="stack"><button class="btn btn-mode" id="replay" type="button">${icon('again')}10 أسئلة جديدة</button>
          <button class="btn btn-ghost" id="challenge" type="button">${icon('link')}تحدَّ صاحبك بنفس الأسئلة</button>
          <a class="btn btn-ghost" href="#/games">${icon('games')}كل الألعاب</a></div></div>
      <div class="done-side"><div class="panel-h"><h2>الأجوبة</h2></div><ol class="recap">${log.map(x => `<li class="${x.ok ? 'ok' : 'no'}">${icon(x.ok ? 'check' : 'x')}<span><small class="rq">${x.q}</small><b dir="auto">${esc(x.a)}</b></span></li>`).join('')}</ol></div></section>`;
    window.scrollTo(0, 0); if (won) confetti();
    $('#replay').addEventListener('click', again);
    $('#challenge').addEventListener('click', async e => {
      const b = e.currentTarget;
      if (!app.profile) await app.askProfile({ title: 'اسمك على التحدي', cta: 'كمّل' });
      const url = `${location.origin}${q.path}?c=${packMode({ mode: 'quiz', seed, name: app.profile.name, score: n })}`;
      b.dataset.url = url; copy(`جبت ${n} من ${rounds.length} في «${q.title}». نفس الأسئلة عندك، تقدر تغلبني؟\n${url}`, 'نسخنا رابط التحدي');
    });
  };
  onKeys(e => { const n = +e.key; if (n >= 1 && n <= 6 && phase === 'q') app.view.querySelector(`[data-answer="${n - 1}"]`)?.click(); });
  every(100, () => {
    if (phase !== 'q') return;
    const t = Date.now() - at, ms = cur().ms, left = ms - t, s = Math.ceil(left / 1000), bar = $('#timebar');
    if (bar) bar.style.transform = `scaleX(${Math.max(0, left / ms)})`;
    tickClues(app.view, t);
    if (s <= 3 && s > 0 && s !== ticked) { ticked = s; play('tick'); }
    if (left <= 0) answer(null);
  });
  show();
}
