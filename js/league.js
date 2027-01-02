// Guess the results (#/predict, /predict/): the coming big matches, and one ranking for everybody, this week and this season.
// The points are kept by the league's server (league/worker.js); its address is in site.config.json. Only a nickname is sent.
import { $, esc, ar, icon, toast, hhmm, dayName, dateShort, loading, emptyBox, currentRoute } from './ui.js';
import { NICK_MSG, cleanNick } from './nick.js';
import { small } from './dayview.js';
import { dailyKey } from './engine.js';
import { play } from './sfx.js';

const KEY = 'mtch.league';
const server = () => document.querySelector('meta[name="mtch-league"]')?.content || '';
export const leagueOn = () => !!server();
const mine = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
const keepMine = x => { try { x ? localStorage.setItem(KEY, JSON.stringify(x)) : localStorage.removeItem(KEY); } catch { } };

export { mine as leagueMe, keepMine as keepLeagueMe };

async function call(name, body) {
  let r;
  try { r = await fetch(`${server()}/${name}`, { ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout?.(12000) }); } catch { throw new Error('net'); }
  const x = await r.json().catch(() => ({}));
  if (r.ok) return x;
  if (x.error === 'who') keepMine(null); // the server does not know this phone any more
  throw new Error(x.error || 'net');
}
const SAY = { late: 'الماتش بدأ، ما ينفع نغيّر التوقع', name: NICK_MSG.bad, slow: 'صار دخول كثير من نفس الشبكة. جرّب باچر.', match: 'هذا الماتش بعده ما انفتح. جرّب بعد 10 دقايق.', net: 'ما وصلنا للسيرفر. جرّب بعد شوي.' };
const say = e => toast(SAY[e.message] || SAY.net);

// this phone's place in the league: made at the first guess, after the nickname
async function enter(app) {
  let me = mine();
  if (!me) {
    if (!app.profile) await app.askProfile({ title: 'اسمك في الترتيب', cta: 'ادخل' });
    me = await call('join', { name: app.profile.name }); keepMine(me);
    const d = app.daily().done; if (d) await sendDaily(dailyKey(), d.right);
  }
  return mine() || me;
}
// today's challenge gives points too, once, to someone who is in the league
export async function sendDaily(day, right) {
  const me = mine(); if (!me || !leagueOn() || me.daily === day || day !== dailyKey()) return;
  try { await call('daily', { id: me.id, key: me.key, day, right }); keepMine({ ...mine(), daily: day }); } catch { }
}

const dayTitle = d => { const n = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5); return n === 0 ? 'اليوم' : n === 1 ? 'بكرة' : n === -1 ? 'أمس' : `${dayName(new Date(d))} ${dateShort(new Date(d))}`; };
const crest = t => (t[2] ? `<img src="${esc(small(t[2], 96))}" alt="" width="44" height="44" referrerpolicy="no-referrer">` : icon('crest'));
const ptsText = n => (n === 1 ? 'نقطة' : n === 2 ? 'نقطتين' : n >= 3 && n <= 10 ? `${ar(n)} نقاط` : `${ar(n)} نقطة`);

export async function predictScreen(app, tab) {
  if (!leagueOn()) { location.replace('#/games'); return; }
  const table = tab === 'table', here = currentRoute();
  app.view.innerHTML = `<div class="pr"><header class="pr-head"><h1>توقع النتائج</h1><span id="prMe"></span></header>
      <nav class="pr-tabs" aria-label="الأقسام"><a href="#/predict" ${table ? '' : 'aria-current="page"'}>${icon('calendar')}الماتشات</a><a href="#/predict/table" ${table ? 'aria-current="page"' : ''}>${icon('trophy')}الترتيب</a></nav>
      <div id="prBody">${loading()}</div></div>`;
  const open = () => currentRoute() === here && $('#prBody');
  const d = app.daily().done; if (d) await sendDaily(dailyKey(), d.right);
  const [list, me, squads] = await Promise.all([
    table ? null : fetch('data/fixtures.json').then(r => (r.ok ? r.json() : Promise.reject())).then(x => x.m).catch(() => null),
    whoAmI(app),
    table ? null : fetch('data/squads.json').then(r => (r.ok ? r.json() : {})).catch(() => ({})),
  ]);
  if (!open()) return;
  badge(me);
  if (table) return ranking(app, me, 'week', open);
  if (!list) { $('#prBody').innerHTML = emptyBox('wifi', 'ما قدرنا نجيب الماتشات. تأكد من الإنترنت.'); return; }
  matches(app, list, me, squads, open);
}
async function whoAmI(app) {
  const id = mine(); if (!id) return null;
  try {
    const me = await call('me', { id: id.id, key: id.key });
    const name = app.profile?.name; // a new nickname on this phone goes to the ranking too
    if (name && name !== me.name && cleanNick(name).ok) me.name = (await call('name', { id: id.id, key: id.key, name })).name;
    return me;
  } catch (e) { return e.message === 'who' ? null : { off: true, picks: {}, place: {} }; }
}
const badge = me => { const w = me?.place.week, el = $('#prMe'); if (el) el.innerHTML = w ? `<a class="pr-me" href="#/predict/table">${icon('trophy')}المركز <b>${ar(w[0])}</b><span>${ptsText(w[1])}</span></a>` : ''; };

