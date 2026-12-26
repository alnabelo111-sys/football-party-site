// 60 seconds, until the last breath, find them all, and the timeline. The rules live in js/modes.js.
import { SPRINT, LADDER, PICK, TIME, sprintItems, ladder, pickBoards, timelineRounds, timelineRight, newSeed, openMode } from './modes.js';
import { startCard, resultCard, headHTML, fullScreen, every, onKeys, leaveMode, noData, seenModes, addSeen } from './challenge-kit.js';
import { questionHTML, creditHTML, tickClues, roundImages, preload, small } from './rounds-ui.js';
import { rich } from './bank.js';
import { cleanNick } from './nick.js';
import { $, esc, ar, icon, clean } from './ui.js';
import { play } from './sfx.js';

const START = { sprint: runSprint, ladder: runLadder, pick: runPick, timeline: runTimeline };
export async function challengeMode(app, mode, token) {
  let ch = null;
  if (token) {
    ch = openMode(token);
    if (!ch || ch.mode !== mode) { location.replace('#/m/' + mode); return; }
    const nick = cleanNick(ch.name); ch.name = nick.ok ? nick.name : 'صاحبك';
  }
  const load = app.loadContent(); load.catch(() => { });
  const go = async again => {
    let content; try { content = await load; } catch { return noData(app); }
    leaveMode(); fullScreen();
    START[mode](app, content, { seed: ch && !again ? ch.seed : freshSeed(content, mode), ch: again ? null : ch, again: () => go(true) });
    window.scrollTo(0, 0);
  };
  startCard(app, mode, { ch, cta: ch ? 'اقبل التحدي' : 'ابدأ', onStart: () => go(false) });
}
// the seed with the fewest questions this phone has seen
function freshSeed(content, mode) {
  if (mode !== 'sprint') return newSeed();
  const seen = seenModes(); let best = null;
  for (let i = 0; i < 6; i++) { const s = newSeed(), n = sprintItems(content, s, 30).filter(x => seen.has(x.key)).length; if (!best || n < best.n) best = { s, n }; if (!n) break; }
  return best.s;
}
const recap = l => `<ol class="recap">${l.map(x => `<li class="${x.ok ? 'ok' : 'no'}">${icon(x.ok ? 'check' : 'x')}<span><small class="rq">${x.q}</small><b dir="auto">${esc(x.a)}</b></span></li>`).join('')}</ol>`;

// ---------- 60 seconds ----------
function runSprint(app, content, { seed, ch, again }) {
  const items = sprintItems(content, seed), log = [];
  let i = 0, right = 0, row = 0, end = Date.now() + SPRINT.ms, over = false, lock = false;
  app.view.innerHTML = `<div class="mode m-sprint">${headHTML('sprint', `<b id="spN">0</b>`)}
      <div class="timebar"><i id="timebar"></i></div><p class="sp-clock" aria-hidden="true"><b id="spT">60</b></p>
      <div class="sp-card" id="spCard" aria-live="polite"></div>
      <div class="sp-btns"><button class="btn sp-yes" data-tf="1" type="button">${icon('check')}صح</button><button class="btn sp-no" data-tf="0" type="button">${icon('x')}غلط</button></div>
      <p class="hint pc-only">من الكيبورد: السهم اليمين = صح، السهم اليسار = غلط</p></div>`;
  const draw = () => { const x = items[i]; $('#spCard').innerHTML = `<p>${rich(x.text)}</p><b class="claim" dir="auto">${esc(x.claim)}</b>`; $('#spN').textContent = ar(right); };
  const finish = () => {
    if (over) return; over = true; leaveMode(); addSeen(items.slice(0, i).map(x => x.key));
    resultCard(app, 'sprint', { score: right, seed, ch, again, title: right >= 20 ? 'سرعة خرافية!' : right >= 10 ? 'شغل حلو!' : 'خلص الوقت!', line: `جاوبت على ${ar(log.length)} وغلطت بـ ${ar(log.length - right)}`, list: recap(log.map(x => ({ ok: x.ok, q: rich(x.x.text), a: x.x.right }))) });
  };
  const answer = v => {
    if (over || lock || !items[i]) return;
    const x = items[i], ok = v === x.ok;
    lock = true; log.push({ x, ok });
    if (ok) { right++; row++; play(row % 5 ? 'tap' : 'star', 1); } else { row = 0; end -= SPRINT.slip; play('miss'); navigator.vibrate?.(60); }
    const c = $('#spCard'); c.classList.add(ok ? 'ok' : 'no');
    if (!ok) c.insertAdjacentHTML('beforeend', `<small>${x.ok ? 'كانت صح' : 'الصحيح: <b dir="auto">' + esc(x.right) + '</b>'}</small>`);
    $('#spN').textContent = ar(right);
    setTimeout(() => { if (over) return; i++; lock = false; if (!items[i]) return finish(); c.classList.remove('ok', 'no'); draw(); }, ok ? 180 : 900);
  };
  app.view.querySelectorAll('[data-tf]').forEach(b => b.addEventListener('click', () => answer(b.dataset.tf === '1')));
  onKeys(e => { if (e.key === 'ArrowRight') answer(true); if (e.key === 'ArrowLeft') answer(false); });
  let last = 0;
  every(100, () => {
    const left = end - Date.now(), s = Math.max(0, Math.ceil(left / 1000));
    $('#timebar').style.transform = `scaleX(${Math.max(0, left / SPRINT.ms)})`; $('#spT').textContent = s;
    if (s <= 5 && s && s !== last) { last = s; play('tick'); }
    if (left <= 0) finish();
  });
  draw();
}

