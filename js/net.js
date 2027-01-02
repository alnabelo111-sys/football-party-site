// Room networking. The host's phone runs the match. The messages go through a small server of ours (rooms/server.js),
// so it does not matter whether the phones' networks let them find each other. When the server cannot be reached or
// had enough for the day, the phones connect directly (WebRTC via PeerJS's free public broker).

const PREFIX = 'mtch-shla-'; // namespaced so our room ids never collide with other PeerJS apps

class Emitter {
  constructor() { this.h = {}; }
  on(e, f) { (this.h[e] ||= []).push(f); return this; }
  emit(e, ...a) { for (const f of this.h[e] || []) f(...a); }
}

// ---------------- PeerJS ----------------
function peerOpts() {
  return { debug: 0, config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }] } };
}
const NET = ['network', 'server-error', 'socket-error', 'socket-closed'];
// the phone was asleep, in another app (sending the link), or changed from Wi-Fi to mobile data: look at the connection at once
function onWake(f) {
  let hidden = 0;
  const see = () => { if (document.hidden) hidden = Date.now(); else { f(hidden ? Date.now() - hidden : 0); hidden = 0; } }, on = () => f(1e9);
  document.addEventListener('visibilitychange', see); window.addEventListener('online', on); window.addEventListener('pageshow', see);
  return () => { document.removeEventListener('visibilitychange', see); window.removeEventListener('online', on); window.removeEventListener('pageshow', see); };
}
class PeerHost extends Emitter {
  constructor(code) {
    super();
    this.code = code;
    this.tries = 0;
    this.off = onWake(away => {
      if (this.closed) return;
      // the broker forgets a phone that was silent for a minute, and the phone may not notice: register again (friends stay connected)
      if (this.peer.destroyed) this.again(0); else if (this.peer.disconnected) this.back(); else if (away > 20000 && this.peer.open) this.peer.disconnect();
    });
    this.open();
  }
  back() { try { if (!this.closed && this.peer.disconnected && !this.peer.destroyed) this.peer.reconnect(); } catch { } }
  again(ms) { clearTimeout(this.timer); this.timer = setTimeout(() => { if (!this.closed) { try { this.peer.destroy(); } catch { } this.open(); } }, ms); }
  open() {
    const peer = this.peer = new window.Peer(PREFIX + this.code.toLowerCase(), peerOpts());
    peer.on('open', () => { this.tries = 0; this.emit('ready'); });
    peer.on('connection', conn => {
      const c = new Emitter();
      c.send = m => { try { conn.open && conn.send(JSON.stringify(m)); } catch { } };
      c.close = () => conn.close();
      conn.on('open', () => this.emit('conn', c));
      conn.on('data', d => { try { c.emit('data', JSON.parse(d)); } catch { } });
      conn.on('close', () => c.emit('close'));
      conn.on('error', () => c.emit('close'));
    });
    peer.on('error', err => {
      if (this.closed || peer !== this.peer) return;
      // after a reload the broker may still hold our old id for a little while: retry
      if (err.type === 'unavailable-id' && this.tries++ < 40) { this.emit('status', 'reclaiming'); this.again(2500); }
      else if (NET.includes(err.type)) { this.emit('status', 'offline'); if (peer.destroyed) this.again(3000); }
      else if (!['peer-unavailable', 'webrtc'].includes(err.type)) this.emit('status', 'error:' + err.type); // one friend's trouble is not the room's
    });
    peer.on('disconnected', () => { if (this.closed || peer !== this.peer) return; this.emit('status', 'offline'); setTimeout(() => (peer.destroyed ? this.again(0) : this.back()), 1500); });
  }
  destroy() { this.closed = true; this.off(); clearTimeout(this.timer); try { this.peer.destroy(); } catch { } }
}
const TRIES = 3; // failed tries before the screen says why; it goes on trying after that
class PeerGuest extends Emitter {
  constructor(code) {
    super();
    this.code = code;
    this.attempts = 0;
    this.off = onWake(() => { if (!this.closed && !this.conn?.open && !this.busy) this.again(0); });
    this.connect();
  }
  again(ms) { clearTimeout(this.timer); this.timer = setTimeout(() => this.connect(), ms); }
  // every try is a fresh start: a new line to the broker, then to the host
  connect() {
    if (this.closed) return;
    try { this.peer?.destroy(); } catch { }
    this.attempts++; this.busy = true;
    const peer = this.peer = new window.Peer(peerOpts());
    let conn = null, opened = false, settled = false, answered = false, limit = 0;
    const fail = why => {
      if (settled || this.closed) return;
      settled = true; this.busy = false; clearTimeout(limit);
      try { peer.destroy(); } catch { }
      // blocked: the host answered, but the two networks let no direct line through
      if (why === 'offline') this.emit('status', 'offline'); else if (answered || this.attempts >= TRIES) this.emit('status', answered ? 'blocked' : 'no-host');
      this.again(this.attempts < TRIES ? 1500 : 5000);
    };
    const wait = (ms, why) => { clearTimeout(limit); limit = setTimeout(() => { if (conn?.peerConnection?.remoteDescription && !answered) { answered = true; wait(12000); } else fail(why); }, ms); };
    wait(12000, 'offline');
    peer.on('error', err => { if (err.type === 'peer-unavailable') fail(); else if (NET.includes(err.type) && !opened) fail('offline'); });
    peer.on('open', () => {
      if (settled || conn) return;
      conn = this.conn = peer.connect(PREFIX + this.code.toLowerCase(), { reliable: true });
      wait(8000);
      conn.on('open', () => { if (settled) return; opened = settled = true; this.busy = false; clearTimeout(limit); this.attempts = 0; this.emit('open'); });
      conn.on('data', d => { try { this.emit('data', JSON.parse(d)); } catch { } });
      conn.on('close', () => {
        if (this.closed || this.conn !== conn) return;
        if (!opened) { if (conn.peerConnection?.remoteDescription) answered = true; fail(); return; }
        opened = false; this.emit('status', 'reconnecting'); this.again(1500);
      });
    });
  }
  send(m) { try { this.conn?.open && this.conn.send(JSON.stringify(m)); } catch { } }
  destroy() { this.closed = true; this.off(); clearTimeout(this.timer); try { this.peer.destroy(); } catch { } }
}

