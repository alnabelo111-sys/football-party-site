// "The fastest answers": two on one phone, against the computer, or two phones by link (WebRTC, as in the rooms).
// The rules live in js/modes.js. Online, the phone that opened the duel decides, and the other one gets no choices before a
// press and no answer before the end of the question.
import { DUEL, CPU, duelRounds, newDuel, duelBuzz, duelAnswer, duelTick, duelNext, duelView, readMs, wordsOf, cpuPlan, cpuPick, newSeed } from './modes.js';
import { startCard, headHTML, fullScreen, every, onKeys, whileOpen, leaveMode, noData, seenModes, addSeen, saveBest } from './challenge-kit.js';
import { optionsHTML, small } from './rounds-ui.js';
import { matchCard } from './card.js';
import { rich, partsOf } from './bank.js';
import { newCode, validCode } from './room.js';
import { createHost, createGuest } from './net.js';
import { cleanNick } from './nick.js';
import { $, esc, ar, icon, copy, toast, loading } from './ui.js';
import { play } from './sfx.js';
import { confetti } from './fx.js';

const NAMES = 'mtch.duel.names', now = () => Date.now();
const readNames = () => { try { return JSON.parse(localStorage.getItem(NAMES)) || {}; } catch { return {}; } };
const nick = (s, d) => { const n = cleanNick(s); return n.ok ? n.name : d; };

export function duelScreen(app, code) {
  if (code) return online(app, code.toUpperCase());
  const saved = readNames(), me = app.profile?.name || saved.a || '';
  let how = saved.how || 'two', level = saved.level || 'mid';
  const load = app.loadContent(); load.catch(() => { });
  const draw = () => {
    startCard(app, 'duel', {
      cta: how === 'link' ? 'افتح النزال وانسخ الرابط' : 'ابدأ النزال',
      extra: `<div class="du-how" role="group" aria-label="مع مين تلعب؟">${[['two', 'user', 'صاحبي جنبي', 'على هالجهاز'], ['cpu', 'phone', 'ضد الكمبيوتر', 'لحالك'], ['link', 'link', 'صاحبي بعيد', 'برابط']].map(([k, ic, t, s]) => `<button type="button" data-how="${k}" aria-pressed="${how === k}">${icon(ic)}<b>${t}</b><small>${s}</small></button>`).join('')}</div>
        ${how === 'two' ? `<div class="du-names"><label>اللاعب الأول<input id="nA" maxlength="16" autocomplete="off" value="${esc(me)}" placeholder="الأزرق"></label><label>اللاعب الثاني<input id="nB" maxlength="16" autocomplete="off" value="${esc(saved.b || '')}" placeholder="الأحمر"></label></div>` : ''}
        ${how === 'cpu' ? `<div class="seg" role="group" aria-label="قوة الكمبيوتر">${Object.entries(CPU).map(([k, c]) => `<button type="button" data-level="${k}" aria-pressed="${level === k}">${c.name}</button>`).join('')}</div>` : ''}`,
      onStart: async () => {
        const a = nick($('#nA')?.value ?? me, how === 'two' ? 'الأزرق' : 'أنت'), b = how === 'two' ? nick($('#nB').value, 'الأحمر') : 'الكمبيوتر';
        try { localStorage.setItem(NAMES, JSON.stringify({ a: how === 'two' ? a : saved.a, b: how === 'two' ? b : saved.b, how, level })); } catch { }
        if (how === 'link') {
          if (!app.profile) await app.askProfile({ title: 'اسمك في النزال', cta: 'كمّل' });
          const c = newCode(); sessionStorage.setItem('mtch.duel.' + c, '1'); location.hash = '#/m/duel/' + c; return;
        }
        let content; try { content = await load; } catch { return noData(app); }
        local(app, content, { names: [a, b], cpu: how === 'cpu' ? level : null });
      },
    });
    app.view.querySelectorAll('[data-how]').forEach(x => x.addEventListener('click', () => { how = x.dataset.how; play('tap'); draw(); }));
    app.view.querySelectorAll('[data-level]').forEach(x => x.addEventListener('click', () => { level = x.dataset.level; play('tap'); draw(); }));
  };
  draw();
}

