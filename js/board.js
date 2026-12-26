// The board: two teams at one phone or one big screen. The rules live in js/modes.js; the game is kept for a reload.
import { BOARD, boardCats, newBoard, boardOpen, boardQuestion, boardWorth, boardHelp, boardAnswer, boardClose, boardDone, newSeed } from './modes.js';
import { GAME_INFO } from './demos.js';
import { startCard, headHTML, fullScreen, every, onKeys, leaveMode, noData, seenModes, addSeen } from './challenge-kit.js';
import { questionHTML, creditHTML, tickClues, roundImages, preload } from './rounds-ui.js';
import { cleanNick } from './nick.js';
import { $, esc, ar, icon } from './ui.js';
import { play } from './sfx.js';
import { confetti } from './fx.js';

const KEY = 'mtch.board';
const saved = () => { try { const b = JSON.parse(localStorage.getItem(KEY)); return b?.v === 1 && b.cells?.length === BOARD.cats && !boardDone(b) ? b : null; } catch { return null; } };
const save = b => { try { b ? localStorage.setItem(KEY, JSON.stringify(b)) : localStorage.removeItem(KEY); } catch { } };
const nick = (s, d) => { const n = cleanNick(s); return n.ok ? n.name : d; };

export function boardScreen(app) {
  const load = app.loadContent(); load.catch(() => { });
  const old = saved();
  let cats = boardCats(), names = old?.teams || ['', ''];
  const draw = () => {
    startCard(app, 'board', {
      cta: 'ابدأ',
      extra: `<div class="du-names"><label>الفريق الأول<input id="nA" maxlength="16" autocomplete="off" value="${esc(names[0])}" placeholder="الأزرق"></label><label>الفريق الثاني<input id="nB" maxlength="16" autocomplete="off" value="${esc(names[1])}" placeholder="الأحمر"></label></div>
        <div class="bd-cats">${cats.map(c => `<span>${icon(GAME_INFO[c].icon)}${GAME_INFO[c].name}</span>`).join('')}</div>
        <button class="btn btn-ghost" id="bdMix" type="button">${icon('shuffle')}غيّر الفئات</button>
        ${old ? `<button class="btn btn-ghost" id="bdOn" type="button">${icon('again')}كمّل اللوحة السابقة</button>` : ''}`,
      onStart: async () => {
        const teams = [nick($('#nA').value, 'الأزرق'), nick($('#nB').value, 'الأحمر')];
        let content; try { content = await load; } catch { return noData(app); }
        let b = null;
        for (let i = 0; i < 6 && !b; i++) b = newBoard(content, { cats, teams, seed: newSeed(), avoid: seenModes() });
        if (!b) return noData(app);
        run(app, b);
      },
    });
    $('#bdMix').addEventListener('click', () => { names = [$('#nA').value, $('#nB').value]; cats = boardCats(); play('tap'); draw(); });
    $('#bdOn')?.addEventListener('click', () => run(app, old));
  };
  draw();
}

