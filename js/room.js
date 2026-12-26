// A room as the UI sees it: the same API on the host's phone and on the others.
import * as E from './engine.js';
import { createHost, createGuest } from './net.js';

const KEY_HOSTED = 'mtch.hosted';            // codes of rooms this device hosts
const roomKey = code => 'mtch.room.' + code;  // host-side saved room (players, league table, used questions)
const SEEN_KEY = 'mtch.seenq';                // the last 300 questions this phone saw
const FLAG_KEY = 'mtch.flags';                // "wrong question" reports this host received

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function newCode() {
  let s = '';
  for (const n of crypto.getRandomValues(new Uint8Array(5))) s += ALPHABET[n % ALPHABET.length];
  return s;
}
export const validCode = c => /^[A-Z2-9]{5}$/.test(c || '');

const readJSON = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
export function hostedCodes() { return readJSON(KEY_HOSTED, []).map(x => (typeof x === 'string' ? x : x.code)); }
export function isHostOf(code) { return hostedCodes().includes(code); }
export function markHosted(code, { streamer = false } = {}) {
  const list = hostedCodes().filter(c => c !== code);
  list.unshift(code);
  localStorage.setItem(KEY_HOSTED, JSON.stringify(list.slice(0, 20)));
  if (streamer) localStorage.setItem('mtch.stream.' + code, '1');
}

export function seenKeys() { return readJSON(SEEN_KEY, []); }
export function rememberSeen(key) {
  if (!key) return;
  const list = seenKeys().filter(k => k !== key);
  list.push(key);
  localStorage.setItem(SEEN_KEY, JSON.stringify(list.slice(-300)));
}
function blockedKeys() {
  const f = readJSON(FLAG_KEY, {});
  return new Set(Object.keys(f).filter(k => (f[k] || []).length >= 3)); // flagged by 3 different players: not used again
}
function addFlag(key, who) {
  const f = readJSON(FLAG_KEY, {});
  f[key] = [...new Set([...(f[key] || []), who])];
  localStorage.setItem(FLAG_KEY, JSON.stringify(f));
}

class Emitter { constructor() { this.h = {}; } on(e, f) { (this.h[e] ||= []).push(f); return () => this.off(e, f); } off(e, f) { this.h[e] = (this.h[e] || []).filter(x => x !== f); } emit(e, ...a) { for (const f of this.h[e] || []) f(...a); } }