// ---------- drawing: v = duelView(), me = which player this phone is (null = both sit at this phone) ----------
function sideHTML(v, names, p, me, cpu) {
  const can = v.phase === 'read' && (me == null ? !(cpu && p === 1) : me === p);
  const key = p === 0 ? 'A' : 'L';
  return `<button class="buzz p${p} ${v.by === p && v.phase !== 'reveal' ? 'on' : ''} ${can ? '' : 'rest'}" type="button" data-buzz="${p}" ${can ? '' : 'disabled'}>
      <b dir="auto">${esc(names[p])}</b><span>${v.phase === 'read' ? (can ? 'اضغط وجاوب' : 'يفكّر…') : v.by === p && v.phase !== 'reveal' ? 'يجاوب' : ''}</span>${can && (me == null) ? `<kbd class="pc-only">${key}</kbd>` : ''}</button>`;
}
function drawDuel(app, v, names, { me = null, cpu = null } = {}) {
  const p = partsOf(v.q.text), open = v.phase === 'pick' || v.phase === 'steal', shut = v.phase === 'reveal';
  const mine = open && (me == null ? !(cpu && v.by === 1) : me === v.by);
  const words = wordsOf(v.q), lead = v.q.text.includes('|') ? 900 : 0;
  const say = shut ? (v.winner == null ? `ما أحد جابها. الجواب: <b dir="auto">${esc(v.q.rv.name)}</b>` : `هدف لـ <b dir="auto">${esc(names[v.winner])}</b>`)
    : v.phase === 'steal' ? `غلط! الفرصة لـ <b dir="auto">${esc(names[v.by])}</b>` : v.phase === 'pick' ? `<b dir="auto">${esc(names[v.by])}</b> يجاوب` : v.extra ? 'هدف ذهبي: اللي يجيبها يفوز' : `السؤال ${ar(v.i + 1)} من ${ar(DUEL.n)}`;
  app.view.innerHTML = `<div class="mode m-duel ph-${v.phase} ${v.by != null ? 'by' + v.by : ''}">
      ${headHTML('duel', '', `<div class="du-score"><span class="p0"><b dir="auto">${esc(names[0])}</b><i>${ar(v.score[0])}</i></span><em>${v.extra ? 'ذهبي' : `${ar(v.i + 1)}/${ar(DUEL.n)}`}</em><span class="p1"><i>${ar(v.score[1])}</i><b dir="auto">${esc(names[1])}</b></span></div>`)}
      <div class="timebar"><i id="timebar"></i></div>
      <p class="du-say ${shut ? (v.winner == null ? 'none' : 'p' + v.winner) : v.by != null ? 'p' + v.by : ''}" role="status">${say}</p>
      ${p.a ? matchCard(shut && p.score === '?' ? { ...p, score: v.q.rv.name } : p, v.q.tl || []) : ''}
      <p class="q-h du-q">${words.map((w, i) => `<span class="w ${v.phase !== 'read' || v.ms >= lead + i * DUEL.word ? 'on' : ''}" ${v.phase === 'read' ? `data-at="${lead + i * DUEL.word}"` : ''}>${rich(w)}</span>`).join(' ')}</p>
      ${v.q.opts ? optionsHTML(shut ? v.q : { ...v.q, rv: null }, { stage: shut ? 'reveal' : 'q', mine: shut ? v.pick : null, removed: v.out }, mine) : ''}
      ${shut ? `<button class="btn btn-mode" id="goNext" type="button">${icon('next')}السؤال الجاي</button>` : v.phase === 'read' ? `<div class="buzzers ${me != null || cpu ? 'one' : ''}">${sideHTML(v, names, 0, me, cpu)}${sideHTML(v, names, 1, me, cpu)}</div>` : ''}
    </div>`;
}
function tickDuel(app, v, ms) {
  const limit = v.phase === 'read' ? readMs(v.q) + DUEL.wait : v.phase === 'pick' ? DUEL.pick : v.phase === 'steal' ? DUEL.steal : 1;
  const bar = $('#timebar'); if (bar) bar.style.transform = `scaleX(${v.phase === 'reveal' ? 0 : Math.max(0, Math.min(1, 1 - ms / limit))})`;
  if (v.phase === 'read') app.view.querySelectorAll('.w[data-at]').forEach(w => w.classList.toggle('on', ms >= +w.dataset.at));
}
function endHTML(app, v, names, { me = null, cpu = null, again, note = '' }) {
  document.body.classList.remove('in-match');
  const w = v.score[0] === v.score[1] ? null : v.score[0] > v.score[1] ? 0 : 1, happy = w != null && (me == null ? !(cpu && w === 1) : w === me);
  app.view.innerHTML = `<section class="mode-done m-duel duel-end"><div class="done-card">
      <p class="done-kick">${icon('whistle')}الأسرع يجاوب</p>
      <h1>${w == null ? 'تعادل!' : me != null ? (w === me ? 'فزت بالنزال!' : 'خسرت النزال') : `الفائز: <span dir="auto">${esc(names[w])}</span>`}</h1>
      <div class="versus">${[0, 1].map(p => `<div class="${w === p ? 'me' : ''} p${p}"><b class="nm" dir="auto">${esc(names[p])}</b><b class="pt">${ar(v.score[p])}</b><small>${v.score[p] === 1 ? 'هدف' : 'أهداف'}</small></div>`).join('<span class="vs">ضد</span>')}</div>
      ${note ? `<p class="hint">${note}</p>` : ''}
      <div class="stack"><button class="btn btn-mode" id="replay" type="button">${icon('again')}نزال ثاني</button><a class="btn btn-ghost" href="#/games">${icon('games')}كل الألعاب</a></div></div></section>`;
  play('end'); if (happy) confetti();
  $('#replay').addEventListener('click', again); window.scrollTo(0, 0);
}
const sound = (v, last) => { if (v.phase === 'pick') play('kick'); else if (v.phase === 'steal') play('miss'); else if (v.phase === 'reveal') play(v.winner != null ? 'goal' : 'miss'); else if (last !== v.i) play('tap'); };
const images = rounds => rounds.slice(0, 15).flatMap(r => [...(r.tl || []), ...(r.optLogo || [])]).filter(Boolean).forEach(u => { const i = new Image(); i.referrerPolicy = 'no-referrer'; i.src = small(u, 96); });