// ---------------- through our server ----------------
// the site's own address uses the real server; on this PC a test can name one (localStorage 'mtch.rooms')
// '#phones' after it: the game stays on the host's phone, as when the server has had enough
const NAMED = (() => { try { return location.hostname === 'football.getaniport.com' ? 'wss://rooms.getaniport.com' : /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? localStorage.getItem('mtch.rooms') || '' : ''; } catch { return ''; } })();
const SERVER = NAMED.split('#')[0];
export const GROUPS_AT = NAMED.includes('#phones') ? '' : SERVER.replace(/^ws/, 'http'); // the groups' pages ask here (js/shilla.js)
export const ON_SERVER = !!SERVER && !NAMED.includes('#phones');
export const CLOSED = { replaced: 4001, taken: 4003, full: 4008, busy: 4009, limit: 4029 };
const random = () => [...crypto.getRandomValues(new Uint8Array(12))].map(n => n.toString(16).padStart(2, '0')).join('');
function kept(store, k) { try { let v = store.getItem(k); if (!v) store.setItem(k, v = random()); return v; } catch { return random(); } }
// a clock that goes on when the page is behind another one (a browser slows the clocks of a hidden page down to once a minute)
export function every(ms, f) {
  try {
    const url = URL.createObjectURL(new Blob([`setInterval(()=>postMessage(0),${ms})`], { type: 'text/javascript' })), w = new Worker(url);
    URL.revokeObjectURL(url);
    let slow = 0; w.onmessage = f; w.onerror = () => { slow ||= setInterval(f, ms); };
    return () => { w.terminate(); clearInterval(slow); };
  } catch { const t = setInterval(f, ms); return () => clearInterval(t); }
}
export const myKey = () => kept(localStorage, 'mtch.hostkey'), myTab = () => kept(sessionStorage, 'mtch.tab');
// one line to the server: says when it is up, what it hears and when it ends; opens again by itself
export class Line extends Emitter {
  // pulse: speaks up every 12 seconds even while it hears enough, so the server knows this phone is there
  constructor(path, words = [], { pulse = false } = {}) {
    super();
    this.pulse = pulse;
    this.path = path; this.words = ['mtch1', ...words]; this.fails = 0;
    this.stop = every(4000, () => this.beat());
    this.off = onWake(() => { if (this.closed) return; if (this.ws?.readyState === 1) this.ask(3000); else if (this.ws?.readyState !== 0) this.open(); });
    this.open();
  }
  open() {
    if (this.closed) return;
    clearTimeout(this.timer); this.asked = 0;
    let ws; try { ws = this.ws = new WebSocket(SERVER + this.path, this.words); } catch { this.end(null, 0); return; }
    const mine = f => e => { if (this.ws === ws && !this.closed) f(e); };
    this.late = setTimeout(mine(() => { if (ws.readyState !== 1) this.end(ws, 0); }), 8000);
    ws.onopen = mine(() => { clearTimeout(this.late); this.heard = Date.now(); this.emit('up'); });
    ws.onmessage = mine(e => { this.heard = Date.now(); this.asked = 0; this.fails = 0; if (/^~x\d{4}$/.test(e.data)) this.end(ws, +e.data.slice(2)); else if (e.data !== '~p') this.emit('say', e.data); });
    ws.onclose = mine(e => this.end(ws, e.code));
  }
  end(ws, code) {
    clearTimeout(this.late); this.ws = null; try { ws?.close(); } catch { }
    const wait = code === CLOSED.limit || code === CLOSED.taken || code === CLOSED.full ? 300000 : code === CLOSED.busy ? 2500 : Math.min(30000, 1000 * 2 ** this.fails++);
    this.emit('down', code);
    if (this.closed || code === CLOSED.replaced) return;
    this.timer = setTimeout(() => this.open(), wait);
  }
  // no word for a while: ask; still no word: the line is dead, however open it looks
  beat() {
    if (this.closed || !this.ws || this.ws.readyState === 0) return;
    if (this.ws.readyState > 1) { this.end(this.ws, 0); return; }
    if (this.pulse && !this.asked && Date.now() - (this.said || 0) > 11000) { this.said = Date.now(); this.send('~p'); }
    if (this.asked) { if (Date.now() - this.asked > 8000) this.end(this.ws, 0); } else if (Date.now() - this.heard > 14000) this.ask(0);
  }
  ask(ms) {
    const ws = this.ws; this.asked ||= Date.now(); try { ws.send('~p'); } catch { }
    if (ms) setTimeout(() => { if (!this.closed && this.ws === ws && this.asked) this.end(ws, 0); }, ms);
  }
  send(m) { try { if (this.ws?.readyState === 1) this.ws.send(m); } catch { } }
  close() { this.closed = true; this.stop(); this.off(); clearTimeout(this.timer); clearTimeout(this.late); try { this.ws?.close(); } catch { } }
}
const PIECE = 200000;
class ServerHost extends Emitter {
  constructor(code) {
    super();
    this.conns = new Map(); this.out = [];
    this.line = new Line(`/r/${code.toLowerCase()}?as=host`, [myKey(), myTab()]);
    this.line.on('up', () => this.emit('ready'));
    this.line.on('say', d => {
      let m; try { m = JSON.parse(d); } catch { return; }
      if (m.o) { this.gone(m.o); this.emit('conn', this.add(m.o)); }
      else if (m.x) this.gone(m.x);
      else if (m.m) { try { this.conns.get(m.m)?.emit('data', JSON.parse(m.d)); } catch { } }
    });
    this.line.on('down', code => { this.out = []; for (const id of [...this.conns.keys()]) this.gone(id); this.emit('down', code); });
  }
  add(id) {
    const c = new Emitter(); this.conns.set(id, c);
    c.send = m => {
      if (this.conns.get(id) !== c) return;
      // a newer picture of the game takes the place of one that has not left yet
      const d = JSON.stringify(m), old = m.t === 'view' && this.out.find(x => x.id === id && x.view);
      if (old) old.d = d; else this.out.push({ id, d, view: m.t === 'view' });
      this.timer ||= setTimeout(() => this.flush(), this.conns.size > 12 ? 60 : 0);
    };
    c.close = () => { if (this.conns.get(id) !== c) return; this.flush(); this.conns.delete(id); this.line.send(JSON.stringify({ x: id })); };
    return c;
  }
  gone(id) { const c = this.conns.get(id); if (c) { this.conns.delete(id); c.emit('close'); } }
  // everything that is waiting, in one message (in pieces when it is long); the same words for many are sent once
  flush() {
    clearTimeout(this.timer); this.timer = 0;
    let s = [], size = 0; const send = () => { if (s.length) this.line.send(JSON.stringify({ s })); s = []; size = 0; };
    for (const { id, d } of this.out) {
      const same = s.length && s[s.length - 1][1] === d ? s[s.length - 1] : null;
      if (same) { same[0].push(id); continue; }
      if (size && size + d.length > PIECE) send();
      s.push([[id], d]); size += d.length;
    }
    send(); this.out = [];
  }
  destroy() { this.flush(); clearTimeout(this.timer); this.line.close(); }
}
class ServerGuest extends Emitter {
  constructor(code) {
    super();
    this.line = new Line(`/r/${code.toLowerCase()}?as=guest`, [myTab()]);
    this.line.on('say', d => {
      if (d === '~host') { this.up = true; this.at = Date.now(); this.emit('open'); }
      else if (d === '~none') this.emit('none');
      else if (d === '~gone') this.lost();
      else if (this.up) { this.at = Date.now(); try { this.emit('data', JSON.parse(d)); } catch { } }
    });
    this.line.on('down', () => { if (this.up) this.lost(); else this.emit('fail'); });
    // the host has been silent: is he still there?
    this.stop = every(10000, () => { if (this.up && Date.now() - this.at > 20000) this.line.send('~?'); });
  }
  lost() { if (this.up) { this.up = false; this.emit('lost'); } }
  send(m) { if (this.up) this.line.send(JSON.stringify(m)); }
  destroy() { this.stop(); this.line.close(); }
}

