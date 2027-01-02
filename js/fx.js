// Paper confetti for a win, in the site's colours. Nothing moves for people who asked for less motion.
export function confetti({ count = 110, ms = 2600 } = {}) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.querySelector('.confetti')?.remove();
  const c = document.createElement('canvas');
  c.className = 'confetti'; c.setAttribute('aria-hidden', 'true');
  const dpr = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight;
  c.width = W * dpr; c.height = H * dpr;
  document.body.append(c);
  const x = c.getContext('2d'); x.scale(dpr, dpr);
  const cols = ['#1747D1', '#6B93FF', '#FFFFFF', '#E9B949', '#C8222B'];
  const bits = Array.from({ length: count }, (_, i) => ({ x: Math.random() * W, y: -20 - Math.random() * H * 0.35, w: 6 + Math.random() * 6, h: 8 + Math.random() * 8, vx: (Math.random() - 0.5) * 60, vy: 170 + Math.random() * 190, a: Math.random() * 6, va: (Math.random() - 0.5) * 9, col: cols[i % cols.length] }));
  let last = performance.now(); const t0 = last;
  const draw = now => {
    const dt = Math.min(0.05, (now - last) / 1000), age = now - t0; last = now;
    x.clearRect(0, 0, W, H);
    x.globalAlpha = Math.max(0, Math.min(1, (ms - age) / 500));
    for (const b of bits) {
      b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.va * dt;
      x.save(); x.translate(b.x, b.y); x.rotate(b.a); x.fillStyle = b.col; x.fillRect(-b.w / 2, (-b.h / 2) * Math.abs(Math.cos(b.a)), b.w, b.h * Math.abs(Math.cos(b.a)) + 1); x.restore();
    }
    if (age < ms && c.isConnected) requestAnimationFrame(draw); else c.remove();
  };
  requestAnimationFrame(draw);
}