// ---------- one phone: two players, or one against the computer ----------
function local(app, content, { names, cpu }) {
  leaveMode(); fullScreen();
  const rounds = duelRounds(content, newSeed(), { avoid: seenModes(), level: cpu || 'mid' }), s = newDuel(rounds, now());
  images(rounds); play('start');
  let plan = cpu ? cpuPlan(rounds[0], cpu) : null, think = null;
  const v = () => duelView(s, now());
  const show = () => {
    if (s.phase === 'end') { addSeen(rounds.slice(0, s.i + 1).map(r => r.key)); if (cpu) saveBest('duel', s.score[0] > s.score[1] ? 1 : 0); leaveMode(); return endHTML(app, v(), names, { cpu, again: () => local(app, content, { names, cpu }) }); }
    drawDuel(app, v(), names, { cpu }); sound(v());
    if (cpu && s.by === 1 && (s.phase === 'pick' || s.phase === 'steal')) think = now() + plan.think;
    app.view.querySelectorAll('[data-buzz]').forEach(b => b.addEventListener('pointerdown', e => { e.preventDefault(); buzz(+b.dataset.buzz); }));
    app.view.querySelectorAll('[data-buzz]').forEach(b => b.addEventListener('click', () => buzz(+b.dataset.buzz))); // keyboard and screen readers
    app.view.querySelectorAll('[data-answer]').forEach(b => b.addEventListener('click', () => { if (duelAnswer(s, s.by, +b.dataset.answer, now())) show(); }));
    $('#goNext')?.addEventListener('click', next);
    if (s.phase === 'reveal') $('#goNext').focus({ preventScroll: true });
  };
  const buzz = p => { if (duelBuzz(s, p, now())) { navigator.vibrate?.(30); show(); } };
  const next = () => { if (duelNext(s, now())) { plan = cpu && s.phase === 'read' ? cpuPlan(s.rounds[s.i], cpu) : null; think = null; show(); } };
  onKeys(e => {
    if (e.code === 'KeyA') buzz(0); if (e.code === 'KeyL' && !cpu) buzz(1);
    const n = +e.key; if (n >= 1 && n <= 4) app.view.querySelector(`[data-answer="${n - 1}"]`)?.click();
  });
  every(80, () => {
    if (s.phase === 'end') return;
    const t = now();
    if (cpu && s.phase === 'read' && t - s.at >= plan.buzz) return buzz(1);
    if (cpu && think && t >= think) { think = null; duelAnswer(s, 1, cpuPick(s.rounds[s.i], plan.knows, s.out), t); return show(); }
    if (s.phase === 'reveal') { if (t - s.at > 9000) next(); return; }
    if (duelTick(s, t)) return show();
    tickDuel(app, v(), t - s.at);
  });
  show();
}