// ---------------- both ways together ----------------
// the host can be reached both ways as long as one of them works
class Host extends Emitter {
  constructor(code) {
    super();
    this.up = { server: false, direct: false }; this.said = 'connecting';
    this.server = new ServerHost(code); this.direct = new PeerHost(code);
    const ready = k => () => { this.up[k] = true; this.said = 'ready'; this.emit('ready'); };
    const down = (k, s) => { this.up[k] = false; if (!this.up.server && !this.up.direct && this.said !== s) { this.said = s; this.emit('status', s); } };
    this.server.on('ready', ready('server')).on('conn', c => this.emit('conn', c));
    this.server.on('down', code => { this.up.server = false; if (code === CLOSED.busy) down('server', 'reclaiming'); else if (this.said === 'ready') down('server', 'offline'); });
    this.direct.on('ready', ready('direct')).on('conn', c => this.emit('conn', c)).on('status', s => down('direct', s));
  }
  destroy() { this.server.destroy(); this.direct.destroy(); }
}
// a friend goes through the server; the direct way starts when the server does not bring him in soon, and the first one in stays
class Guest extends Emitter {
  constructor(code) { super(); this.code = code; this.link = null; this.viaServer(); }
  viaServer() {
    clearTimeout(this.timer); this.none = false; this.server?.destroy();
    const s = this.server = new ServerGuest(this.code), mine = f => x => { if (this.server === s && !this.closed) f(x); };
    this.timer = setTimeout(() => this.viaPhone(), 4000);
    s.on('open', mine(() => this.win(s))).on('data', mine(d => { if (this.link === s) this.emit('data', d); }));
    s.on('none', mine(() => { this.none = true; this.viaPhone(); clearTimeout(this.sayTimer); this.sayTimer = setTimeout(() => { if (!this.link && this.none && !this.closed) this.emit('status', 'no-host'); }, 5000); }));
    s.on('fail', mine(() => { this.none = false; if (!this.link) this.viaPhone(); }));
    s.on('lost', mine(() => { if (this.link !== s) return; this.link = null; this.emit('status', 'reconnecting'); clearTimeout(this.timer); this.timer = setTimeout(() => this.viaPhone(), 4000); }));
  }
  viaPhone() {
    if (this.closed || this.link || this.direct) return;
    const p = this.direct = new PeerGuest(this.code), mine = f => x => { if (this.direct === p && !this.closed) f(x); };
    p.on('open', mine(() => this.win(p))).on('data', mine(d => { if (this.link === p) this.emit('data', d); }));
    p.on('status', mine(s => {
      if (this.link === p) { this.link = null; this.emit('status', s); this.viaServer(); }
      else if (!this.link && !(this.none && s !== 'blocked')) this.emit('status', s); // the server knows better whether the host is there
    }));
  }
  win(l) {
    const other = l === this.server ? 'direct' : 'server';
    this.link = l; clearTimeout(this.timer); clearTimeout(this.sayTimer);
    const o = this[other]; this[other] = null; o?.destroy();
    this.emit('open');
  }
  send(m) { this.link?.send(m); }
  destroy() { this.closed = true; clearTimeout(this.timer); clearTimeout(this.sayTimer); this.server?.destroy(); this.direct?.destroy(); }
}

export const createHost = code => (SERVER ? new Host(code) : new PeerHost(code));
export const createGuest = code => (SERVER ? new Guest(code) : new PeerGuest(code));
