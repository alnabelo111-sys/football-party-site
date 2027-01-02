// What the challenge screens share: best results on this phone, the start card, the result card and the link to a friend.
import { MODE_INFO, packMode } from './modes.js';
import { $, esc, ar, icon, sheet, copy } from './ui.js';
import { resultImage, shareResult } from './share.js';
import { play } from './sfx.js';
import { confetti } from './fx.js';

const KEY = 'mtch.modes';
export function loadBests() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }
export function saveBest(mode, score) {
  const b = loadBests(), before = b[mode]?.best || 0;
  b[mode] = { best: Math.max(before, score), n: (b[mode]?.n || 0) + 1 };
  try { localStorage.setItem(KEY, JSON.stringify(b)); } catch { }
  return { best: b[mode].best, record: score > before && before > 0, first: !before };
}
export const UNIT = { sprint: 'جواب صح', ladder: 'سؤال', pick: 'نقطة', timeline: 'نقطة' };

// what runs while a challenge is on screen; leaving the page stops all of it
let running = [];
export function whileOpen(stop) { running.push(stop); }
export function leaveMode() { for (const f of running.splice(0)) f(); document.body.classList.remove('mode-on'); }
export function every(ms, f) { const t = setInterval(f, ms); whileOpen(() => clearInterval(t)); return t; }
export function onKeys(f) {
  const h = e => { if (!e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat && !document.querySelector('.sheet-backdrop') && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) f(e); };
  document.addEventListener('keydown', h); whileOpen(() => document.removeEventListener('keydown', h));
}
export function fullScreen() { document.body.classList.add('in-match', 'solo', 'mode-on'); }

export function startCard(app, mode, { extra = '', ch = null, cta = 'ابدأ', onStart }) {
  const info = MODE_INFO[mode], best = loadBests()[mode]?.best;
  app.view.innerHTML = `<section class="mode-start m-${mode}">
      <a class="crumb" href="#/games">${icon('back')}كل الألعاب</a>
      <div class="ms-card"><span class="ms-ic" aria-hidden="true">${icon(info.icon)}</span><h1>${info.name}</h1><p>${info.how}</p>
        ${ch ? `<p class="ms-target">${esc(ch.name || 'صاحبك')} جاب <b>${ar(ch.score)}</b> ${UNIT[mode]}. نفس الأسئلة عندك: تقدر تغلبه؟</p>` : best ? `<p class="ms-best">${icon('star')}أفضل نتيجة لك: <b>${ar(best)}</b> ${UNIT[mode] || ''}</p>` : ''}
        ${extra}
        ${onStart ? `<button class="btn btn-mode" id="modeGo" type="button">${icon('play')}${cta}</button>` : ''}</div>
    </section>`;
  $('#modeGo')?.addEventListener('click', async e => { e.currentTarget.disabled = true; play('start'); await onStart(); });
}
export const headHTML = (mode, side = '', mid = '') => `<header class="mode-head m-${mode}"><a class="icon-btn" id="quit" href="#/m/${mode}" aria-label="خروج">${icon('x')}</a><b class="mh-name">${icon(MODE_INFO[mode].icon)}${MODE_INFO[mode].name}</b><span class="mh-side">${side}</span>${mid}</header>`;

// score, best, link to a friend, again
export function resultCard(app, mode, { score, seed, ch, title, line = '', list = '', again }) {
  const s = saveBest(mode, score), won = ch ? score > ch.score : s.record || (s.first && score > 0);
  document.body.classList.remove('in-match');
  play('end');
  app.view.innerHTML = `<section class="solo-done mode-done m-${mode}">
      <div class="done-card ${won ? 'won' : ''}">
        <p class="done-kick">${icon(MODE_INFO[mode].icon)}${MODE_INFO[mode].name}</p>
        <h1>${ch ? (score > ch.score ? 'فزت بالتحدي!' : score === ch.score ? 'تعادل!' : 'خسرت التحدي') : title}</h1>
        <p class="done-pts"><b>${ar(score)}</b> ${UNIT[mode]}${s.record ? '<em>رقمك القياسي الجديد</em>' : `<small>أفضل نتيجة لك ${ar(s.best)}</small>`}</p>
        ${ch ? `<p class="done-line">${esc(ch.name || 'صاحبك')}: ${ar(ch.score)} ${UNIT[mode]}</p>` : ''}
        ${line ? `<p class="done-line">${line}</p>` : ''}
        <div class="stack">
          <button class="btn btn-mode" id="replay" type="button">${icon('again')}مرة ثانية</button>
          <button class="btn btn-ghost" id="challenge" type="button">${icon('share')}تحدَّ صاحبك بنفس الأسئلة</button>
          <a class="btn btn-ghost" href="#/games">${icon('games')}كل الألعاب</a>
        </div>
      </div>
      ${list ? `<div class="done-side"><div class="panel-h"><h2>الأجوبة</h2></div>${list}</div>` : ''}
    </section>`;
  window.scrollTo(0, 0);
  if (won) confetti();
  $('#replay').addEventListener('click', again);
  $('#challenge').addEventListener('click', () => shareSheet(app, mode, seed, score));
}
async function shareSheet(app, mode, seed, score) {
  if (!app.profile) await app.askProfile({ title: 'اسمك على التحدي', cta: 'كمّل' });
  const info = MODE_INFO[mode], url = `${location.origin}/#/m/${mode}/${packMode({ mode, seed, name: app.profile.name, score })}`;
  const line = `جبت ${score} ${UNIT[mode]} في «${info.name}». نفس الأسئلة عندك، تقدر تغلبني؟`;
  sheet(`<h2>تحدَّ صاحبك</h2><p class="lede">الرابط يفتح له نفس الأسئلة بالضبط، ويشوف نتيجتك قدامه.</p>
    <div class="ch-card"><b>${ar(score)}</b><small>${UNIT[mode]} · ${info.name}</small></div>
    <div class="stack"><button class="btn btn-primary" id="chCopy" type="button">${icon('link')}انسخ رابط التحدي</button>
      <button class="btn btn-ghost" id="chPic" type="button">${icon('picture')}صورة النتيجة</button></div>`, {
    onOpen(el) {
      const b = el.querySelector('#chCopy'); b.dataset.url = url;
      b.addEventListener('click', () => copy(line + '\n' + url, 'نسخنا رابط التحدي'));
      el.querySelector('#chPic').addEventListener('click', async e => {
        const p = e.currentTarget; p.disabled = true;
        try { await shareResult(await resultImage({ kicker: 'تحدي', title: info.name, big: ar(score), unit: UNIT[mode], line: '', marks: [], name: app.profile.name, footer: 'تقدر تغلبني؟ ' + location.host }), line, url); } finally { p.disabled = false; }
      });
    },
  });
}
export const noData = app => { app.view.innerHTML = `<div class="empty">${icon('wifi', 'ic big')}<p>ما قدرنا نحمّل الأسئلة. تأكد من الإنترنت وحدّث الصفحة.</p><a class="btn btn-ghost sm" href="#/games">${icon('games')}كل الألعاب</a></div>`; };
// questions this phone met lately in the challenges: other ones come first
export function seenModes() { try { return new Set(JSON.parse(localStorage.getItem('mtch.modes.seen')) || []); } catch { return new Set(); } }
export function addSeen(keys) { try { localStorage.setItem('mtch.modes.seen', JSON.stringify([...new Set([...seenModes(), ...keys])].slice(-1200))); } catch { } }
