// Game sounds made in the browser (no files): short, quiet, and one button turns them off.
const KEY = 'mtch.sfx';
let ctx = null, out = null;
export const soundOn = () => localStorage.getItem(KEY) !== 'off';
export function setSound(on) { localStorage.setItem(KEY, on ? 'on' : 'off'); if (on) { unlockSound(); play('tap'); } }
// browsers allow sound only after a tap
export function unlockSound() {
  if (!soundOn()) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!ctx) { ctx = new AC(); out = ctx.createGain(); out.gain.value = 0.32; out.connect(ctx.destination); }
    if (ctx.state === 'suspended') ctx.resume();
  } catch { ctx = null; }
}
function note(f, { to = f, at = 0, dur = 0.12, gain = 0.5, type = 'sine' } = {}) {
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.03);
}
let noise = null;
function air({ at = 0, dur = 0.3, gain = 0.3, from = 900, to = 900, q = 0.8 } = {}) { // filtered noise: a kick, the net, the crowd
  if (!noise) { noise = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const t = ctx.currentTime + at, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise; f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + dur * 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(out); s.start(t); s.stop(t + dur + 0.05);
}
const whistle = (at, dur) => { note(2350, { to: 2420, at, dur, gain: 0.16, type: 'square' }); note(2480, { to: 2390, at, dur, gain: 0.12, type: 'square' }); };
const SOUNDS = {
  tap: () => note(520, { to: 420, dur: 0.06, gain: 0.3, type: 'triangle' }),
  kick: () => { note(150, { to: 55, dur: 0.12, gain: 0.9 }); air({ dur: 0.07, gain: 0.5, from: 1800, to: 500 }); },
  goal: () => { [523, 659, 784, 1047].forEach((f, i) => note(f, { at: 0.12 + i * 0.07, dur: 0.2, gain: 0.34, type: 'triangle' })); air({ at: 0.1, dur: 1.1, gain: 0.34, from: 700, to: 1150, q: 0.5 }); },
  miss: () => { note(150, { to: 70, at: 0.1, dur: 0.16, gain: 0.8 }); note(233, { at: 0.2, dur: 0.16, gain: 0.25, type: 'triangle' }); note(196, { at: 0.36, dur: 0.28, gain: 0.25, type: 'triangle' }); },
  tick: () => note(990, { dur: 0.045, gain: 0.22, type: 'square' }),
  start: () => whistle(0, 0.28),
  end: () => { whistle(0, 0.18); whistle(0.26, 0.18); whistle(0.52, 0.5); },
  star: i => note([784, 988, 1319][i] || 784, { dur: 0.3, gain: 0.4, type: 'triangle' }),
  help: () => { air({ dur: 0.18, gain: 0.3, from: 2600, to: 700 }); },
  join: () => { note(587, { dur: 0.1, gain: 0.25, type: 'triangle' }); note(880, { at: 0.09, dur: 0.14, gain: 0.25, type: 'triangle' }); },
  up: () => [523, 659, 784, 1047, 1319].forEach((f, i) => note(f, { at: i * 0.09, dur: 0.32, gain: 0.3, type: 'triangle' })),
};
export function play(name, arg) {
  (window.__sfx ||= []).push(name); // for the tests
  if (!soundOn() || !ctx || ctx.state !== 'running') return;
  try { SOUNDS[name]?.(arg); } catch { }
}
addEventListener('pointerdown', unlockSound, { capture: true, passive: true });
addEventListener('keydown', unlockSound, { capture: true });
