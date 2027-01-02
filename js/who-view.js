// The screens of "Who is my player": its own page, the lobby with two teams, the board, a player's card, the result.
// The board is drawn once a round; after that only the parts that changed are touched, so 48 photos never flicker.
import { $, esc, ar, icon, toast, sheet } from './ui.js';
import { play } from './sfx.js';
import { confetti } from './fx.js';
import { small } from './rounds-ui.js';
import { GROUPS, LEAGUES, TITLES, SIZES, ageOf, clubName, holds, lastName, posText, questionsFor, wording } from './who-questions.js';
import { ROUNDS, TRIES } from './who.js';

export const WHO_NAME = 'مين لاعبي؟';
const PLAY = {
  talk: { name: 'شفوي', ic: 'chat', text: 'اسألوا بعض بالكلام، والجوال لوحة تشطب عليها' },
  phone: { name: 'بالجوال', ic: 'phone', text: 'أسئلة جاهزة، واللاعبين ينشطبون وحدهم' },
};
// a round picture with the face in the middle, the same size for everybody
const pic = p => { const [w, l, t] = p.z || [100, 0, 0]; return `<i class="fc"><img src="data/img/${esc(p.i)}" alt="" decoding="async" draggable="false" style="width:${w}%;left:${-l}%;top:${-t}%"></i>`; };

// ---------- the data (every phone reads it itself; the room sends only numbers) ----------
let dataP = null;
export function loadWho() {
  dataP ||= fetch('data/who.json').then(r => { if (!r.ok) throw new Error('who.json ' + r.status); return r.json(); })
    .then(D => { D.by = new Map(D.players.map(p => [p.id, p])); return D; }).catch(e => { dataP = null; throw e; });
  return dataP;
}