function run(app, b) {
  leaveMode(); fullScreen();
  let at = Date.now(), ticked = 0;
  if (b.open) b.open.phase === 'reveal' ? boardClose(b) : (b.open = null); // a reload in the middle of a question: choose again
  const head = () => headHTML('board', '', `<div class="du-score">${[0, 1].map(t => `<span class="p${t} ${(b.open ? b.open.by : b.turn) === t ? 'on' : ''}"><b dir="auto">${esc(b.teams[t])}</b><i>${ar(b.score[t])}</i></span>`).join('')}</div>`);
  const board = () => {
    save(b);
    if (boardDone(b)) return end();
    app.view.innerHTML = `<div class="mode m-board">${head()}
      <p class="du-say p${b.turn}" role="status">الدور على <b dir="auto">${esc(b.teams[b.turn])}</b></p>
      <div class="bd">${b.cats.map((c, i) => `<section><h2>${icon(GAME_INFO[c].icon)}${GAME_INFO[c].name}</h2><div>${BOARD.points.map((n, l) => { const used = b.used.includes(i + ':' + l); return `<button type="button" data-cell="${i}:${l}" ${used ? 'disabled' : ''} aria-label="${GAME_INFO[c].name} ${n}">${used ? '' : n}</button>`; }).join('')}</div></section>`).join('')}</div></div>`;
    app.view.querySelectorAll('[data-cell]').forEach(x => x.addEventListener('click', async () => {
      const [c, l] = x.dataset.cell.split(':').map(Number);
      if (!boardOpen(b, c, l)) return;
      play('kick'); addSeen([boardQuestion(b).key]);
      await preload(roundImages(boardQuestion(b)), 2500);
      if (!b.open || !document.body.classList.contains('mode-on')) return;
      at = Date.now(); ticked = 0; question(); window.scrollTo(0, 0);
    }));
  };
  const question = () => {
    const o = b.open, q = boardQuestion(b), done = o.phase === 'reveal', steal = o.phase === 'steal', h = b.help[b.turn];
    app.view.innerHTML = `<div class="mode m-board">${head()}
      <div class="timebar"><i id="timebar" ${done ? 'style="transform:scaleX(0)"' : ''}></i></div>
      <p class="du-say ${done ? (o.won == null ? 'none' : 'p' + o.won) : 'p' + o.by}" role="status">${done ? (o.won == null ? `الجواب: <b dir="auto">${esc(q.rv.name)}</b>` : `<b>${ar(o.gain)}</b> نقطة لـ <b dir="auto">${esc(b.teams[o.won])}</b>`) : steal ? `غلط! <b dir="auto">${esc(b.teams[o.by])}</b> يقدر يخطف ${ar(boardWorth(b))}` : `<b dir="auto">${esc(b.teams[o.by])}</b> على ${ar(boardWorth(b))} نقطة`}</p>
      ${questionHTML(q, { stage: done ? 'reveal' : 'q', mine: done ? o.pick : null, removed: o.out, last: null }, { interactive: !done, elapsed: steal || done ? 60000 : Date.now() - at, below: done ? creditHTML(q) + `<button class="btn btn-mode" id="goNext" type="button">${icon('grid')}ارجع للوحة</button>` : steal ? '' : `<div class="row bd-help"><button class="btn btn-ghost" id="hCut" type="button" ${h.cut && !o.out.length ? '' : 'disabled'}>${icon('scissors')}احذف جوابين</button><button class="btn btn-ghost" id="hX2" type="button" ${h.x2 ? '' : 'disabled'}>${icon('star')}دبل النقاط</button></div>` })}</div>`;
    app.view.querySelectorAll('[data-answer]').forEach(x => x.addEventListener('click', () => answer(+x.dataset.answer)));
    $('#hCut')?.addEventListener('click', () => { if (boardHelp(b, 'cut')) { play('tap'); question(); } });
    $('#hX2')?.addEventListener('click', () => { if (boardHelp(b, 'x2')) { play('star', 1); question(); } });
    $('#goNext')?.addEventListener('click', () => { boardClose(b); board(); window.scrollTo(0, 0); });
    $('#goNext')?.focus({ preventScroll: true });
  };
  const answer = v => {
    if (!b.open || !boardAnswer(b, v)) return;
    at = Date.now(); ticked = 0; save(b.open.phase === 'reveal' ? b : { ...b, open: null });
    play(b.open.phase === 'reveal' && b.open.won != null ? 'goal' : 'miss'); question();
  };
  const end = () => {
    leaveMode(); save(null); document.body.classList.remove('in-match');
    const w = b.score[0] === b.score[1] ? null : b.score[0] > b.score[1] ? 0 : 1;
    app.view.innerHTML = `<section class="mode-done m-board duel-end"><div class="done-card"><p class="done-kick">${icon('grid')}لوحة الفريقين</p>
      <h1>${w == null ? 'تعادل!' : `الفائز: <span dir="auto">${esc(b.teams[w])}</span>`}</h1>
      <div class="versus">${[0, 1].map(t => `<div class="p${t} ${w === t ? 'me' : ''}"><b class="nm" dir="auto">${esc(b.teams[t])}</b><b class="pt">${ar(b.score[t])}</b><small>نقطة</small></div>`).join('<span class="vs">ضد</span>')}</div>
      <div class="stack"><button class="btn btn-mode" id="replay" type="button">${icon('again')}لوحة ثانية</button><a class="btn btn-ghost" href="#/games">${icon('games')}كل الألعاب</a></div></div></section>`;
    play('end'); if (w != null) confetti();
    $('#replay').addEventListener('click', () => boardScreen(app)); window.scrollTo(0, 0);
  };
  onKeys(e => { const n = +e.key; if (n >= 1 && n <= 4 && b.open) app.view.querySelector(`[data-answer="${n - 1}"]`)?.click(); });
  every(100, () => {
    const o = b.open; if (!o || o.phase === 'reveal' || !$('#timebar')) return;
    const limit = o.phase === 'steal' ? BOARD.steal : BOARD.time, t = Date.now() - at, s = Math.ceil((limit - t) / 1000);
    $('#timebar').style.transform = `scaleX(${Math.max(0, 1 - t / limit)})`;
    if (o.phase === 'q') tickClues(app.view, t);
    if (s <= 3 && s > 0 && s !== ticked) { ticked = s; play('tick'); }
    if (t >= limit) answer(null);
  });
  board();
}