function matches(app, list, me, squads, open) {
  const picks = { ...(me?.picks || {}) }, more = { ...(me?.extras || {}) }, body = $('#prBody');
  const squad = t => squads[t[0]]?.p || [], playerName = (m, id) => [...squad(m.h), ...squad(m.a)].find(x => x[0] === id)?.[1];
  // no goals and a scorer cannot both be true: one closes the other. What is chosen stays open, so it can be taken back.
  const shut = ([who, first] = [], k, v) => (k === 0 ? first === 'n' && !who : k === 1 && v === 'n' && !!who && first !== 'n');
  // three questions, only after the score is saved; each answer is kept at once
  const questions = m => {
    const [who = null, first = null, red = null] = more[m.id] || [], both = squad(m.h).length && squad(m.a).length;
    const pill = (k, v, now, text) => `<button type="button" data-q="${k}" data-v="${v}" aria-pressed="${String(now) === String(v)}" ${shut([who, first], k, v) ? 'disabled' : ''}>${text}</button>`;
    const q = (text, pts, inside) => `<div class="pr-q" role="group" aria-label="${text}"><span>${text}<i>${ptsText(pts)}</i></span>${inside}</div>`;
    const group = t => `<optgroup label="${esc(t[1])}">${squad(t).map(([id, n]) => `<option value="${esc(id)}" ${id === who ? 'selected' : ''}>${esc(n)}</option>`).join('')}</optgroup>`;
    return `<div class="pr-x">${both ? q('منو يسجل؟', 3, `<select data-q="0" aria-label="منو يسجل؟" ${shut([who, first], 0) ? 'disabled' : ''}><option value="">اختار لاعب</option>${group(m.h)}${group(m.a)}</select>`) : ''}
      ${q('منو يسجل أول؟', 1, `<div class="pr-pills">${pill(1, 'h', first, esc(m.h[1]))}${pill(1, 'a', first, esc(m.a[1]))}${pill(1, 'n', first, 'بدون أهداف')}</div>`)}
      ${q('تطلع بطاقة حمراء؟', 1, `<div class="pr-pills">${pill(2, 1, red, 'إي')}${pill(2, 0, red, 'لا')}</div>`)}</div>`;
  };
  // the same three after the match, each right or wrong
  const answered = m => {
    const [who, first, red] = more[m.id] || [], e = m.e, li = (ok, text) => `<li class="${e ? (ok ? 'ok' : 'no') : ''}">${e ? icon(ok ? 'check' : 'x') : ''}${text}</li>`, l = [];
    if (who) l.push(li(e?.g.includes(who), `يسجل <bdi>${esc(playerName(m, who) || 'لاعبك')}</bdi>`));
    if (first) l.push(li(e?.f === first, first === 'n' ? 'بدون أهداف' : `${esc((first === 'h' ? m.h : m.a)[1])} يسجل أول`));
    if (red != null) l.push(li(e?.r === red, red ? 'بطاقة حمراء' : 'بدون بطاقة حمراء'));
    return l.length ? `<ul class="pr-xs">${l.join('')}</ul>` : '';
  };
  const started = m => Date.parse(m.d) <= Date.now();
  const card = m => {
    const p = picks[m.id], name = `${m.h[1]} ضد ${m.a[1]}`;
    const side = (t, i) => `<div class="pr-team">${crest(t)}<b>${esc(t[1])}</b></div>`;
    if (started(m)) {
      const x = more[m.id]?.[3], pts = p?.[2] == null ? null : p[2] + (x || 0);
      return `<li class="pr-m over" data-match="${m.id}">${side(m.h)}<div class="pr-mid"><b class="pr-score" dir="ltr">${m.s ? `${m.s[1]} - ${m.s[0]}` : '- : -'}</b><small>${m.s ? 'انتهى' : 'بدأ'}</small></div>${side(m.a)}
        ${p ? `<p class="pr-mine ${pts > 0 ? 'ok' : pts === 0 ? 'no' : ''}">توقعك <b dir="ltr">${p[1]} - ${p[0]}</b>${pts == null ? '' : `<i>${pts ? ptsText(pts) : 'بدون نقاط'}</i>`}</p>${answered(m)}` : ''}</li>`;
    }
    const step = (i, t) => `<div class="pr-step" role="group" aria-label="أهداف ${esc(t[1])}"><button type="button" data-d="1" data-i="${i}" aria-label="زيد هدف ${esc(t[1])}">${icon('plus')}</button><output>${p ? p[i] : 0}</output><button type="button" data-d="-1" data-i="${i}" aria-label="نقّص هدف ${esc(t[1])}" ${p?.[i] ? '' : 'disabled'}><span aria-hidden="true">−</span></button></div>`;
    return `<li class="pr-m" data-match="${m.id}" aria-label="${esc(name)}">${side(m.h)}<div class="pr-pick">${step(0, m.h)}<time datetime="${esc(m.d)}">${hhmm(m.d)}</time>${step(1, m.a)}</div>${side(m.a)}
        <button class="btn pr-save ${p ? 'saved' : ''}" type="button" ${p ? 'disabled' : ''}>${p ? icon('check') + 'توقعك محفوظ' : 'ثبّت التوقع'}</button>${p ? questions(m) : ''}</li>`;
  };
  const coming = list.filter(m => !started(m)), before = list.filter(started).reverse().filter(m => m.s || Date.now() - Date.parse(m.d) < 5 * 36e5);
  const days = l => { const g = new Map(); for (const m of l) { const k = dayTitle(m.d); g.set(k, [...(g.get(k) || []), m]); } return [...g]; };
  const group = l => days(l).map(([d, ms]) => `<section><h2>${d}</h2><ul class="pr-list">${ms.map(card).join('')}</ul></section>`).join('');
  body.innerHTML = `<p class="pr-pts"><span><b>5</b>النتيجة بالضبط</span><span><b>2</b>الفايز أو التعادل</span></p>
      ${coming.length ? group(coming) : emptyBox('calendar', 'ماكو ماتشات كبيرة هاليومين.')}
      ${before.length ? group(before) : ''}`;
  const sending = {}; // one after the other for each match, so the last tap is what stays
  const answer = (id, k, v) => {
    const m = list.find(x => x.id === id), before = more[id], li = body.querySelector(`[data-match="${id}"]`), now = [...(before || [null, null, null])]; now[k] = v; more[id] = now; play('tap');
    const paint = () => li.querySelectorAll(`[data-q]`).forEach(b => { const x = more[id]?.[+b.dataset.q] ?? ''; if (b.tagName === 'SELECT') b.value = x; else b.setAttribute('aria-pressed', String(String(x) === b.dataset.v)); b.disabled = shut(more[id], +b.dataset.q, b.dataset.v); });
    paint();
    sending[id] = (sending[id] || Promise.resolve()).then(async () => {
      const me = mine(); if (more[id] !== now) return; // a newer answer is on its way
      try { await call('extra', { id: me?.id, key: me?.key, match: m.id, scorer: now[0], opener: now[1], red: now[2] }); kept[id] = now; } catch (err) {
        if (more[id] !== now) return;
        more[id] = kept[id]; paint(); say(err);
        if (err.message === 'late' && open()) matches(app, list, { picks, extras: more }, squads, open);
      }
    });
  };
  const kept = { ...more }; // what the server has
  body.onchange = e => { const q = e.target.closest('select[data-q]'); if (q) answer(q.closest('.pr-m').dataset.match, 0, q.value || null); };
  body.onclick = async e => {
    const li = e.target.closest('.pr-m'), b = e.target.closest('button'); if (!li || !b) return;
    const out = [...li.querySelectorAll('output')], save = li.querySelector('.pr-save');
    if (b.dataset.d) {
      const o = out[+b.dataset.i], n = Math.max(0, Math.min(15, +o.value + +b.dataset.d));
      o.value = n; b.parentElement.querySelector('[data-d="-1"]').disabled = !n; play('tap');
      const p = picks[li.dataset.match], same = p && p[0] === +out[0].value && p[1] === +out[1].value;
      save.disabled = !!same; save.classList.toggle('saved', !!same);
      save.innerHTML = same ? icon('check') + 'توقعك محفوظ' : 'ثبّت التوقع';
      return;
    }
    if (b.dataset.q) { // a second tap takes the answer back
      const v = b.dataset.q === '2' ? +b.dataset.v : b.dataset.v;
      return answer(li.dataset.match, +b.dataset.q, b.getAttribute('aria-pressed') === 'true' ? null : v);
    }
    if (b !== save || b.disabled) return;
    const [h, a] = out.map(o => +o.value); b.disabled = true;
    try {
      const id = await enter(app);
      await call('pick', { id: id.id, key: id.key, match: li.dataset.match, h, a });
      picks[li.dataset.match] = [h, a, null]; play('goal');
      if (!li.querySelector('.pr-x')) li.insertAdjacentHTML('beforeend', questions(list.find(m => m.id === li.dataset.match)));
      if ([+out[0].value, +out[1].value].join() === [h, a].join()) { b.classList.add('saved'); b.innerHTML = icon('check') + 'توقعك محفوظ'; } else b.disabled = false;
    } catch (err) {
      b.disabled = false; say(err);
      if (err.message === 'late') matches(app, list, { picks, extras: more }, squads, open);
    }
  };
}