export class HostRoom extends Emitter {
  constructor(code, profile, content) {
    super();
    this.isHost = true;
    this.code = code;
    this.me = profile.id;
    this.content = content;
    let saved = readJSON(roomKey(code), null);
    if (saved && !Array.isArray(saved.used)) saved = null;   // a room saved by an older version of the site
    if (saved && !Array.isArray(saved.settings?.games)) { const g = saved.settings?.game; saved.settings = { ...E.defaultSettings(), length: saved.settings?.length || 10, subject: saved.settings?.subject || { ids: [] }, label: saved.settings?.label }; if (g && g !== 'mixed') saved.settings.games = [g]; }
    const streamer = localStorage.getItem('mtch.stream.' + code) === '1';
    this.state = saved || E.newRoom(code, profile, { streamer });
    if (this.state.phase === 'playing') E.endMatch(this.state);  // a game can't survive the host closing the page
    for (const p of this.state.players) { p.online = p.id === this.me; p.offAt = p.online ? 0 : Date.now(); }
    E.join(this.state, profile, 0);
    this.conns = new Map();   // conn -> { id, spectate, seen }
    this.status = 'connecting';
    this.net = createHost(code);
    this.net.on('ready', () => { this.status = 'ready'; this.push(true); });
    this.net.on('status', s => { this.status = s; this.emit('status', s); });
    this.net.on('conn', c => {
      this.conns.set(c, { id: null });
      c.on('data', msg => this.onMessage(c, msg));
      c.on('close', () => {
        const info = this.conns.get(c);
        this.conns.delete(c);
        if (info?.id && ![...this.conns.values()].some(x => x.id === info.id)) { E.setOnline(this.state, info.id, false, Date.now()); this.push(true); }
      });
    });
    this.timer = setInterval(() => this.loop(), 300);
    this.lastSync = 0;
    this.push(true);
  }
  onMessage(c, msg) {
    if (!msg || typeof msg !== 'object') return;
    const info = this.conns.get(c);
    if (!info) return;
    if (msg.t === 'hello') {
      if (msg.spectate) { info.spectate = true; info.id = null; this.push(); return; }
      const id = String(msg.profile?.id || '').slice(0, 64);
      const res = E.join(this.state, { id, name: String(msg.profile?.name || '').slice(0, 40) }, Date.now());
      if (!res.ok) {
        if (res.reason === 'slow') return;
        c.send({ t: 'refused', reason: res.reason, nick: res.nick });
        if (res.reason !== 'name') setTimeout(() => c.close(), 300);
        return;
      }
      // the same player on a second connection: the newest wins
      for (const [oc, oi] of this.conns) if (oc !== c && oi.id === id) { this.conns.delete(oc); try { oc.close(); } catch { } }
      info.id = id;
      info.seen = Array.isArray(msg.seen) ? msg.seen.slice(-300).map(String) : [];
      this.push(true);
    } else if (msg.t === 'act' && info.id) {
      this.handleAct(info.id, msg.action);
    }
  }
  handleAct(id, action) {
    const m = this.state.match;
    const key = m?.rounds[m.ri]?.key;
    if (E.act(this.state, id, action || {}, Date.now())) {
      if (action.type === 'flag' && key) addFlag(key, id);
      this.loop(true);
    }
  }
  avoidSet() {
    const s = new Set(seenKeys());
    for (const info of this.conns.values()) for (const k of info.seen || []) s.add(k);
    return s;
  }
  loop(force) {
    const changed = E.tick(this.state, Date.now());
    if (changed || force || Date.now() - this.lastSync > 2500) this.push(changed || force);
  }
  push(save) {
    const now = Date.now();
    this.lastSync = now;
    if (save) try { localStorage.setItem(roomKey(this.code), JSON.stringify(this.state)); } catch { }
    const pub = E.viewFor(this.state, null, now);
    for (const [c, info] of this.conns) {
      if (info.spectate) c.send({ t: 'view', view: pub });
      else if (info.id) c.send({ t: 'view', view: E.viewFor(this.state, info.id, now) });
    }
    this.view = E.viewFor(this.state, this.me, now);
    const m = this.view.match;
    if (m?.stage === 'reveal') rememberSeen(m.round?.key);
    this.emit('view', this.view);
  }
  act(action) { this.handleAct(this.me, action); }
  canPlay() { return true; }
  start() { const ok = E.startMatch(this.state, this.content, Date.now(), { avoid: this.avoidSet(), blocked: blockedKeys() }); this.loop(true); return ok; }
  rematch() { const ok = E.rematch(this.state, this.content, Date.now(), { avoid: this.avoidSet(), blocked: blockedKeys() }); this.loop(true); return ok; }
  endMatch() { E.endMatch(this.state); this.loop(true); }
  setSettings(s) { E.setSettings(this.state, s); this.loop(true); }
  kick(id) {
    E.kick(this.state, id);
    for (const [c, info] of this.conns) if (info.id === id) { c.send({ t: 'refused', reason: 'kicked' }); this.conns.delete(c); setTimeout(() => { try { c.close(); } catch { } }, 300); }
    this.loop(true);
  }
  lock(on) { E.setLock(this.state, on); this.loop(true); }
  skip() { E.skip(this.state, Date.now()); this.loop(true); }
  pause(on) { E.pause(this.state, on); this.loop(true); }
  updateProfile(p) { E.join(this.state, p, Date.now()); this.loop(true); }
  usedKeys() { return new Set(this.state.used); }
  blocked() { return blockedKeys(); }
  destroy() { clearInterval(this.timer); this.net.destroy(); }
}

