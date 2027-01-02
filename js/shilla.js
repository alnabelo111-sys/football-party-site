// "شلّتك": a group of friends with one link for good (#/s/<code>). Its page: who is ahead this week, last week's champion,
// who beat whom, and the door to the room that is always there. The server is rooms/group.js.
// A phone is known to it by the same id and key as in the league (js/league.js).
import { $, esc, ar, icon, toast, sheet, copy, loading, emptyBox, currentRoute } from './ui.js';
import { NICK_MSG, cleanNick } from './nick.js';
import { leagueMe, keepLeagueMe } from './league.js';
import { GROUPS_AT } from './net.js';
import { play } from './sfx.js';

const KEY = 'mtch.groups';
export const shillaOn = () => !!GROUPS_AT;
export const validGroup = c => /^[A-Z2-9]{6}$/.test(c || '');
export const myGroups = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
const keepGroups = l => { try { localStorage.setItem(KEY, JSON.stringify(l.slice(0, 12))); } catch { } };
const remember = (code, name) => keepGroups([{ code, name }, ...myGroups().filter(g => g.code !== code)]);
export const forgetGroup = code => keepGroups(myGroups().filter(g => g.code !== code));
// the key that opens the group's room, if this phone is a member
export const groupPass = code => { const me = leagueMe(); return me && myGroups().some(g => g.code === code) ? { id: me.id, key: me.key } : null; };
export const groupLink = code => location.origin + '/#/s/' + code;

async function call(path, body) {
  let r; try { r = await fetch(`${GROUPS_AT}/s/${path}`, { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout?.(12000) }); } catch { throw new Error('net'); }
  const x = await r.json().catch(() => ({}));
  if (r.ok) return x;
  throw new Error(x.error || 'net');
}
const SAY = { net: 'ما وصلنا للسيرفر. جرّب بعد شوي.', limit: 'السيرفر وصل حده اليوم. جرّب باچر.', slow: 'صار دخول كثير من نفس الشبكة. جرّب باچر.', name: NICK_MSG.bad, gname: 'الاسم من حرفين إلى 24 حرف، وبدون روابط', full: 'الشلة مليانة: 20 واحد', out: 'صاحب الشلة أخرجك منها', gone: 'هاي الشلة ما موجودة' };
const say = e => toast(SAY[e.message] || SAY.net);
const pass = () => { const me = leagueMe(); return me ? { id: me.id, key: me.key } : {}; };
// with this phone's place in the league; a place the server has forgotten is made again
async function asMe(app, path, body) {
  const send = () => call(path, { ...pass(), nick: app.profile?.name, ...body });
  let r; try { r = await send(); } catch (e) { if (e.message !== 'who') throw e; keepLeagueMe(null); r = await send(); }
  if (r.you && r.you.id !== leagueMe()?.id) keepLeagueMe(r.you);
  return r;
}
// before the name is deleted from the league: out of every group too
export async function leaveGroups() { for (const g of myGroups()) { await call(g.code.toLowerCase() + '/leave', pass()).catch(e => { if (!['who', 'gone'].includes(e.message)) throw e; }); forgetGroup(g.code); } }

// ---------- a new one ----------
export function shillaCard() {
  if (!shillaOn()) return '';
  const l = myGroups();
  return `<section class="sq-mine" aria-labelledby="sqH"><h1 id="sqH">شلّتك</h1>
      ${l.map(g => `<a class="sq-row" href="#/s/${g.code}">${icon('trophy')}<b dir="auto">${esc(g.name)}</b>${icon('next')}</a>`).join('')}
      <button class="btn ${l.length ? 'btn-line' : ''}" id="newShilla" type="button">${icon('plus')}${l.length ? 'شلة جديدة' : 'سوّي شلّتك'}</button></section>`;
}
const nameForm = (title, cta, value = '') => `<h2>${title}</h2><form id="sqForm" novalidate><div class="field"><label for="sqName">اسم الشلة</label>
    <input id="sqName" maxlength="24" autocomplete="off" required value="${esc(value)}" placeholder="مثلاً: شباب المنطقة"><small class="field-note" id="sqNote" role="alert"></small></div>
    <button class="btn btn-primary" type="submit">${icon('check')}${cta}</button></form>`;