async function ranking(app, me, period, open) {
  const body = $('#prBody'); body.onclick = body.onchange = null;
  body.innerHTML = `<div class="seg-mini" role="group" aria-label="الفترة"><button type="button" data-p="week" aria-pressed="${period === 'week'}">هالأسبوع</button><button type="button" data-p="season" aria-pressed="${period === 'season'}">الموسم</button></div><div id="prTable">${loading()}</div>`;
  body.querySelectorAll('[data-p]').forEach(b => b.addEventListener('click', () => ranking(app, me, b.dataset.p, open)));
  let t; try { t = await call('table' + (period === 'season' ? '?p=season' : '')); } catch { t = null; }
  const box = open() && $('#prTable'); if (!box || body.querySelector('[data-p][aria-pressed="true"]')?.dataset.p !== period) return;
  if (!t) { box.innerHTML = emptyBox('wifi', SAY.net); return; }
  const id = mine()?.id.slice(0, 6), at = me?.place[period], row = ([n, name, pts, k]) => `<li class="${k === id ? 'me' : ''} ${n <= 3 ? 'top' + n : ''}"><i>${ar(n)}</i><b dir="auto">${esc(name)}</b><span>${ar(pts)}</span></li>`;
  // the shared list may be half a minute old; this phone's own row is always the newest
  if (at) t.rows = t.rows.filter(r => r[3] !== id).concat(t.rows.length < 50 || t.rows.some(r => r[3] === id) ? [[at[0], me.name, at[1], id]] : []).sort((x, y) => y[2] - x[2]);
  box.innerHTML = `${t.rows.length ? `<ol class="pr-table">${t.rows.map(row).join('')}${at && !t.rows.some(r => r[3] === id) ? row([at[0], me.name, at[1], id]) : ''}</ol>` : emptyBox('trophy', 'بعد ماكو نقاط. كن الأول!')}
      ${mine() ? '<button class="link-btn pr-leave" id="prLeave" type="button">احذف اسمي وتوقعاتي</button>' : `<a class="btn btn-primary" href="#/predict">${icon('play')}توقع وادخل الترتيب</a>`}`;
  $('#prLeave')?.addEventListener('click', async () => {
    if (!confirm('نحذف اسمك وتوقعاتك ونقاطك؟ ما ترجع بعدها.')) return;
    try { const x = mine(); await app.leaveGroups(); if (x) await call('leave', { id: x.id, key: x.key }); keepMine(null); toast('انحذف كل شي'); } catch (e) { return say(e); }
    if (open()) predictScreen(app, 'table');
  });
}