export class GuestRoom extends Emitter {
  constructor(code, profile, { spectate = false } = {}) {
    super();
    this.isHost = false;
    this.spectate = spectate;
    this.code = code;
    this.me = spectate ? null : profile.id;
    this.profile = profile;
    this.offset = 0;
    this.status = 'connecting';
    this.net = createGuest(code);
    this.net.on('open', () => { this.status = 'ready'; this.emit('status', 'ready'); this.hello(); });
    this.net.on('status', s => { if (this.status !== 'kicked' && this.status !== 'locked' && this.status !== 'full') { this.status = s; this.emit('status', s); } });
    this.net.on('data', msg => {
      if (msg.t === 'view') {
        this.offset = msg.view.now - Date.now();
        this.view = msg.view;
        const m = msg.view.match;
        if (!spectate && m?.stage === 'reveal') rememberSeen(m.round?.key);
        if (!spectate) try { localStorage.setItem('mtch.seen.' + code, JSON.stringify({ league: msg.view.league, at: Date.now() })); } catch { }
        this.emit('view', this.view);
      } else if (msg.t === 'refused') {
        if (msg.reason === 'name') { this.emit('badname', msg.nick); return; }
        this.status = msg.reason; // kicked | locked | full
        this.emit('status', msg.reason);
        this.net.destroy();
      }
    });
  }
  hello() { this.net.send(this.spectate ? { t: 'hello', spectate: true } : { t: 'hello', profile: { id: this.profile.id, name: this.profile.name }, seen: seenKeys() }); }
  act(action) { this.net.send({ t: 'act', action }); }
  updateProfile(p) { this.profile = p; this.hello(); }
  destroy() { this.net.destroy(); }
}

export function openRoom(code, profile, content, { spectate = false } = {}) {
  return !spectate && isHostOf(code) ? new HostRoom(code, profile, content) : new GuestRoom(code, profile, { spectate });
}

// The daily challenge: one player and no connection. The state is kept on the device, so leaving and coming
// back carries on where the clock is (a question missed meanwhile scores 0) instead of starting over.
const DAILY_KEY = 'mtch.daily.state';
export class SoloRoom extends Emitter {
  constructor(profile, content, day) {
    super();
    this.isHost = false; this.solo = true; this.code = 'DAILY'; this.me = profile.id; this.content = content; this.status = 'ready';
    this.day = day;
    const saved = readJSON(DAILY_KEY, null);
    if (saved?.day === day && saved.state?.match && saved.me === profile.id) { this.state = saved.state; this.marks = saved.marks || []; }
    else {
      this.state = E.newRoom('DAILY', profile);
      this.marks = [];
      if (!E.startDaily(this.state, content, Date.now(), day)) this.state = null;
    }
    if (this.state) { this.timer = setInterval(() => this.loop(), 200); this.push(); }
  }
  loop(force) { if (E.tick(this.state, Date.now()) || force) this.push(); }
  push() {
    const m = this.state.match;
    if (m?.stage === 'reveal' && this.marks[m.ri] == null) this.marks[m.ri] = (m.last?.gained?.[this.me] || 0) > 0;
    try { localStorage.setItem(DAILY_KEY, JSON.stringify({ day: this.day, me: this.me, state: this.state, marks: this.marks })); } catch { }
    this.view = E.viewFor(this.state, this.me, Date.now());
    if (m?.stage === 'reveal') rememberSeen(m.rounds[m.ri]?.key);
    this.emit('view', this.view);
  }
  act(action) { if (action?.type === 'answer' && E.act(this.state, this.me, action, Date.now())) this.loop(true); }
  destroy() { clearInterval(this.timer); }
}