function askName(title, cta, value, send) {
  sheet(nameForm(title, cta, value), {
    onOpen(el, close) {
      const inp = el.querySelector('#sqName'), note = el.querySelector('#sqNote'), b = el.querySelector('button');
      el.querySelector('#sqForm').addEventListener('submit', async e => {
        e.preventDefault(); if (b.disabled) return;
        const n = cleanNick(inp.value, 24);
        if (!n.ok) { note.textContent = SAY.gname; note.classList.add('bad'); inp.focus(); return; }
        b.disabled = true;
        try { await send(n.name); close(); } catch (err) { note.textContent = SAY[err.message] || SAY.net; note.classList.add('bad'); b.disabled = false; }
      });
      setTimeout(() => inp.focus(), 50);
    },
  });
}
export function bindShillaCard(app) {
  $('#newShilla')?.addEventListener('click', async () => {
    if (!app.profile) await app.askProfile({ title: 'اسمك بالشلة', cta: 'التالي' });
    askName('سوّي شلّتك', 'سوّيها', '', async name => { const r = await asMe(app, 'new', { name }); remember(r.code, name); play('goal'); location.hash = '#/s/' + r.code; });
  });
}

// ---------- its page ----------
const ptsText = n => (n === 1 ? 'نقطة' : n === 2 ? 'نقطتين' : n >= 3 && n <= 10 ? `${ar(n)} نقاط` : `${ar(n)} نقطة`);
const leftText = ms => { const h = Math.ceil(ms / 36e5), d = Math.ceil(h / 24); return h <= 1 ? 'آخر ساعة' : h <= 24 ? `باقي ${h === 2 ? 'ساعتين' : h <= 10 ? `${ar(h)} ساعات` : `${ar(h)} ساعة`}` : `باقي ${d === 2 ? 'يومين' : `${ar(d)} أيام`}`; };
const weekText = day => new Date(day + 'T12:00:00Z').toLocaleDateString('ar-u-nu-latn', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const join = l => l.length < 3 ? l.join(' و') : `${l.slice(0, -1).join('، ')} و${l.at(-1)}`;
const against = (g, a, b) => { const d = g.duo[a < b ? a + '|' + b : b + '|' + a]; return d ? (a < b ? d : [d[1], d[0], d[2]]) : null; };
const duoRows = (g, id, mine) => g.rows.filter(r => r.id !== id).map(r => [r, against(g, id, r.id)]).filter(([, d]) => d).sort((x, y) => (y[1][0] + y[1][1]) - (x[1][0] + x[1][1]))
  .map(([r, d]) => `<li><span class="${d[0] > d[1] ? 'up' : ''}" dir="auto">${mine}</span><b class="${d[0] > d[1] ? 'up' : ''}">${ar(d[0])}</b><b class="${d[1] > d[0] ? 'up' : ''}">${ar(d[1])}</b><span class="${d[1] > d[0] ? 'up' : ''}" dir="auto">${esc(r.name)}</span></li>`).join('');
// place, name, points; the same numbers for the same points, none before the first point
function rowsHTML(rows, me, tap) {
  let place = 0, last = null;
  return rows.map((r, i) => {
    if (r.pts !== last) { place = i + 1; last = r.pts; }
    const in_ = `<i>${r.pts ? ar(place) : '-'}</i><b dir="auto">${esc(r.name)}</b>${r.on ? '<em class="sq-on">بالغرفة</em>' : ''}<span>${ar(r.pts)}</span>`;
    return `<li class="${r.id === me ? 'me' : ''} ${r.pts && place <= 3 ? 'top' + place : ''}">${tap ? `<button type="button" data-man="${esc(r.id)}">${in_}</button>` : in_}</li>`;
  }).join('');
}
// the table in the group's room, after a game
export const roomTable = (grp, me, code) => `<div class="section-h"><h3>ترتيب الشلة هالأسبوع</h3></div><ol class="pr-table sq-table">${rowsHTML(grp.rows.map(([id, name, pts]) => ({ id, name, pts })), me)}</ol><a class="btn btn-ghost" style="margin-top:10px" href="#/s/${code}">${icon('trophy')}صفحة الشلة</a>`;

let tick = 0;
export async function shillaScreen(app, arg) {
  const code = String(arg || '').toUpperCase(), here = currentRoute(), path = code.toLowerCase(), open = () => currentRoute() === here;
  if (!shillaOn() || !validGroup(code)) { location.replace('#/friends'); return; }
  app.view.innerHTML = `<div class="sq">${loading()}</div>`;
  const box = app.view.firstElementChild, mine = ++tick;
  const load = async quiet => {
    let g; try { g = await call(path + '/get', { ...pass(), nick: app.profile?.name }); } catch (e) {
      if (!open() || mine !== tick || quiet) return;
      if (e.message === 'gone') forgetGroup(code);
      box.innerHTML = emptyBox(e.message === 'gone' ? 'info' : 'wifi', SAY[e.message] || SAY.net) + `<div class="stack"><button class="btn btn-primary" type="button" id="sqAgain">${icon('again')}حاول مرة ثانية</button><a class="btn btn-ghost" href="#/friends">${icon('back')}مع أصحابك</a></div>`;
      $('#sqAgain').addEventListener('click', () => shillaScreen(app, arg)); return;
    }
    if (open() && mine === tick && !(quiet && document.querySelector('.sheet-backdrop'))) show(g);
  };
  function show(g) {
    if (!g.member) { forgetGroup(code); return door(g); }
    remember(code, g.name);
    const alone = g.rows.length < 2, on = g.rows.filter(r => r.on && r.id !== g.me).map(r => esc(r.name)), champ = g.champs[0]?.week === g.last ? g.champs[0] : null, old = g.champs.filter(c => c !== champ), duo = duoRows(g, g.me, 'أنت');
    const invite = `<button class="btn ${alone ? 'sq-main' : 'sq-side'}" id="sqInvite" type="button">${icon('link')}${alone ? 'انسخ الرابط لأصحابك' : 'ادعُ صاحب'}</button>`;
    box.innerHTML = `<section class="sq-card"><header><h1 dir="auto">${esc(g.name)}</h1><button class="icon-btn" id="sqMore" type="button" aria-label="خيارات الشلة">${icon('edit')}</button></header>
        ${champ ? `<p class="sq-champ">${icon('trophy')}<span><small>بطل الأسبوع الماضي</small><b dir="auto">${esc(join(champ.names))}</b></span></p>` : ''}
        ${alone ? invite : `<a class="btn sq-main" href="#/r/${code}">${icon('play')}<span>العبوا الحين${on.length ? `<small>${join(on.slice(0, 4))} بالغرفة</small>` : ''}</span></a>`}
        <div class="sq-two">${alone ? `<a class="btn sq-side" href="#/r/${code}">${icon('play')}افتح الغرفة</a>` : invite}<a class="btn sq-side" href="#/predict">${icon('calendar')}توقع النتائج</a></div></section>
      <section><div class="panel-h"><h2>هالأسبوع</h2><span class="more sq-left">${leftText(g.left)}</span></div><ol class="pr-table sq-table">${rowsHTML(g.rows, g.me, true)}</ol></section>
      ${duo ? `<section><div class="panel-h"><h2>منو غلب منو</h2></div><ul class="sq-duo">${duo}</ul></section>` : ''}
      ${old.length ? `<section><div class="panel-h"><h2>الأبطال</h2></div><ul class="sq-old">${old.map(c => `<li>${icon('trophy')}<b dir="auto">${esc(join(c.names))}</b><span>أسبوع ${weekText(c.week)}</span></li>`).join('')}</ul></section>` : ''}`;
    $('#sqInvite').addEventListener('click', () => copy(groupLink(code), 'نسخنا رابط الشلة'));
    $('#sqMore').addEventListener('click', () => options(g));
    box.querySelectorAll('[data-man]').forEach(b => b.addEventListener('click', () => man(g, b.dataset.man)));
  }
  // someone with the link who is not in yet
  function door(g) {
    box.innerHTML = `<section class="sq-card sq-door"><small>شلة</small><h1 dir="auto">${esc(g.name)}</h1><p dir="auto">${esc(g.names.join('، '))}${g.n > g.names.length ? ` و${ar(g.n - g.names.length)} غيرهم` : ''}</p><button class="btn sq-main" id="sqJoin" type="button">${icon('play')}ادخل الشلة</button></section>`;
    $('#sqJoin').addEventListener('click', async e => {
      const b = e.currentTarget;
      if (!app.profile) await app.askProfile({ title: 'اسمك بالشلة', cta: 'ادخل' });
      b.disabled = true;
      try { const r = await asMe(app, path + '/join', {}); play('goal'); if (open()) show(r); } catch (err) { b.disabled = false; say(err); }
    });
  }
  const act = async (what, body) => { const g = await call(`${path}/${what}`, { ...pass(), ...body }); if (open() && g.member) show(g); return g; };
  function man(g, id) {
    const r = g.rows.find(x => x.id === id), duo = duoRows(g, id, esc(r.name));
    sheet(`<h2 dir="auto">${esc(r.name)}</h2><div class="stats"><div><b>${ar(r.games)}</b><small>من الألعاب</small></div><div><b>${ar(r.guess)}</b><small>من التوقعات</small></div><div><b>${ar(r.wins)}</b><small>فوز هالأسبوع</small></div></div>
      ${duo ? `<ul class="sq-duo">${duo}</ul>` : ''}${g.owner && id !== g.me ? `<button class="btn btn-ghost" id="sqOut" type="button">${icon('kick')}أخرجه من الشلة</button>` : ''}`, {
      onOpen(el, close) { el.querySelector('#sqOut')?.addEventListener('click', async () => { if (!confirm(`نخرج ${r.name}؟ تنحذف نقاطه بالشلة وما يكدر يرجع.`)) return; try { await act('remove', { who: id }); close(); } catch (e) { say(e); } }); },
    });
  }
  function options(g) {
    sheet(`<h2 dir="auto">${esc(g.name)}</h2><div class="stack">
      <button class="btn btn-ghost" type="button" data-do="nick">${icon('user')}غيّر اسمي</button>
      ${g.owner ? `<button class="btn btn-ghost" type="button" data-do="name">${icon('edit')}غيّر اسم الشلة</button>` : ''}
      <button class="btn btn-ghost" type="button" data-do="leave">${icon('exit')}اطلع من الشلة</button></div>`, {
      onOpen(el, close) {
        el.addEventListener('click', async e => {
          const what = e.target.closest('[data-do]')?.dataset.do; if (!what) return;
          if (what === 'leave') {
            if (!confirm(g.rows.length > 1 ? 'تطلع من الشلة؟ تنحذف نقاطك بيها.' : 'أنت الوحيد بالشلة. إذا طلعت تنحذف.')) return;
            try { await act('leave'); } catch (err) { return say(err); }
            forgetGroup(code); close(); if (app.room?.code === code) app.leaveRoom(); location.hash = '#/friends'; return;
          }
          close();
          if (what === 'nick') { await app.askProfile({ title: 'غيّر اسمك', cta: 'حفظ' }); load(); } else askName('غيّر اسم الشلة', 'حفظ', g.name, name => act('rename', { name }));
        });
      },
    });
  }
  await load();
  if (open() && mine === tick) app.every(45000, () => { if (!document.hidden && open() && mine === tick) load(true); });
}