// ---------- two phones ----------
async function online(app, code) {
  if (!validCode(code)) { location.replace('#/m/duel'); return; }
  app.view.innerHTML = loading('نجهّز النزال…');
  if (!app.profile) await app.askProfile({ title: 'اسمك في النزال', cta: 'ادخل' });
  if (!location.hash.startsWith('#/m/duel/')) return;
  leaveMode();
  let open = true; whileOpen(() => { open = false; });
  return sessionStorage.getItem('mtch.duel.' + code) ? hostDuel(app, code, () => open) : guestDuel(app, code, () => open);
}
async function hostDuel(app, code, open) {
  let content; try { content = await app.loadContent(); } catch { return noData(app); }
  if (!open()) return;
  const url = `${location.origin}/#/m/duel/${code}`, me = app.profile.name;
  let s = null, names = [me, 'صاحبك'], friend = null, waiting = null, wait = null;
  const net = createHost('d' + code); whileOpen(() => { clearTimeout(wait); net.destroy(); });
  const lobby = text => {
    document.body.classList.remove('in-match');
    app.view.innerHTML = `<section class="mode-start m-duel"><a class="crumb" href="#/m/duel">${icon('back')}رجوع</a><div class="ms-card"><span class="ms-ic">${icon('whistle')}</span>
      <h1>أرسل الرابط لخصمك</h1><p>أول ما يدخل يبدأ النزال. خلّ هالصفحة مفتوحة.</p><p class="du-code" dir="ltr">${code}</p>
      <button class="btn btn-mode" id="duCopy" type="button" data-url="${esc(url)}">${icon('link')}انسخ الرابط</button>
      <p class="wait" role="status">${icon('ball', 'ic spin')}${text}</p></div></section>`;
    $('#duCopy').addEventListener('click', () => copy(`${me} يتحداك في «الأسرع يجاوب»: 10 أسئلة كرة، والأسرع ياخذ الهدف.\n${url}`, 'نسخنا الرابط. أرسله لخصمك'));
  };
  lobby('بانتظار خصمك…');
  const send = () => friend?.send({ t: 'v', v: duelView(s, now()), names });
  const show = () => {
    send(); const v = duelView(s, now());
    if (s.phase === 'end') { addSeen(s.rounds.slice(0, s.i + 1).map(r => r.key)); return endHTML(app, v, names, { me: 0, again: start }); }
    drawDuel(app, v, names, { me: 0 }); sound(v);
    app.view.querySelectorAll('[data-buzz="0"]').forEach(b => { b.addEventListener('pointerdown', () => press(0, now() - s.at)); b.addEventListener('click', () => press(0, now() - s.at)); });
    app.view.querySelectorAll('[data-answer]').forEach(b => b.addEventListener('click', () => { if (duelAnswer(s, 0, +b.dataset.answer, now())) show(); }));
    $('#goNext')?.addEventListener('click', next);
  };
  const start = () => { if (!friend) return lobby('بانتظار خصمك…'); s = newDuel(duelRounds(content, newSeed(), { avoid: seenModes() }), now()); images(s.rounds); document.body.classList.add('in-match', 'solo', 'mode-on'); play('start'); show(); };
  const next = () => { if (s && duelNext(s, now())) show(); };
  // a press from the other phone takes a moment to arrive: both get the same short wait, and the earlier press on its own screen wins
  const press = (p, ms) => {
    if (!s || s.phase !== 'read') return;
    if (waiting) { if (waiting.p !== p && ms < waiting.ms) waiting = { p, ms }; return; }
    waiting = { p, ms };
    wait = setTimeout(() => { const w = waiting; waiting = null; if (open() && duelBuzz(s, w.p, now())) show(); }, 220);
  };
  net.on('conn', c => {
    c.on('data', m => {
      if (!open() || !m) return;
      if (m.t === 'hi') {
        if (friend && friend !== c) { c.send({ t: 'full' }); return; }
        friend = c; const n = cleanNick(m.name); names = [me, n.ok ? n.name : 'خصمك'];
        if (s && s.phase !== 'end') show(); else start();
      }
      if (c !== friend || !s) return;
      if (m.t === 'buzz' && m.i === s.i) press(1, Math.max(0, Math.min(now() - s.at, +m.ms || 0)));
      if (m.t === 'pick' && m.i === s.i && Number.isInteger(m.p) && duelAnswer(s, 1, m.p, now())) show();
      if (m.t === 'next' && m.i === s.i && s.phase === 'reveal') next();
      if (m.t === 'again' && s.phase === 'end') start();
    });
    c.on('close', () => { if (c !== friend || !open()) return; friend = null; if (s && s.phase !== 'end') toast('انقطع اتصال خصمك'); if (!s || s.phase !== 'end') lobby('خصمك طلع. إذا رجع يكمل النزال…'); });
  });
  every(80, () => {
    if (!s || !friend || s.phase === 'end') return;
    if (s.phase === 'reveal') { if (now() - s.at > 7000) next(); return; }
    if (!waiting && duelTick(s, now())) return show();
    tickDuel(app, duelView(s, now()), now() - s.at);
  });
}
function guestDuel(app, code, open) {
  let v = null, names = ['', ''], at = 0, sent = null;
  const net = createGuest('d' + code); whileOpen(() => net.destroy());
  const msg = (t, btn = '') => { document.body.classList.remove('in-match'); app.view.innerHTML = `<div class="empty">${icon('whistle', 'ic big')}<p>${t}</p>${btn}<a class="btn btn-ghost sm" href="#/m/duel">${icon('back')}نزال جديد</a></div>`; };
  app.view.innerHTML = loading('ندخل النزال…');
  net.on('open', () => net.send({ t: 'hi', name: app.profile.name }));
  net.on('status', st => { if (!open()) return; if (st === 'no-host') msg('النزال مقفل الحين. صاحبه لازم يكون فاتح الصفحة.'); else if (st === 'reconnecting') toast('انقطع الاتصال، نحاول نرجع…'); });
  const show = () => {
    if (v.phase === 'end') return endHTML(app, v, names, { me: 1, again: () => { net.send({ t: 'again' }); toast('طلبنا نزال ثاني'); } });
    document.body.classList.add('in-match', 'solo', 'mode-on');
    drawDuel(app, v, names, { me: 1 });
    const buzz = () => { if (sent === 'b' + v.i) return; sent = 'b' + v.i; play('kick'); net.send({ t: 'buzz', i: v.i, ms: now() - at }); };
    app.view.querySelectorAll('[data-buzz="1"]').forEach(b => { b.addEventListener('pointerdown', buzz); b.addEventListener('click', buzz); });
    app.view.querySelectorAll('[data-answer]').forEach(b => b.addEventListener('click', () => { net.send({ t: 'pick', i: v.i, p: +b.dataset.answer }); app.view.querySelectorAll('[data-answer]').forEach(x => { x.disabled = true; }); }));
    $('#goNext')?.addEventListener('click', e => { e.currentTarget.disabled = true; net.send({ t: 'next', i: v.i }); });
  };
  net.on('data', m => {
    if (!open() || !m) return;
    if (m.t === 'full') return msg('النزال فيه اثنين. افتح نزالك أنت!');
    if (m.t !== 'v' || !m.v?.q) return;
    const fresh = !v || v.i !== m.v.i || v.phase !== m.v.phase, last = v?.i;
    if (!v || m.v.i === 0 && m.v.phase === 'read') sent = null;
    v = m.v; names = m.names.map(n => String(n).slice(0, 16)); at = now() - (+v.ms || 0);
    show(); if (fresh && v.phase !== 'end') sound(v, last);
  });
  every(80, () => { if (v && v.phase !== 'end') tickDuel(app, v, now() - at); });
}
