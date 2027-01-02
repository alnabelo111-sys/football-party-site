// The game of a room, wherever it runs: on our server (rooms/game.js) or, when that is away, on the host's phone (js/room.js).
// It knows the players' lines only as things with send() and close(). No DOM, no network, no storage.
import * as E from './engine.js';
import { LENGTHS } from './questions.js';
import { actWho, defaultWho, setWho, skipWho, startWho, tickWho, viewWho } from './who.js';

export class Emitter { constructor() { this.h = {}; } on(e, f) { (this.h[e] ||= []).push(f); return () => this.off(e, f); } off(e, f) { this.h[e] = (this.h[e] || []).filter(x => x !== f); } emit(e, ...a) { for (const f of this.h[e] || []) f(...a); } }

// a room that was saved by an older version of the site, brought up to date (null: too old)
export function renewed(saved) {
  if (!saved || !Array.isArray(saved.used)) return null;
  if (!Array.isArray(saved.settings?.games)) { const g = saved.settings?.game; saved.settings = { ...E.defaultSettings(), length: saved.settings?.length || 10, subject: saved.settings?.subject || { ids: [] }, label: saved.settings?.label }; if (g && g !== 'mixed') saved.settings.games = [g]; }
  if (!LENGTHS.includes(saved.settings.length)) saved.settings.length = E.defaultSettings().length; // a room from before the longer games
  return saved;
}

export class RoomCore extends Emitter {
  constructor(state, content) {
    super();
    this.state = state; this.content = content;
    this.conns = new Map();   // line -> { id, spectate, seen }
    this.lastSync = 0;
  }
  // what the place it runs in adds
  blockedKeys() { return new Set(); }
  ownSeen() { return []; }
  flagged() { }
  saved() { }
  mayBe() { return true; }    // may this line be the player with this id?

  onMessage(c, msg) {
    if (!msg || typeof msg !== 'object') return;
    const info = this.conns.get(c);
    if (!info) return;
    if (msg.t === 'hello') {
      if (msg.spectate) { info.spectate = true; info.id = null; this.push(); return; }
      const id = String(msg.profile?.id || '').slice(0, 64);
      if (!this.mayBe(c, id)) { c.close(); return; }
      const res = E.join(this.state, { id, name: String(msg.profile?.name || '').slice(0, 40) }, Date.now());
      if (!res.ok) {
        if (res.reason === 'slow') return;
        c.send({ t: 'refused', reason: res.reason, nick: res.nick });
        if (res.reason !== 'name') setTimeout(() => c.close(), 300);
        return;
      }
      // the same player on a second connection: the newest wins
      for (const [oc, oi] of this.conns) if (oc !== c && oi.id === id) { this.conns.delete(oc); try { oc.replaced ? oc.replaced() : oc.close(); } catch { } }
      info.id = id;
      info.seen = Array.isArray(msg.seen) ? msg.seen.slice(-300).map(String) : [];
      this.push(true);
    } else if (msg.t === 'act' && info.id) {
      this.handleAct(info.id, msg.action);
    }
  }
  left(c) {
    const info = this.conns.get(c);
    this.conns.delete(c);
    if (info?.id && ![...this.conns.values()].some(x => x.id === info.id)) { E.setOnline(this.state, info.id, false, Date.now()); this.push(true); }
  }
  handleAct(id, action) {
    if (this.state.kind === 'who') { if (actWho(this.state, this.content?.who, id, action, Date.now())) this.loop(true); return; }
    const m = this.state.match;
    const key = m?.rounds[m.ri]?.key;
    if (E.act(this.state, id, action || {}, Date.now())) {
      if (action.type === 'flag' && key) this.flagged(key, id);
      this.loop(true);
    }
  }
  avoidSet() {
    const s = new Set(this.ownSeen());
    for (const info of this.conns.values()) for (const k of info.seen || []) s.add(k);
    return s;
  }
  loop(force) {
    const changed = this.state.kind === 'who' ? tickWho(this.state, this.content?.who, Date.now()) : E.tick(this.state, Date.now());
    if (changed || force || Date.now() - this.lastSync > 2500) this.push(changed || force);
  }
  seen(id, now) { const v = E.viewFor(this.state, id, now); return this.state.kind === 'who' ? { ...v, kind: 'who', who: viewWho(this.state, id) } : v; }
  push(save) {
    const now = Date.now();
    this.lastSync = now;
    if (save) this.saved();
    const pub = this.seen(null, now);
    for (const [c, info] of this.conns) {
      if (info.spectate) c.send({ t: 'view', view: pub });
      else if (info.id) c.send({ t: 'view', view: this.seen(info.id, now) });
    }
  }
  // ---------- the host's controls ----------
  // the game of the room: 'quiz' or 'who' (who: its data has to be in content.who)
  setKind(kind) { if (!['quiz', 'who'].includes(kind) || this.state.phase === 'playing' || (kind === 'who' && (!this.content?.who || this.state.streamer))) return; this.state.phase = 'lobby'; this.state.match = null; this.state.who = null; this.state.kind = kind; this.state.whoSet ||= defaultWho(); this.loop(true); }
  setWho(s) { setWho(this.state, s); this.loop(true); }
  start() { if (this.state.kind === 'who') { const go = startWho(this.state, this.content.who, Date.now()); this.loop(true); return go; } const ok = E.startMatch(this.state, this.content, Date.now(), { avoid: this.avoidSet(), blocked: this.blockedKeys() }); this.loop(true); return ok; }
  rematch() { if (this.state.kind === 'who') { this.state.phase = 'lobby'; return this.start(); } const ok = E.rematch(this.state, this.content, Date.now(), { avoid: this.avoidSet(), blocked: this.blockedKeys() }); this.loop(true); return ok; }
  endMatch() { E.endMatch(this.state); this.loop(true); }
  setSettings(s) { E.setSettings(this.state, s || {}); this.loop(true); }
  kick(id) {
    E.kick(this.state, id);
    for (const [c, info] of this.conns) if (info.id === id && id !== this.state.hostId) { c.send({ t: 'refused', reason: 'kicked' }); this.conns.delete(c); setTimeout(() => { try { c.close(); } catch { } }, 300); }
    this.loop(true);
  }
  lock(on) { E.setLock(this.state, on); this.loop(true); }
  skip() { if (this.state.kind === 'who') skipWho(this.state, this.content.who, Date.now()); else E.skip(this.state, Date.now()); this.loop(true); }
  pause(on) { E.pause(this.state, on); this.loop(true); }
}
