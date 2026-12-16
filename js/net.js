// Room networking. The host's phone runs the match; friends connect to it directly (WebRTC via PeerJS's
// free public broker). No server of our own, no sign-up.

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
class PeerHost extends Emitter {
  constructor(code) {
    super();
    this.code = code;
    this.tries = 0;
    this.open();
  }
  open() {
    this.peer = new window.Peer(PREFIX + this.code.toLowerCase(), peerOpts());
    this.peer.on('open', () => { this.tries = 0; this.emit('ready'); });
    this.peer.on('connection', conn => {
      const c = new Emitter();
      c.send = m => { try { conn.open && conn.send(JSON.stringify(m)); } catch { } };
      c.close = () => conn.close();
      conn.on('open', () => this.emit('conn', c));
      conn.on('data', d => { try { c.emit('data', JSON.parse(d)); } catch { } });
      conn.on('close', () => c.emit('close'));
      conn.on('error', () => c.emit('close'));
    });
    this.peer.on('error', err => {
      // after a reload the broker may still hold our old id for a little while: retry
      if (err.type === 'unavailable-id' && this.tries++ < 12) {
        this.emit('status', 'reclaiming');
        this.peer.destroy();
        setTimeout(() => this.open(), 2500);
      } else if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error') {
        this.emit('status', 'offline');
      } else this.emit('status', 'error:' + err.type);
    });
    this.peer.on('disconnected', () => { this.emit('status', 'offline'); setTimeout(() => { try { this.peer.reconnect(); } catch { } }, 2000); });
  }
  destroy() { try { this.peer.destroy(); } catch { } }
}
class PeerGuest extends Emitter {
  constructor(code) {
    super();
    this.code = code;
    this.closed = false;
    this.attempts = 0;
    this.peer = new window.Peer(peerOpts());
    this.peer.on('open', () => this.connect());
    // Host not there: retry a few times (it may be reloading), then say so and stop.
    // PeerJS only reports "peer-unavailable" for the first try, so every attempt also has its own time limit.
    this.peer.on('error', err => {
      if (err.type === 'peer-unavailable') this.failed?.();
      else if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error') this.emit('status', 'offline');
    });
    this.peer.on('disconnected', () => { if (!this.closed) setTimeout(() => { try { this.peer.reconnect(); } catch { } }, 2000); });
  }
  connect() {
    if (this.closed || this.gaveUp) return;
    this.attempts++;
    const conn = this.peer.connect(PREFIX + this.code.toLowerCase(), { reliable: true });
    this.conn = conn;
    let opened = false, settled = false;
    const fail = () => {
      if (settled || opened || this.closed) return;
      settled = true; clearTimeout(limit);
      try { conn.close(); } catch { }
      if (this.attempts < 4) setTimeout(() => this.connect(), 2000);
      else { this.gaveUp = true; this.emit('status', 'no-host'); }
    };
    const limit = setTimeout(fail, 5000);
    this.failed = fail;
    conn.on('open', () => { opened = true; settled = true; clearTimeout(limit); this.attempts = 0; this.emit('open'); });
    conn.on('data', d => { try { this.emit('data', JSON.parse(d)); } catch { } });
    conn.on('close', () => {
      if (this.closed || !opened || this.conn !== conn) return;
      this.emit('status', 'reconnecting');
      setTimeout(() => this.connect(), 2000);
    });
  }
  send(m) { try { this.conn?.open && this.conn.send(JSON.stringify(m)); } catch { } }
  destroy() { this.closed = true; try { this.peer.destroy(); } catch { } }
}

export const createHost = code => new PeerHost(code);
export const createGuest = code => new PeerGuest(code);
