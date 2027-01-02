// A room as the UI sees it: the same API on the host's phone and on the others.
import * as E from './engine.js';
import { RULES } from './engine.js';
import { Emitter, RoomCore, renewed } from './room-core.js';
import { CLOSED, Line, ON_SERVER, createHost, createGuest, every, myKey, myTab } from './net.js';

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

// what a room of this phone plays: 'who' = who is my player, else the quick questions
export const roomKind = code => (readJSON(roomKey(code), null)?.kind === 'who' ? 'who' : 'quiz');

// the game on the host's own phone: only when our server is away (or had enough for the day)
export class HostRoom extends RoomCore {
  constructor(code, profile, content) {
    const streamer = localStorage.getItem('mtch.stream.' + code) === '1';
    super(renewed(readJSON(roomKey(code), null)) || E.newRoom(code, profile, { streamer }), content);
    this.isHost = true;
    this.code = code;
    this.me = profile.id;
    // a game of questions can't survive the host closing the page; one with turns goes on where it was
    if (this.state.phase === 'playing' && !(this.state.kind === 'who' && this.state.who && content?.who)) E.endMatch(this.state);
    for (const p of this.state.players) { p.online = p.id === this.me; p.offAt = p.online ? 0 : Date.now(); }
    E.join(this.state, profile, 0);
    this.status = 'connecting';
    this.net = createHost(code);
    this.net.on('ready', () => { this.status = 'ready'; this.push(true); });
    this.net.on('status', s => { this.status = s; this.emit('status', s); });
    this.net.on('conn', c => {
      this.conns.set(c, { id: null });
      c.on('data', msg => this.onMessage(c, msg));
      c.on('close', () => this.left(c));
    });
    this.stop = every(300, () => this.loop()); // goes on when the host looks at another tab
    this.push(true);
  }
  blockedKeys() { return blockedKeys(); }
  ownSeen() { return seenKeys(); }
  flagged(key, id) { addFlag(key, id); }
  saved() { try { localStorage.setItem(roomKey(this.code), JSON.stringify(this.state)); } catch { } }
  push(save) {
    super.push(save);
    this.view = this.seen(this.me, this.lastSync);
    const m = this.view.match;
    if (m?.stage === 'reveal') rememberSeen(m.round?.key);
    this.emit('view', this.view);
  }
  act(action) { this.handleAct(this.me, action); }
  updateProfile(p) { E.join(this.state, p, Date.now()); this.loop(true); }
  usedKeys() { return new Set(this.state.used); }
  blocked() { return blockedKeys(); }
  destroy() { this.stop(); this.net.destroy(); }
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

// The game on our server: every phone, the host's too, is a guest of it. The host's phone may sleep, leave or lose its
// internet, and the room goes on. Without the server the room is where it was before: on the host's phone.
const SRV = 'mtch.srv.'; // this room of mine is on the server
const HOST_OPS = ['setKind', 'setWho', 'setSettings', 'start', 'rematch', 'endMatch', 'kick', 'lock', 'skip', 'pause'];
export class ServerRoom extends Emitter {
  constructor(code, profile, getContent, { spectate = false, host = false, group = null } = {}) {
    super();
    Object.assign(this, { code, profile, spectate, isHost: host, me: group ? group.id : spectate ? null : profile.id, isGroup: !!group, offset: 0, status: 'connecting', content: null, used: new Set(readJSON(roomKey(code), null)?.used || []), todo: [], getContent });
    const load = this.load = () => getContent().then(c => { this.content = { ...c, ...this.content }; if (this.view) this.emit('view', this.view, true); }).catch(() => { if (!this.over) setTimeout(load, 4000); });
    if (host) load();
    this.line = new Line(`/g/${code.toLowerCase()}?as=${group ? 'member' : host ? 'owner' : spectate ? 'tv' : 'player'}&v=${RULES}`, group ? [group.key, myTab(), group.id] : [myKey(), myTab()], { pulse: true });
    this.line.on('say', d => this.heard(d));
    this.line.on('down', why => {
      const was = this.up; this.up = false;
      if (this.over) return;
      if (this.isGroup) this.say(why === CLOSED.taken ? 'no-group' : why === CLOSED.limit ? 'limit' : why === CLOSED.full ? 'full' : was || this.view ? 'reconnecting' : 'offline');
      else if (was) this.say('reconnecting'); else if ([CLOSED.limit, CLOSED.taken].includes(why) || !host) this.leaveServer();
    });
    this.timer = setTimeout(() => { if (!this.up) this.leaveServer(); }, host ? 8000 : 4000);
  }
  say(s) { if (this.over) return; this.status = s; this.emit('status', s); }
  heard(d) {
    if (d === '~room') {
      this.up = true; clearTimeout(this.timer);
      if (this.inner) { this.inner.destroy(); this.inner = null; }
      if (this.isHost) try { localStorage.setItem(SRV + this.code, '1'); } catch { }
      this.hello();
      for (const o of this.todo.splice(0)) this.line.send(JSON.stringify(o));
      this.say('ready');
    } else if (d === '~new') {
      const p = this.profile, { match, who, ...saved } = readJSON(roomKey(this.code), null) || {};
      this.line.send(JSON.stringify({ t: 'make', profile: { id: p.id, name: p.name }, streamer: localStorage.getItem('mtch.stream.' + this.code) === '1', saved: saved.used ? saved : null }));
    } else if (d === '~none') { if (this.up) { this.up = false; this.say('reconnecting'); } this.leaveServer(); }
    else if (d === '~old') { // this page is older than the server: one fresh start
      if (!sessionStorage.getItem('mtch.fresh')) { sessionStorage.setItem('mtch.fresh', '1'); location.reload(); } else this.leaveServer();
    } else { let m; try { m = JSON.parse(d); } catch { return; } if (m && !this.inner) this.message(m); }
  }
  message(msg) {
    if (msg.t === 'view') { try { sessionStorage.removeItem('mtch.fresh'); } catch { } this.show(msg.view, msg.view.now - Date.now()); }
    else if (msg.t === 'own') { this.used = new Set(msg.state.used); try { localStorage.setItem(roomKey(this.code), JSON.stringify(msg.state)); } catch { } if (this.view) this.emit('view', this.view, true); }
    else if (msg.t === 'grp') { this.group = msg; if (this.view) this.emit('view', this.view, true); }
    else if (msg.t === 'flag') addFlag(msg.key, msg.who);
    else if (msg.t === 'no') this.emit('no', msg.op);
    else if (msg.t === 'refused') {
      if (msg.reason === 'name') { this.emit('badname', msg.nick); return; }
      this.say(msg.reason); this.over = true; this.line.close(); // kicked | locked | full
    }
  }
  // the host sees his choice at once, not after its way to the server and back; else two quick taps lose the first one
  choose(s) {
    if (!this.view) return;
    clearTimeout(this.mineT); this.mine = { ...this.mine, ...s };
    this.mineT = setTimeout(() => { this.mine = null; if (!this.over && !this.inner && this.raw) this.show(this.raw, this.offset); }, 2000); // what the server says counts
    this.view = { ...this.view, settings: { ...this.view.settings, ...s } }; this.emit('view', this.view, true);
  }
  show(v, offset) {
    this.raw = v;
    if (this.mine) v = { ...v, settings: { ...v.settings, ...this.mine } };
    this.view = v; this.offset = offset;
    // in a group the controls go from one to the next
    if (this.isGroup && this.isHost !== (v.hostId === v.me)) { this.isHost = !this.isHost; if (this.isHost && !this.content?.players) this.load(); }
    if (!this.spectate && v.match?.stage === 'reveal') rememberSeen(v.match.round?.key);
    if (!this.spectate && !this.isHost && !this.isGroup) try { localStorage.setItem('mtch.seen.' + this.code, JSON.stringify({ league: v.league, at: Date.now() })); } catch { }
    this.emit('view', v);
  }
  // a room on a phone. A room of mine that is on the server stays there: two of it would be worse than a wait
  async leaveServer() {
    if (this.inner || this.up || this.over || this.leaving) return;
    if (this.isGroup) { if (this.status === 'connecting') this.say('offline'); return; } // a group's room is on the server only; the line keeps trying
    if (this.isHost && localStorage.getItem(SRV + this.code)) { this.say('offline'); return; }
    let r;
    if (this.isHost) {
      this.leaving = true; this.line.close();
      try { this.content = { ...await this.getContent(), ...this.content }; } catch { this.say('offline'); return; }
      if (this.over) return;
      r = new HostRoom(this.code, this.profile, this.content);
    } else r = new GuestRoom(this.code, this.profile, { spectate: this.spectate });
    this.inner = r;
    r.on('view', (v, force) => { if (this.inner !== r) return; this.view = v; this.offset = r.offset || 0; if (this.status !== r.status) this.status = r.status; this.emit('view', v, force); });
    r.on('status', s => { if (this.inner === r) { if (['kicked', 'locked', 'full'].includes(s)) { this.say(s); this.over = true; this.line.close(); } else this.say(s); } });
    r.on('badname', x => { if (this.inner === r) this.emit('badname', x); });
    for (const { op, a } of this.todo.splice(0)) r[op](...a);
    if (r.view) { this.view = r.view; this.status = r.status; this.emit('view', r.view, true); }
  }
  hello() { this.line.send(JSON.stringify(this.spectate ? { t: 'hello', spectate: true } : { t: 'hello', profile: { id: this.profile.id, name: this.profile.name }, seen: seenKeys() })); }
  act(action) { if (this.inner) this.inner.act(action); else if (this.up) this.line.send(JSON.stringify({ t: 'act', action })); }
  op(op, a) {
    if (this.inner) return this.inner[op](...a);
    const o = { t: 'op', op, a, ...(op === 'start' || op === 'rematch' ? { blocked: [...blockedKeys()] } : {}) };
    if (this.up) this.line.send(JSON.stringify(o)); else this.todo.push(o);
    if (op === 'setSettings') this.choose(a[0]);
    return true; // when it cannot be done, 'no' comes back
  }
  get onServer() { return !this.inner; }
  // for a screenshot of a failure: is the server reached (S1), and how often was it lost
  get diag() { return `S${this.line.ws?.readyState === 1 ? 1 : 0}.${this.line.fails}${this.inner ? 'P' : ''}`; }
  updateProfile(p) { this.profile = p; if (this.inner) this.inner.updateProfile(p); else if (this.up) this.hello(); }
  usedKeys() { return this.inner?.usedKeys?.() || this.used; }
  blocked() { return blockedKeys(); }
  destroy() { this.over = true; clearTimeout(this.timer); clearTimeout(this.mineT); this.line.close(); this.inner?.destroy(); }
}
for (const k of HOST_OPS) ServerRoom.prototype[k] = function (...a) { return this.op(k, a); };

// getContent: brings the questions (only the host needs them)
export async function openRoom(code, profile, getContent, { spectate = false, group = null } = {}) {
  if (group) return new ServerRoom(code, profile, getContent, { group });
  const host = !spectate && isHostOf(code);
  if (ON_SERVER) return new ServerRoom(code, profile, getContent, { spectate, host });
  return host ? new HostRoom(code, profile, await getContent()) : new GuestRoom(code, profile, { spectate });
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