// ---------- until the last breath ----------
function runLadder(app, content, { seed, ch, again }) {
  const next = ladder(content, seed), log = [];
  let rd = next(), after = next(), lives = LADDER.lives, right = 0, at = 0, phase = 'load', mine = null, ticked = 0;
  const hearts = () => `<span class="lives" aria-label="باقي ${ar(lives)} غلطات">${Array.from({ length: LADDER.lives }, (_, i) => icon('ball', i < lives ? 'ic on' : 'ic')).join('')}</span>`;
  const draw = () => {
    const done = phase === 'reveal', ok = mine === rd.ans;
    app.view.innerHTML = `<div class="mode m-ladder">${headHTML('ladder', `<b>${ar(right)}</b>`, hearts())}
      <div class="timebar"><i id="timebar" ${done ? 'style="transform:scaleX(0)"' : ''}></i></div>
      ${questionHTML(rd, { stage: done ? 'reveal' : 'q', mine, removed: [], last: null }, { interactive: !done, elapsed: Date.now() - at, below: done ? `<p class="m-say ${ok ? 'ok' : 'no'}" role="status">${ok ? 'صح!' : `الجواب: <b dir="auto">${esc(rd.rv.name)}</b>`}</p>${creditHTML(rd)}<button class="btn btn-mode" id="goNext" type="button">${lives ? 'السؤال الجاي' : 'شوف النتيجة'}${icon('next')}</button>` : `<p class="hint">السؤال ${ar(log.length + 1)}</p>` })}</div>`;
    app.view.querySelectorAll('[data-answer]').forEach(b => b.addEventListener('click', () => answer(+b.dataset.answer)));
    $('#goNext')?.addEventListener('click', go);
  };
  const answer = v => {
    if (phase !== 'q') return;
    phase = 'reveal'; mine = v; const ok = v === rd.ans;
    if (ok) right++; else lives--;
    log.push({ ok, q: MODE_Q(rd), a: rd.rv.name }); addSeen([rd.key]);
    play(ok ? 'goal' : 'miss'); navigator.vibrate?.(ok ? 30 : 60); draw(); $('#goNext').focus({ preventScroll: true });
  };
  const go = async () => {
    if (phase === 'reveal') {
      if (!lives || !after) { leaveMode(); return resultCard(app, 'ladder', { score: right, seed, ch, again, title: right >= 25 ? 'موسوعة كروية!' : right >= 12 ? 'معلومات قوية!' : 'انتهت المحاولة', list: recap(log) }); }
      phase = 'load'; rd = after; after = next();
    }
    await preload(roundImages(rd), 2500);
    if (phase !== 'load' || !document.body.classList.contains('mode-on')) return;
    if (after) preload(roundImages(after));
    phase = 'q'; mine = null; at = Date.now(); ticked = 0; draw(); window.scrollTo(0, 0);
  };
  onKeys(e => { const n = +e.key; if (n >= 1 && n <= 6 && phase === 'q') app.view.querySelector(`[data-answer="${n - 1}"]`)?.click(); });
  every(100, () => {
    if (phase !== 'q') return;
    const t = Date.now() - at, left = rd.ms - t, s = Math.ceil(left / 1000);
    const bar = $('#timebar'); if (bar) bar.style.transform = `scaleX(${Math.max(0, left / rd.ms)})`;
    tickClues(app.view, t);
    if (s <= 3 && s > 0 && s !== ticked) { ticked = s; play('tick'); }
    if (left <= 0) answer(null);
  });
  go();
}
const MODE_Q = rd => {
  const t = rd.text && rd.text.includes('|') ? rd.text.split('|') : null;
  return t ? rich(`${t[0]}: ${t[1]} ${t[2] === '?' ? '–' : '{' + t[2] + '}'} ${t[3]}`) : rd.text && rd.k !== 'story' && rd.k !== 'quote' ? rich(rd.text) : { photo: 'لاعب من صورته', crest: 'شعار نادي', ground: 'ملعب نادي', career: 'مسيرة لاعب', guess: 'مين أنا؟', missing: 'النادي الناقص', odd: 'الدخيل', flag: 'من أي بلد؟', older: 'مين الأكبر؟', story: 'قصة ماتش' }[rd.k] || '';
};