// ---------- the record on this phone ----------
const KEY = 'mtch.who';
export const record = () => { try { return { p: 0, w: 0, list: [], ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return { p: 0, w: 0, list: [] }; } };
function remember(room, v, g) {
  const id = room.code + '.' + g.no, r = record();
  if (g.t == null || r.list.some(x => x.id === id)) return false;
  const won = g.winner === g.t, them = v.players.filter(p => v.who.sides[p.id] === 1 - g.t).map(p => p.name).slice(0, 4);
  localStorage.setItem(KEY, JSON.stringify({ p: r.p + 1, w: r.w + (won ? 1 : 0), list: [{ id, at: Date.now(), them, us: g.score[g.t], th: g.score[1 - g.t], won }, ...r.list].slice(0, 30) }));
  return true;
}
export function recordHTML(max = 5) {
  const r = record();
  if (!r.p) return '';
  return `<section class="w-rec"><div class="panel-h"><h2>سجلك</h2><span class="hint">${ar(r.p)} ماتش · ${ar(r.w)} فوز</span></div>
    <ul>${r.list.slice(0, max).map(x => `<li class="${x.won ? 'won' : ''}">${icon(x.won ? 'trophy' : 'x')}<span dir="auto">ضد ${esc(x.them.join('، '))}</span><b dir="rtl">${ar(x.us)} - ${ar(x.th)}</b></li>`).join('')}</ul></section>`;
}

// ---------- its own page (#/who) ----------
export function whoPage(app) {
  app.view.innerHTML = `<div class="who-page">
      <a class="crumb" href="#/games">${icon('back')}كل الألعاب</a>
      <section class="who-hero"><div class="who-wall" id="whoWall" aria-hidden="true">${'<i></i>'.repeat(16)}</div><h1>${WHO_NAME}</h1><p>كل فريق يختار لاعب سري. اسأل، اشطب، وخمّن قبلهم.</p></section>
      <div class="who-start">${Object.entries(PLAY).map(([k, x]) => `<button type="button" class="who-go" data-play="${k}">${icon(x.ic)}<span><b>${x.name}</b><small>${x.text}</small></span>${icon('next')}</button>`).join('')}</div>
      <form class="join-row who-join" id="joinForm"><label class="sr" for="joinCode">رمز الغرفة</label><input id="joinCode" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="عندك رمز؟"><button class="btn btn-ghost" type="submit">دخول</button></form>
      ${recordHTML()}
    </div>`;
  app.view.querySelectorAll('[data-play]').forEach(b => b.addEventListener('click', () => app.startRoom({ who: { play: b.dataset.play } })));
  $('#joinForm').addEventListener('submit', e => { e.preventDefault(); const c = $('#joinCode').value.trim().toUpperCase(); if (/^[A-Z2-9]{5}$/.test(c)) location.hash = '#/r/' + c; else toast('الرمز 5 حروف وأرقام، مثل K7PQ2'); });
  loadWho().then(D => { const w = $('#whoWall'); if (w) w.innerHTML = [...D.players].sort((a, b) => b.f - a.f).slice(0, 16).map((p, i) => `<i class="${[1, 4, 6, 9, 11, 12, 15].includes(i) ? 'x' : ''}">${pic(p)}</i>`).join(''); }).catch(() => { });
}

// ---------- the lobby ----------
const teamPlayers = (v, t) => v.players.filter(p => v.who.sides[p.id] === t);
let more = false;
export function whoLobby(v, ui) {
  const s = v.who.set, host = ui.host, on = [0, 1].map(t => teamPlayers(v, t).filter(p => p.online).length), ok = on[0] > 0 && on[1] > 0, me = v.who.sides[v.me];
  const seg = (name, key, list) => `<div class="setup-row"><span class="setup-l">${name}</span><div class="seg seg-sm" role="group" aria-label="${name}">${list.map(([val, text]) => `<button type="button" data-who="${key}" data-val="${val}" aria-pressed="${s[key] === val}">${text}</button>`).join('')}</div></div>`;
  const team = t => `<section class="who-team t${t}"><h3>الفريق ${t ? 'الثاني' : 'الأول'}</h3>
      ${teamPlayers(v, t).map(p => `<div class="wt-p ${p.online ? '' : 'off'}">${ui.avatar(p.name, p.color)}<span dir="auto">${esc(p.name)}</span>${host && !ui.group && p.id !== v.me ? `<button type="button" class="wt-x" data-kick="${esc(p.id)}" aria-label="إخراج ${esc(p.name)}">${icon('x')}</button>` : ''}</div>`).join('') || '<p class="wt-none">بانتظار لاعب</p>'}
      ${me !== t ? `<button type="button" class="wt-join" data-side="${t}">انضم هنا</button>` : ''}</section>`;
  // one strong button at a time: first the invitation, then the start
  return `${ui.banner}<div class="wl">
    <header class="wl-h"><h1>${WHO_NAME}</h1>${host ? '<button type="button" class="wl-swap" data-kind="quiz">غيّر اللعبة</button>' : ''}</header>
    ${ui.group ? `<section class="wl-card">${ui.group}</section>` : `<section class="wl-card wl-invite"><div class="wl-code"><span><small>رمز الغرفة</small><b dir="ltr">${ui.code}</b></span><button type="button" id="copyCode" aria-label="نسخ الرمز">${icon('copy')}</button><button type="button" id="discordBtn" aria-label="دعوة ديسكورد">${icon('chat')}</button></div>
      <button class="btn ${ok ? 'btn-ghost' : 'btn-primary'}" id="copyLink" type="button">${icon('link')}نسخ رابط الدعوة</button></section>`}
    <section class="wl-card who-teams">${team(0)}<i class="wt-vs" aria-hidden="true">ضد</i>${team(1)}</section>
    ${host ? `<section class="wl-card w-setup" aria-label="إعدادات اللعبة">
      <div class="seg who-plays" role="group" aria-label="طريقة اللعب">${Object.entries(PLAY).map(([k, x]) => `<button type="button" data-who="play" data-val="${k}" aria-pressed="${s.play === k}">${icon(x.ic)}<b>${x.name}</b></button>`).join('')}</div>
      <p class="wl-how">${PLAY[s.play].text}</p>
      ${seg('عدد الجولات', 'rounds', ROUNDS.map(n => [n, ar(n)]))}
      <details id="whoMore" ${more ? 'open' : ''}><summary><span class="setup-l">خيارات أكثر</span></summary>
        ${seg('اللاعبين', 'level', [['top', 'الأشهر'], ['all', 'الكل']])}
        ${seg('حجم اللوحة', 'size', SIZES.map(n => [n, ar(n)]))}
        ${seg('الأسئلة', 'fresh', [[true, 'ما تتكرر'], [false, 'تتكرر']])}
      </details></section>` : `<p class="wl-sum">${icon(PLAY[s.play].ic)}${PLAY[s.play].name} · ${s.rounds === 1 ? 'جولة وحدة' : s.rounds === 3 ? '3 جولات' : `${ar(s.rounds)} جولات`}</p>`}
    <div class="wl-go">${host ? `<button class="btn btn-primary" id="kickoffBtn" ${ok ? '' : 'disabled'}>${ok ? 'ابدأ الماتش' : 'بانتظار لاعب ثاني'}</button>`
      : `<div class="wait">${icon('ball', 'ic spin')}بانتظار ${esc(v.players.find(p => p.id === v.hostId)?.name || 'المضيف')} يبدأ</div>`}</div>
    ${ui.bottom}</div>`;
}
export function bindLobby(room, view) {
  view.querySelectorAll('[data-who]').forEach(b => b.addEventListener('click', () => { const x = b.dataset.val; room.setWho({ [b.dataset.who]: x === 'true' ? true : x === 'false' ? false : x }); }));
  view.querySelectorAll('[data-side]').forEach(b => b.addEventListener('click', () => room.act({ type: 'side', t: +b.dataset.side })));
  $('#whoMore')?.addEventListener('toggle', e => { more = e.target.open; });
}

// ---------- a player's card ----------
export function cardHTML(p, D) {
  const age = ageOf(p, Date.now()), c = D.countries[p.c], born = p.b.length > 4 ? new Date(p.b + 'T12:00:00Z').toLocaleDateString('ar-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : p.b;
  const row = (k, x) => `<div><dt>${k}</dt><dd>${x}</dd></div>`, chips = l => `<ul class="wi-chips">${l.map(x => `<li>${x}</li>`).join('')}</ul>`;
  const crest = id => (D.clubs[id].l ? `<img src="${esc(small(D.clubs[id].l, 64))}" alt="" loading="lazy" referrerpolicy="no-referrer">` : icon('crest'));
  const years = (a, b) => (a ? (b && b !== a ? `${a}–${b}` : String(a)) : b ? `–${b}` : '');
  return `<div class="wi-head">${pic(p)}<div><b dir="ltr">${esc(p.n)}</b><small>${esc(p.a)}</small></div></div>
    <dl class="wi-big">${row('العمر', age == null ? `توفى ${p.d}` : ar(age))}${row('الطول', `${p.h} سم`)}${row('المركز', posText(p))}</dl>
    <dl class="wi-facts">
      ${row('المنتخب', `${c.l ? `<img src="${esc(small(c.l, 48))}" alt="" referrerpolicy="no-referrer">` : ''}${esc(c.a)}`)}
      ${p.nt?.[0] ? row('ويا المنتخب', `${ar(p.nt[0])} مباراة${p.nt[1] ? `، ${ar(p.nt[1])} هدف` : ''}`) : ''}
      ${row('المواليد', born)}
      ${row('ولد في', esc(p.pl[0]))}
    </dl>
    <h4>الدوريات</h4>${chips(p.lg.map(l => LEAGUES.find(x => x.id === l)?.ar).filter(Boolean))}
    ${p.t.length || p.wc.length ? `<h4>الإنجازات</h4>${chips([...TITLES.filter(t => p.t.includes(t.id)).map(t => t.ar), ...(p.wc.length ? [`لعب كأس العالم: ${p.wc.join('، ')}`] : [])])}` : ''}
    <h4>المسيرة</h4><ol class="wi-path">${p.st.map(([id, a, b, m, g]) => `<li>${crest(id)}<b dir="ltr">${esc(clubName(D, id))}</b><small><bdi dir="ltr">${years(a, b)}</bdi>${m ? ` · ${ar(m)} مباراة${g ? `، ${ar(g)} هدف` : ''}` : ''}</small></li>`).join('')}</ol>
    <p class="credit">الصورة: <a href="${esc(p.cr[2])}" target="_blank" rel="noopener">${esc(p.cr[0])}</a> (${esc(p.cr[1])})</p>`;
}

// ---------- the board ----------
let ui = null; // what this phone has open: { key, guessing, tab, qs, info, logN }
const names = (v, t) => { const l = teamPlayers(v, t).map(p => p.name); return `<bdi>${esc(l.slice(0, 2).join(' و'))}${l.length > 2 ? ` +${l.length - 2}` : ''}</bdi>`; };
const put = (sel, html) => { const el = $(sel); if (el && el.__h !== html) { el.__h = html; el.innerHTML = html; return true; } return false; };
const P = (g, D, i) => D.by.get(g.board[i]);

export function drawWho(room, view, D, { host, menu, banner }) {
  const v = room.view, g = v.who.game, key = room.code + g.no + ':' + g.round;
  const act = a => room.act({ round: g.round, ...a });
  if (ui?.key !== key || !$('#who')) {
    ui = { key, guessing: false, tab: ui?.tab || 'lg', qs: false, info: false, logN: ui?.key === key ? ui.logN : g.logN, stage: ui?.key === key ? ui.stage : '' };
    view.innerHTML = `<div class="whog" id="who"><header class="w-top" id="wTop"></header><div class="timebar" aria-hidden="true"><i id="timebar"></i></div><div id="wBanner"></div>
      <aside class="w-panel w-qs" id="wQs" aria-label="الأسئلة"><div class="wp-h"><b>الأسئلة</b><span id="wBack"></span><button type="button" data-close aria-label="إغلاق">${icon('x')}</button></div><div class="wq-tabs" id="wTabs"></div><div class="wq-list" id="wList"></div></aside>
      <div class="w-board s${g.board.length}" id="wBoard" role="group" aria-label="لوحة اللاعبين">${g.board.map((id, i) => { const p = D.by.get(id); return `<button type="button" class="wc" data-i="${i}" aria-label="${esc(p.n)}">${pic(p)}<span dir="ltr" class="${lastName(p.n).length > 12 ? 'xl' : lastName(p.n).length > 9 ? 'l' : ''}">${esc(lastName(p.n))}</span></button>`; }).join('')}</div>
      <aside class="w-panel w-info" id="wInfo" aria-label="لاعبي السري"><div class="wp-h"><b>لاعبك السري</b><button type="button" data-close aria-label="إغلاق">${icon('x')}</button></div><div id="wCard"></div></aside>
      <div class="w-act" id="wAct"></div><div id="wSnack"></div><div id="wOver"></div></div>`;
    bind(room, D, menu);
  }
  const talk = g.set.play === 'talk', my = g.my || { out: [], asked: [], spent: [], tries: 0 }, t = g.t ?? 0, myTurn = g.stage === 'ask' && g.turn === g.t;
  const can = g.my && (g.stage === 'talk' || myTurn);
  if (!can) ui.guessing = false;
  if (!(can || g.stage === 'answer') || g.stage === 'told') ui.qs = false;
  put('#wBanner', banner + (g.wait ? `<div class="status-line warn" role="status">${icon('wifi')}بانتظار الفريق الثاني يرجع</div>` : ''));
  const side = (n, on) => `<span class="wt-side ${n === t ? '' : 'them'} ${on ? 'now' : ''}"><b>${names(v, n)}</b><em>باقي ${ar(g.left[n])}</em></span>`;
  put('#wTop', `<button type="button" id="wMenu" aria-label="القائمة">${icon('more')}</button>
    ${side(t, myTurn || (g.stage === 'answer' && g.cur.t === t))}
    <strong dir="rtl" aria-label="النتيجة">${ar(g.score[t])} - ${ar(g.score[1 - t])}${g.set.rounds > 1 ? `<small>جولة ${ar(g.round)}</small>` : ''}</strong>
    ${side(1 - t, !talk && ((g.stage === 'ask' && !myTurn) || (g.stage === 'answer' && g.cur.t !== t)))}`);
  // the players: crossed out, my secret one, the one a teammate wants
  const wants = new Set(Object.values(my.votes?.by || {}).filter(x => /^[sg]:/.test(x)).map(x => +x.slice(2)));
  $('#wBoard').querySelectorAll('.wc').forEach((b, i) => {
    b.classList.toggle('x', my.out.includes(i)); b.classList.toggle('want', wants.has(i));
    b.setAttribute('aria-pressed', my.out.includes(i));
  });
  $('#who').className = `whog st-${g.stage} ${talk ? 'talk' : 'phone'} ${ui.guessing ? 'guessing' : ''} ${ui.qs ? 'qs-open' : ''} ${ui.info ? 'info-open' : ''}`;
  put('#wCard', my.secret != null ? cardHTML(P(g, D, my.secret), D) : `<p class="wi-none">${icon('user', 'ic big')}تختار لاعبك السري، وتطلع معلوماته كلها هنا</p>`);
  drawQuestions(g, D, my, talk, myTurn);
  put('#wAct', actHTML(v, g, D, my, talk, myTurn));
  // after a yes or no: how many fell, and a way back
  if (ui.before != null && my.undo && my.out.length !== ui.before) { ui.snack = { n: my.out.length - ui.before, until: Date.now() + 5000 }; ui.before = null; setTimeout(() => { if ($('#wSnack')) put('#wSnack', ''); }, 5000); }
  if (!my.undo) ui.snack = null;
  put('#wBack', my.undo ? '<button type="button" data-undo>تراجع</button>' : '');
  put('#wSnack', ui.snack && ui.snack.until > Date.now() ? `<p>انشطب ${ar(ui.snack.n)}</p><button type="button" id="wUndo" data-undo>تراجع</button>` : '');
  put('#wOver', g.stage === 'over' ? `<div class="w-over"><div>${resultHTML(v, g, D)}<p class="hint">${icon('clock')}الجولة الجاية بعد <b id="wNext"></b></p>${host ? `<button type="button" class="btn btn-primary" id="wSkip">${icon('skip')}الجولة الجاية</button>` : ''}</div></div>` : '');
  news(v, g, D, talk);
}

// what just happened: a sound, and a word about the other team's guess
function news(v, g, D, talk) {
  if (g.stage !== ui.stage) {
    if (g.stage === 'over') { play(g.won === g.t ? 'goal' : 'miss'); if (g.won === g.t) confetti(); }
    else if (g.stage === 'pick' || g.stage === 'talk') play('start');
    else if (g.stage === 'told') play(g.cur.g != null ? 'miss' : 'up');
    else if (g.stage === 'answer' || (g.stage === 'ask' && g.turn === g.t)) { play('help'); if (g.stage === 'answer' ? g.cur.t !== g.t : true) navigator.vibrate?.(40); }
    ui.stage = g.stage;
  }
  if (g.logN > ui.logN) {
    const l = g.log.at(-1);
    if (talk && l.g != null && !l.a) { play('miss'); toast(l.t === g.t ? `مو ${P(g, D, l.g).n}. باقي لكم محاولة` : `الخصم خمّن ${P(g, D, l.g).n} وطلع غلط`); }
    ui.logN = g.logN;
  }
}

function drawQuestions(g, D, my, talk, myTurn) {
  const now = Date.now(), left = g.board.map((id, i) => i).filter(i => !my.out.includes(i)), all = g.qs.map(q => [q, wording(q, D)]).filter(x => x[1]);
  put('#wTabs', GROUPS.filter(([k]) => all.some(([, w]) => w[0] === k)).map(([k, n]) => `<button type="button" data-tab="${k}" aria-pressed="${ui.tab === k}">${n}</button>`).join(''));
  const wants = Object.values(my.votes?.by || {}).filter(x => x.startsWith('q:')).map(x => x.slice(2));
  put('#wList', (talk ? '' : `<button type="button" class="wq voice" id="wVoice" ${myTurn ? '' : 'disabled'}>${icon('chat')}<span>سؤال من عندك، اسأله بصوتك</span></button>`) + all.filter(([, w]) => w[0] === ui.tab).map(([q, w]) => {
    const yes = left.filter(i => holds(q, P(g, D, i), D, now)).length, asked = my.asked.includes(q), spent = my.spent.includes(q), dead = !yes || yes === left.length;
    const why = asked ? 'سألتوه' : spent ? 'سألتوه بجولة قبل' : dead ? 'ما يفرق هسه' : '';
    if (talk) return `<div class="wq two ${why && !spent ? 'off' : ''}"><span>${w[1]}${why ? `<small>${why}</small>` : ''}</span><button type="button" data-f="${q}" data-v="1" ${asked || dead ? 'disabled' : ''}>نعم</button><button type="button" data-f="${q}" data-v="0" ${asked || dead ? 'disabled' : ''}>لا</button></div>`;
    return `<button type="button" class="wq ${wants.includes(q) ? 'want' : ''}" data-q="${q}" ${why || !myTurn ? 'disabled' : ''}><span>${w[1]}</span>${why ? `<small>${why}</small>` : ''}</button>`;
  }).join(''));
}

const askedText = (g, D) => (g.cur.q === 'voice' ? 'سؤال بالصوت' : wording(g.cur.q, D)[1]);
function actHTML(v, g, D, my, talk, myTurn) {
  if (!g.my) return '';
  const secret = my.secret != null ? P(g, D, my.secret) : null, team = teamPlayers(v, g.t).filter(p => p.online);
  const mine = secret ? `<button type="button" class="wa-me" id="wMe" aria-label="لاعبي: ${esc(secret.n)}">${pic(secret)}<small>لاعبي</small></button>` : '';
  const say = (a, b = '') => `<p class="wa-say"><b>${a}</b>${b ? `<small>${b}</small>` : ''}</p>`;
  // a team of two or more: what each one wants, and one tap to agree
  const by = Object.entries(my.votes?.by || {}), sum = new Map();
  for (const [id, x] of by) sum.set(x, [...(sum.get(x) || []), id]);
  const label = x => (x === 'v' ? 'سؤال بصوتكم' : x.startsWith('q:') ? wording(x.slice(2), D)[1] : `${x[0] === 'g' ? 'نخمّن ' : ''}<bdi dir="ltr">${esc(P(g, D, +x.slice(2)).n)}</bdi>`);
  const votes = team.length > 1 && by.length ? `<div class="wa-votes">${[...sum].map(([x, ids]) => `<button type="button" data-agree="${esc(x)}" ${ids.includes(v.me) ? 'disabled' : ''}><span>${label(x)}</span><small>${ids.length} من ${team.length}</small><b>${ids.includes(v.me) ? icon('check') : 'موافق'}</b></button>`).join('')}</div>` : '';
  const guessBtn = `<button type="button" class="btn btn-ghost wa-guess" id="wGuess" aria-pressed="${ui.guessing}">${ui.guessing ? 'إلغاء' : 'خمّن'}</button>`;
  if (g.stage === 'pick') return my.secret != null ? mine + say('تم', 'بانتظار الخصم يختار لاعبه') : votes || say('اختر لاعبك السري', 'اضغط على أي لاعب تشوف معلوماته');
  if (g.stage === 'told') return `<div class="wa-told ${g.cur.a ? 'yes' : 'no'}"><b>${g.cur.g != null ? 'مو هو' : g.cur.a ? 'نعم' : 'لا'}</b><p>${g.cur.g != null ? `<bdi dir="ltr">${esc(P(g, D, g.cur.g).n)}</bdi>` : askedText(g, D)}<small>${g.cur.q === 'voice' ? (g.cur.t === g.t ? 'اشطب اللي ما ينطبق عليهم' : '') : g.cur.t === g.t ? `انشطب ${ar(g.cur.n)}` : `انشطب عندهم ${ar(g.cur.n)}`}</small></p></div>`;
  if (g.stage === 'answer') {
    if (g.cur.t === g.t) return say(askedText(g, D), g.cur.q === 'voice' ? 'اسألوهم بالصوت، وهم يضغطون الجواب' : 'بانتظار جوابهم');
    return `${mine}<div class="wa-q"><p>${g.cur.q === 'voice' ? 'يسألونكم بالصوت' : askedText(g, D)}${g.cur.slip ? '<small class="bad">راجع معلومات لاعبك</small>' : ''}</p><div><button type="button" class="btn yes" data-say="1">نعم</button><button type="button" class="btn no" data-say="0">لا</button></div></div>`;
  }
  if (ui.guessing) return say('مين لاعبهم؟', 'اضغط عليه') + guessBtn;
  if (g.stage === 'talk') return `${mine}${votes || `<button type="button" class="btn btn-primary wa-ask" id="wAsk">الأسئلة</button>`}${guessBtn}`;
  if (myTurn) return `${mine}${votes || `<button type="button" class="btn btn-primary wa-ask" id="wAsk">اسأل</button><b class="wa-turn">دوركم: اختاروا سؤال</b>`}${guessBtn}`;
  return mine + say('دور الخصم', 'يختار سؤال');
}

function resultHTML(v, g, D) {
  const mine = g.t ?? 0, card = t => { const p = P(g, D, g.secrets[t]); return `<figure class="${g.won === t ? 'won' : ''}">${pic(p)}<figcaption><small>${t === mine ? 'لاعبكم' : 'لاعبهم'}</small><b dir="ltr">${esc(p.n)}</b></figcaption></figure>`; };
  return `<h2>${icon('trophy')}${g.won === g.t ? 'الجولة لكم' : `الجولة لـ${names(v, g.won)}`}</h2><p class="hint">${g.why === 'tries' ? 'محاولتين غلط من الفريق الثاني' : 'عرفوا اللاعب السري'}</p>
    <div class="w-two">${card(mine)}${card(1 - mine)}</div><p class="w-score" dir="rtl">${ar(g.score[mine])} - ${ar(g.score[1 - mine])}</p>`;
}
export function whoEnd(room, D, { host, banner, league, leave }) {
  const v = room.view, g = v.who.game;
  const first = remember(room, v, g);
  return { first, won: g.winner === g.t, html: `${banner}<div class="w-end"><h1>${g.winner === g.t ? 'فزتوا بالماتش' : `فاز ${names(v, g.winner)}`}</h1>${resultHTML(v, g, D)}
    ${host ? `<button class="btn btn-green" id="rematchBtn">${icon('again')}إعادة الماتش</button><button class="btn btn-ghost" id="toLobby">${icon('edit')}غيّر الفرق أو الإعدادات</button>` : `<div class="wait">${icon('ball', 'ic spin')}بانتظار المضيف يعيد الماتش</div>`}
    ${recordHTML()}${league}
    <details class="w-credits"><summary>حقوق الصور</summary>${g.board.map(id => D.by.get(id)).map(p => `<a href="${esc(p.cr[2])}" target="_blank" rel="noopener"><bdi dir="ltr">${esc(p.n)}: ${esc(p.cr[0])} (${esc(p.cr[1])})</bdi></a>`).join('')}</details>${leave}</div>` };
}

function bind(room, D, menu) {
  const root = $('#who'), G = () => room.view.who.game, act = a => { play('tap'); room.act({ round: G().round, ...a }); }, redraw = () => room.emit('view', room.view, true);
  root.addEventListener('click', e => {
    const b = e.target.closest('button'), g = G();
    if (e.target.id === 'who' || !b || b.disabled) return;
    const d = b.dataset;
    if (d.i != null) return tapPlayer(+d.i);
    if (d.close != null) { ui.qs = ui.info = false; return redraw(); }
    if (d.tab) { ui.tab = d.tab; $('#wList').scrollTop = 0; return redraw(); }
    if (d.q) { ui.qs = false; act({ type: 'ask', q: d.q }); return redraw(); }
    if (d.f) { ui.qs = false; ui.before = g.my.out.length; act({ type: 'filter', q: d.f, v: d.v === '1' }); return redraw(); }
    if (d.say) return act({ type: 'say', v: d.say === '1' });
    if (d.agree) { const x = d.agree; return act(x === 'v' ? { type: 'voice' } : x[0] === 'q' ? { type: 'ask', q: x.slice(2) } : { type: x[0] === 's' ? 'pick' : 'guess', i: +x.slice(2) }); }
    if (b.id === 'wVoice') { ui.qs = false; act({ type: 'voice' }); return redraw(); }
    if (b.id === 'wAsk') { ui.qs = !ui.qs; ui.info = false; return redraw(); }
    if (b.id === 'wMe') { ui.info = !ui.info; ui.qs = false; return redraw(); }
    if (b.id === 'wGuess') { ui.guessing = !ui.guessing; return redraw(); }
    if (d.undo != null) { ui.qs = false; ui.snack = null; act({ type: 'undo' }); return redraw(); }
    if (b.id === 'wSkip') return room.skip();
    if (b.id === 'wMenu') return menu();
  });
  function tapPlayer(i) {
    const g = G(), p = P(g, D, i);
    if (!g.my) return;
    if (g.stage === 'pick') {
      if (g.my.secret != null) return;
      sheet(`<div class="w-pick">${cardHTML(p, D)}</div><button class="btn btn-primary w-pick-go" type="button" id="pickHim">${icon('check')}هذا لاعبي السري</button>`, { onOpen(el, close) { el.querySelector('#pickHim').addEventListener('click', () => { close(); act({ type: 'pick', i }); }); } });
      return;
    }
    if (ui.guessing) {
      if (g.my.out.includes(i)) return toast('هذا مشطوب. رجّعه أول');
      const last = g.set.play === 'talk' && g.my.tries === TRIES - 1;
      sheet(`<div class="w-sure">${pic(p)}<h2 dir="ltr">${esc(p.n)}</h2><p class="hint">${g.set.play === 'talk' ? (last ? 'آخر محاولة: إذا غلط تروح الجولة للخصم' : 'عندكم محاولتين بالجولة') : 'إذا غلط يروح الدور للخصم'}</p></div><button class="btn btn-primary" type="button" id="sureGo">${icon('star')}إي، هو</button>`, { onOpen(el, close) { el.querySelector('#sureGo').addEventListener('click', () => { close(); ui.guessing = false; act({ type: 'guess', i }); redraw(); }); } });
      return;
    }
    if (g.stage === 'over') return;
    const on = !g.my.out.includes(i);
    root.querySelector(`[data-i="${i}"]`).classList.toggle('x', on);
    act({ type: 'drop', i, on });
  }
}
// the clock on the bar and to the next round
export function whoClock(v, now) {
  const g = v.who?.game, bar = $('#timebar');
  if (!g) return;
  if (bar) { bar.parentElement.hidden = !g.endsAt; bar.style.transform = `scaleX(${g.wait ? 1 : Math.min(1, Math.max(0, g.endsAt - now) / Math.max(1, g.endsAt - g.stageStart))})`; }
  const n = $('#wNext'); if (n) n.textContent = Math.max(0, Math.ceil((g.endsAt - now) / 1000));
}