// ---------- find them all ----------
function runPick(app, content, { seed, ch, again }) {
  const boards = pickBoards(content, seed), log = [];
  let i = 0, score = 0;
  const board = () => {
    const b = boards[i], got = new Set(), bad = new Set(); let over = false;
    app.view.innerHTML = `<div class="mode m-pick">${headHTML('pick', `<b id="pkS">${ar(score)}</b>`, `<span class="mh-step">${ar(i + 1)} من ${ar(boards.length)}</span>`)}
      <div class="pk-q">${b.logo ? `<img src="${esc(small(b.logo, 96))}" alt="" referrerpolicy="no-referrer">` : ''}<h1>${rich(b.t)}</h1></div>
      <p class="pk-info"><span>باقي <b id="pkL">${ar(b.right)}</b></span><span class="lives" id="pkX">${icon('ball', 'ic on').repeat(PICK.slips)}</span></p>
      <div class="pk-grid ${b.tiles.some(t => t.img) ? 'faces' : ''}">${b.tiles.map((t, k) => `<button class="pk" type="button" data-pk="${k}">${t.img ? `<img src="${esc(t.img)}" alt="">` : t.logo ? `<img class="lg" src="${esc(small(t.logo, 96))}" alt="" referrerpolicy="no-referrer">` : ''}<span dir="auto">${esc(t.n)}</span></button>`).join('')}</div>
      <div id="pkEnd"></div></div>`;
    window.scrollTo(0, 0);
    const finish = all => {
      over = true;
      if (all) { score += 50; play('goal'); } else play('miss');
      $('#pkS').textContent = ar(score);
      app.view.querySelectorAll('.pk').forEach((el, k) => { el.disabled = true; if (b.tiles[k].ok && !got.has(k)) el.classList.add('missed'); else if (!b.tiles[k].ok && !bad.has(k)) el.classList.add('off'); });
      log.push({ ok: all, q: rich(b.t), a: b.tiles.filter(t => t.ok).map(t => t.n).join(' · ') });
      const cr = [...new Map(b.tiles.filter(t => t.credit).map(t => [t.credit.src, t.credit])).values()];
      $('#pkEnd').innerHTML = `<p class="m-say ${all ? 'ok' : 'no'}" role="status">${all ? 'لقّطتهم كلهم! 50 نقطة زيادة' : `لقّطت ${ar(got.size)} من ${ar(b.right)}`}</p>
        <button class="btn btn-mode" id="goNext" type="button">${i < boards.length - 1 ? 'اللوحة الجاية' : 'شوف النتيجة'}${icon('next')}</button>
        ${cr.length ? `<details class="credit"><summary>حقوق الصور</summary>الصور من Wikimedia Commons: ${cr.map(c => `<a href="${esc(c.src)}" target="_blank" rel="noopener" dir="ltr">${esc(clean(c.by))}</a> <span dir="ltr">(${esc(c.lic)})</span>`).join('، ')}</details>` : ''}`;
      $('#goNext').addEventListener('click', () => { if (++i < boards.length) board(); else { leaveMode(); resultCard(app, 'pick', { score, seed, ch, again, title: log.every(x => x.ok) ? 'لقّطتهم كلهم!' : score >= 150 ? 'عين صقر!' : 'خلصت اللوحات', list: recap(log) }); } });
      $('#goNext').focus({ preventScroll: true }); $('#pkEnd').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    app.view.querySelectorAll('.pk').forEach((el, k) => el.addEventListener('click', () => {
      if (over || el.disabled) return;
      el.disabled = true;
      if (b.tiles[k].ok) { got.add(k); score += 10; el.classList.add('ok'); play('star', Math.min(2, got.size >> 1)); $('#pkL').textContent = ar(b.right - got.size); $('#pkS').textContent = ar(score); if (got.size === b.right) finish(true); }
      else { bad.add(k); el.classList.add('no'); play('miss'); navigator.vibrate?.(60); $('#pkX').innerHTML = Array.from({ length: PICK.slips }, (_, n) => icon('ball', n < PICK.slips - bad.size ? 'ic on' : 'ic')).join(''); if (bad.size === PICK.slips) finish(false); }
    }));
  };
  board();
}

// ---------- the timeline ----------
function runTimeline(app, content, { seed, ch, again }) {
  const rounds = timelineRounds(content, seed), log = [];
  let i = 0, score = 0;
  const round = () => {
    const items = rounds[i]; let order = [];
    const draw = done => {
      const sorted = [...items].sort((a, b) => a.y - b.y), n = done ? timelineRight(items, order) : 0;
      app.view.innerHTML = `<div class="mode m-timeline">${headHTML('timeline', `<b>${ar(score)}</b>`, `<span class="mh-step">${ar(i + 1)} من ${ar(rounds.length)}</span>`)}
        <h1 class="tl-h">${done ? (n === 4 ? 'ترتيب كامل!' : `${ar(n)} من 4 بمكانها`) : order.length ? 'واللي بعده؟' : 'اضغط الأقدم أول'}</h1>
        ${done ? `<ol class="tl done">${sorted.map((e, k) => `<li class="${items[order[k]] === e ? 'ok' : 'no'}"><b class="yr">${e.y}</b><span>${rich(e.t)}</span></li>`).join('')}</ol>`
          : `<div class="tl">${items.map((e, k) => { const p = order.indexOf(k); return `<button type="button" data-tl="${k}" class="${p >= 0 ? 'in' : ''}"><b class="yr">${p >= 0 ? ar(p + 1) : ''}</b><span>${rich(e.t)}</span></button>`; }).join('')}</div>
          <p class="hint">غلطت؟ اضغط الحدث مرة ثانية يرجع</p>`}
        ${done ? `<button class="btn btn-mode" id="goNext" type="button">${i < rounds.length - 1 ? 'اللي بعدها' : 'شوف النتيجة'}${icon('next')}</button>` : ''}</div>`;
      app.view.querySelectorAll('[data-tl]').forEach(b => b.addEventListener('click', () => {
        const k = +b.dataset.tl;
        if (order.includes(k)) { order = order.filter(x => x !== k); play('tap'); return draw(false); }
        order.push(k); play('tap');
        if (order.length === TIME.items - 1) order.push([0, 1, 2, 3].find(x => !order.includes(x))); // the last one has no choice left
        if (order.length < TIME.items) return draw(false);
        const right = timelineRight(items, order); score += right * 25; play(right === 4 ? 'goal' : 'miss');
        log.push({ ok: right === 4, q: `${ar(right)} من 4`, a: [...items].sort((x, y) => x.y - y.y).map(e => e.y).join(' · ') }); draw(true); $('#goNext').focus({ preventScroll: true });
      }));
      $('#goNext')?.addEventListener('click', () => { if (++i < rounds.length) { round(); window.scrollTo(0, 0); } else { leaveMode(); resultCard(app, 'timeline', { score, seed, ch, again, title: score === 500 ? 'مؤرخ كروي!' : score >= 300 ? 'ذاكرة قوية!' : 'خلص الترتيب' }); } });
    };
    draw(false);
  };
  round();
}
