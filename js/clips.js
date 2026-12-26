// Clip recorder for the stream screen: every round (question, countdown, answer) becomes a short vertical clip for
// TikTok, Reels or Shorts. The card is drawn here from the round itself, so it is sharp whatever the window's size,
// nothing on the screen is filmed (no permission needed) and nothing is uploaded.
import { question, small, roundImages } from './rounds-ui.js';
import { CAREER_SPAN, CLEAR_SPAN, TILES } from './questions.js';
import { GAME_INFO } from './demos.js';
import { sectionOf } from './solo.js';
import { kitSVG } from './icons.js';

const W = 720, H = 1280, FPS = 30;
const TAIL_MS = 3500;             // keep recording this long after the answer shows
const KEEP = 12;                  // clips kept in memory (the oldest goes first)

let rec = null;                   // { canvas, ctx, timer, recorder, key, stopAt, m, openAt }
const clips = [];
let onChange = () => { };

export const clipsSupported = () => !!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream && window.CanvasRenderingContext2D?.prototype.roundRect);
export const clipsOn = () => !!rec;
export const clipList = () => clips.slice();

const TYPE = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(t => window.MediaRecorder?.isTypeSupported?.(t)) || '';
export const clipExt = () => (TYPE.startsWith('video/mp4') ? 'mp4' : 'webm');

export function startClips(changed) {
  onChange = changed || onChange;
  if (rec) return;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  rec = { canvas, ctx: canvas.getContext('2d'), timer: setInterval(draw, 1000 / FPS), recorder: null, key: null, stopAt: 0, m: null, openAt: 0 };
  onChange();
}
export function stopClips() {
  if (!rec) return;
  finish();
  clearInterval(rec.timer);
  rec = null;
  onChange();
}

// called on every view of the stream screen: a question starts a clip, its answer ends it.
// elapsed: how long the question has been open, by the room's clock
export function clipTick(v, elapsed = 0) {
  if (!rec) return;
  const m = v.phase === 'playing' ? v.match : null, key = m && `${m.no}:${m.ri}`;
  if (m?.stage === 'q' && m.round && rec.key !== key) { finish(); begin(key, m, elapsed); }
  else if (rec.key === key && m?.round && m.stage !== 'intro') rec.m = m;
  if (rec.recorder && !rec.stopAt && (rec.key !== key || m.stage === 'reveal')) rec.stopAt = performance.now() + TAIL_MS;
}

function begin(key, m, elapsed) {
  const chunks = [], started = Date.now();
  const r = new MediaRecorder(rec.canvas.captureStream(FPS), { ...(TYPE ? { mimeType: TYPE } : {}), videoBitsPerSecond: 4_000_000 });
  const clip = { label: `جولة ${m.ri + 1} من ${m.n} · ${GAME_INFO[m.round.k]?.name || ''}`, round: m.ri + 1, at: started };
  r.ondataavailable = e => e.data.size && chunks.push(e.data);
  r.onstop = () => {
    if (!chunks.length) return;
    clips.push({ ...clip, blob: new Blob(chunks, { type: r.mimeType || TYPE || 'video/webm' }), secs: Math.round((Date.now() - started) / 1000) });
    while (clips.length > KEEP) clips.shift();
    onChange();
  };
  Object.assign(rec, { recorder: r, key, stopAt: 0, m, openAt: performance.now() - elapsed });
  roundImages(m.round).forEach(pic);
  draw();
  r.start(1000);
}
function finish() {
  if (rec?.recorder && rec.recorder.state !== 'inactive') rec.recorder.stop();
  if (rec) { rec.recorder = null; rec.stopAt = 0; }
}

// ================= the card =================
const INK = '#0E1B33', MUTED = '#5B6780', LINE = '#CFD7E4', SOFT = '#EDF1F8', GOOD = '#1F9D5E', WHITE = '#FFFFFF', BLUE = '#1747D1';
const COLOURS = { pics: ['#1747D1', '#0E2F8F'], players: ['#8E1C40', '#5C0F29'], facts: ['#0B5C72', '#063C4B'] };
const PAD = 24, X = 28, CW = W - 2 * X, IX = X + PAD, IW = CW - 2 * PAD;
// how tall each clue is; the choices share what is left
const CLUE = { photo: 450, crest: 400, ground: 385, guess: 340, grid: 480, odd: 200, flag: 370, older: 0, story: 380, quote: 340 };
const pathHeight = n => { const rows = Math.ceil(n / 4); return Math.min(440, rows * 150 + (rows - 1) * 10); };
const clueHeight = rd => (rd.k === 'career' ? pathHeight(rd.clubs.length) : rd.k === 'missing' ? 112 + Math.min(330, pathHeight(rd.clubs.length)) : CLUE[rd.k] ?? 300);

const pics = new Map();
function pic(url) {               // null until it has loaded
  if (!url) return null;
  let i = pics.get(url);
  if (!i) {
    i = new Image();
    if (/^https:/.test(url)) { i.crossOrigin = 'anonymous'; i.referrerPolicy = 'no-referrer'; } // a picture without this would lock the canvas
    i.src = url; pics.set(url, i);
    if (pics.size > 200) pics.delete(pics.keys().next().value);
  }
  return i.complete && i.naturalWidth ? i : null;
}
const kit = colours => 'data:image/svg+xml,' + encodeURIComponent(kitSVG(colours || ['#8A94A6', '#D9DEE7']).replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"'));
const badge = (c, px = 96) => pic(c?.logo ? small(c.logo, px) : kit(c?.colours));

const font = (size, weight = 700) => `${weight} ${size}px "Readex Pro", Tahoma, sans-serif`;
const arabic = s => /[\u0600-\u06FF]/.test(s);
// "played in <b dir=ltr>Tottenham</b>" as plain text, the English name kept together
const name = s => `\u2068${String(s).replace(/ /g, '\u00A0')}\u2069`;
const plain = html => { const d = document.createElement('div'); d.innerHTML = html.replace(/<b[^>]*>(.*?)<\/b>/g, (_, s) => name(s)); return d.textContent; };

// text in a box: wrapped, centred, smaller until it fits
function text(ctx, s, x, y, w, h, { size = 30, weight = 700, color = INK, lead = 1.4, least = 15 } = {}) {
  s = String(s ?? '').trim(); if (!s) return;
  let rows, px = size;
  for (; ; px -= 1) {
    ctx.font = font(px, weight); rows = [];
    for (const word of s.split(/[ \n]+/)) { const t = rows.length ? rows.at(-1) + ' ' + word : word; if (rows.length && ctx.measureText(t).width <= w) rows[rows.length - 1] = t; else rows.push(word); }
    if (px <= least || (rows.length * px * lead <= h && rows.every(r => ctx.measureText(r).width <= w))) break;
  }
  ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.direction = arabic(s) ? 'rtl' : 'ltr';
  rows.forEach((r, i) => ctx.fillText(r, x + w / 2, y + h / 2 + (i - (rows.length - 1) / 2) * px * lead, w));
}
function box(ctx, x, y, w, h, r, fill, stroke, line = 2, dash = []) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.setLineDash(dash); ctx.lineWidth = line; ctx.strokeStyle = stroke; ctx.stroke(); ctx.setLineDash([]); }
}
// like object-fit: cover, looking at the top of the picture (faces); blur in pixels
function cover(ctx, i, x, y, w, h, r = 0, { top = .04, blur = 0 } = {}) {
  ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.clip();
  ctx.fillStyle = SOFT; ctx.fillRect(x, y, w, h);
  if (i) {
    const k = Math.max(w / i.naturalWidth, h / i.naturalHeight), iw = i.naturalWidth * k, ih = i.naturalHeight * k;
    const at = [x + (w - iw) / 2, y + (h - ih) * top, iw, ih];
    if (blur < .5) ctx.drawImage(i, ...at);
    else if ('filter' in ctx) { ctx.filter = `blur(${blur}px)`; ctx.drawImage(i, ...at); }
    else { // no canvas filters (Safari): shrink and stretch
      const t = cover.t ||= document.createElement('canvas'), q = 1 / (1 + blur * .5);
      t.width = Math.max(3, iw * q); t.height = Math.max(3, ih * q);
      t.getContext('2d').drawImage(i, 0, 0, t.width, t.height); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(t, ...at);
    }
  }
  ctx.restore();
}
function contain(ctx, i, x, y, w, h) {
  if (!i) return;
  const k = Math.min(w / i.naturalWidth, h / i.naturalHeight), iw = i.naturalWidth * k, ih = i.naturalHeight * k;
  ctx.drawImage(i, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
}

const clue = {
  photo(ctx, rd, y, h, t, done) {
    const p = Math.min(1, t / (rd.ms * CLEAR_SPAN)), w = h * .8;
    cover(ctx, pic(rd.img), (W - w) / 2, y, w, h, 24, { blur: done ? 0 : 1.5 * (p < .55 ? 30 - 19 * p / .55 : 11 * (1 - (p - .55) / .45)) });
  },
  crest(ctx, rd, y, h, t, done) {
    const x = (W - h) / 2, s = h / 3, step = (rd.ms * CLEAR_SPAN) / (TILES - 1);
    box(ctx, x, y, h, h, 24, WHITE, LINE);
    contain(ctx, pic(small(rd.logo, 300)), x + h * .07, y + h * .07, h * .86, h * .86);
    if (done) return;
    ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, h, h, 24); ctx.clip();
    for (let i = 0; i < TILES; i++) {
      ctx.globalAlpha = 1 - Math.max(0, Math.min(1, (t - rd.order.indexOf(i) * step) / 350));
      box(ctx, x + (2 - i % 3) * s, y + Math.floor(i / 3) * s, s, s, 0, INK, 'rgba(255,255,255,.28)');
    }
    ctx.restore();
  },
  ground(ctx, rd, y, h, t, done) {
    cover(ctx, pic(rd.img), IX, y, IW, h, 24, { top: .5 });
    if (done && rd.rv?.ground) { box(ctx, IX, y + h - 62, IW, 62, [0, 0, 24, 24], 'rgba(14,27,51,.85)'); text(ctx, rd.rv.ground, IX + 16, y + h - 62, IW - 32, 62, { color: WHITE, size: 28 }); }
  },
  path(ctx, list, y, h) { // the clubs in order, right to left: { club, shown, hole }
    const gap = 10, w = (IW - 3 * gap) / 4, rows = Math.ceil(list.length / 4), th = Math.min(150, (h - (rows - 1) * gap) / rows);
    const top = y + (h - rows * th - (rows - 1) * gap) / 2;
    list.forEach((c, i) => {
      const x = IX + IW - (i % 4 + 1) * w - (i % 4) * gap, cy = top + Math.floor(i / 4) * (th + gap);
      if (c.hole) box(ctx, x, cy, w, th, 16, c.club ? '#E2F4EA' : '#E6EDFC', c.club ? GOOD : BLUE, 4, c.club ? [] : [10, 8]);
      else box(ctx, x, cy, w, th, 16, c.shown ? WHITE : SOFT, LINE, 2, c.shown ? [] : [8, 7]);
      if (c.shown && c.club) { const s = Math.min(76, th - 58); contain(ctx, badge(c.club), x + (w - s) / 2, cy + 12, s, s); text(ctx, c.club.name, x + 6, cy + s + 14, w - 12, th - s - 18, { size: 19, least: 12, lead: 1.15 }); }
      else if (c.hole) text(ctx, '?', x, cy, w, th, { size: 56, color: BLUE });
    });
  },
  career(ctx, rd, y, h, t, done) {
    const step = (rd.ms * CAREER_SPAN) / Math.max(1, rd.clubs.length - 1);
    clue.path(ctx, rd.clubs.map((c, i) => ({ club: c, shown: done || t >= Math.round(i * step) })), y, h);
  },
  missing(ctx, rd, y, h, t, done) {
    clue.who(ctx, rd.player, y, 92);
    clue.path(ctx, rd.clubs.map((c, i) => (i === rd.hole ? { hole: true, shown: done, club: done ? rd.rv?.club : null } : { club: c, shown: true })), y + 112, h - 112);
  },
  who(ctx, p, y, s) { // face and name in one line
    ctx.font = font(36); const nw = Math.min(IW - s - 20, ctx.measureText(p.name).width + 8), x = (W - s - 20 - nw) / 2;
    cover(ctx, pic(p.img), x + nw + 20, y, s, s, s / 2);
    text(ctx, p.name, x, y, nw, s, { size: 36 });
  },
  flag(ctx, rd, y, h) { cover(ctx, pic(rd.player.img), (W - h + 70) / 2, y, h - 70, h - 70, (h - 70) / 2); text(ctx, rd.player.name, IX, y + h - 62, IW, 62, { size: 40 }); },
  odd(ctx, rd, y, h) { contain(ctx, badge(rd.club, 300), (W - h) / 2, y, h, h); },
  guess(ctx, rd, y, h, t, done) {
    const gap = 12, rh = (h - gap * (rd.clues.length - 1)) / rd.clues.length;
    rd.clues.forEach((c, i) => {
      const cy = y + i * (rh + gap), on = done || t >= rd.clueAt[i];
      box(ctx, IX, cy, IW, rh, 18, on ? WHITE : SOFT, on ? BLUE : LINE, on ? 3 : 2, on ? [] : [8, 7]);
      ctx.beginPath(); ctx.arc(IX + IW - 42, cy + rh / 2, 22, 0, 7); ctx.fillStyle = on ? BLUE : LINE; ctx.fill();
      text(ctx, i + 1, IX + IW - 64, cy, 44, rh, { size: 24, color: WHITE });
      if (on) text(ctx, c, IX + 16, cy, IW - 96, rh, { size: 32, least: 20 });
    });
  },
  grid(ctx, rd, y, h, t, done) {
    const b = rd.board, gap = 8, rw = 116, top = 92, ask = 50;
    const cw = (IW - rw - gap * b.cols.length) / b.cols.length, ch = (h - top - ask - gap * b.rows.length) / b.rows.length;
    const cx = j => IX + IW - rw - (j + 1) * (cw + gap), cy = i => y + top + gap + i * (ch + gap);
    const club = (c, x, yy, w, hh, s) => { contain(ctx, badge(c), x + (w - s) / 2, yy + 4, s, s); text(ctx, c.name, x, yy + s + 5, w, hh - s - 6, { size: 18, least: 12, lead: 1.1 }); };
    b.cols.forEach((c, j) => club(c, cx(j), y, cw, top, 54));
    b.rows.forEach((r, i) => {
      club(r, IX + IW - rw, cy(i), rw, ch, Math.min(58, ch - 40));
      b.cols.forEach((_, j) => {
        const f = b.filled.find(q => q.r === i && q.c === j), target = rd.cell[0] === i && rd.cell[1] === j;
        const show = f || (target && done ? rd.rv : null);
        if (!show) { box(ctx, cx(j), cy(i), cw, ch, 16, target ? '#E6EDFC' : WHITE, target ? BLUE : LINE, target ? 4 : 2); if (target) text(ctx, '?', cx(j), cy(i), cw, ch, { size: 52, color: BLUE }); return; }
        cover(ctx, pic(show.img), cx(j), cy(i), cw, ch, 16);
        box(ctx, cx(j), cy(i) + ch - 30, cw, 30, [0, 0, 16, 16], 'rgba(14,27,51,.85)'); text(ctx, show.name, cx(j) + 6, cy(i) + ch - 30, cw - 12, 30, { size: 17, least: 11, color: WHITE });
        if (target) box(ctx, cx(j), cy(i), cw, ch, 16, null, GOOD, 5);
      });
    });
    text(ctx, `لعب في ${name(b.rows[rd.cell[0]].name)} و ${name(b.cols[rd.cell[1]].name)}`, IX, y + h - ask + 6, IW, ask - 6, { size: 28, least: 18 });
  },
  story(ctx, rd, y, h, t, done) {
    box(ctx, IX, y, IW, h, 22, SOFT);
    const s = done && rd.rv?.score ? 76 : 0;
    text(ctx, rd.text, IX + 26, y + 14, IW - 52, h - 28 - s, { size: 34, weight: 500, lead: 1.55, least: 20 });
    if (s) text(ctx, rd.rv.score, IX, y + h - s - 10, IW, s, { size: 60 });
  },
  quote(ctx, rd, y, h) { box(ctx, IX, y, IW, h, 22, INK); text(ctx, `«${rd.text}»`, IX + 30, y + 16, IW - 60, h - 32, { size: 42, color: WHITE, lead: 1.5, least: 22 }); },
};

function choice(ctx, rd, m, i, x, y, w, h, faces) {
  const done = m.stage === 'reveal', right = done && i === rd.ans;
  ctx.save();
  if (done && !right) ctx.globalAlpha = .42;
  box(ctx, x, y, w, h, 20, right ? '#E2F4EA' : WHITE, LINE);
  const face = rd.optImg?.[i], logo = rd.optLogo?.[i], name = rd.opts[i], year = done && rd.rv?.years?.[i];
  if (faces) {
    const nh = 64 + (year ? 36 : 0);
    cover(ctx, pic(face), x, y, w, h - nh, [20, 20, 0, 0]);
    text(ctx, name, x + 10, y + h - nh + 2, w - 20, 58, { size: 28, least: 17, lead: 1.15 });
    if (year) text(ctx, year, x, y + h - 42, w, 36, { size: 28, color: BLUE });
  } else if (face || logo) {
    const s = Math.min(h - 24, 112);
    if (face) cover(ctx, pic(face), x + w - s - 12, y + (h - s) / 2, s, s, 16);
    else contain(ctx, pic(small(logo, 96)), x + w - s - 8, y + (h - s * .82) / 2, s * .82, s * .82);
    text(ctx, name, x + 12, y + 6, w - s - 34, h - 12, { size: 28, least: 15, lead: 1.2 });
  } else {
    const [teams, cup] = rd.k === 'story' ? name.split(' · ') : [name];
    text(ctx, teams, x + 14, y + 8, w - 28, cup ? h * .58 : h - 16, { size: 32, least: 18, lead: 1.2 });
    if (cup) text(ctx, cup, x + 14, y + h * .6, w - 28, h * .34, { size: 22, least: 14, weight: 500, color: MUTED });
  }
  const n = done && m.last?.picks?.[i];
  if (right) box(ctx, x, y, w, h, 20, null, GOOD, 6);
  if (n) { box(ctx, x - 8, y - 12, 48, 34, 17, right ? GOOD : WHITE, right ? null : LINE); text(ctx, n, x - 8, y - 12, 48, 34, { size: 21, color: right ? WHITE : MUTED }); }
  ctx.restore();
}

// one frame: brand and round, the question, a white card with the clue and the choices, then the countdown or the answer
function draw() {
  if (!rec?.recorder || !rec.m?.round) return;
  if (rec.stopAt && performance.now() >= rec.stopAt) return finish();
  const { ctx, m } = rec, rd = m.round, done = m.stage === 'reveal', t = done ? Infinity : performance.now() - rec.openAt;
  const [c1, c2] = COLOURS[sectionOf(rd.k)?.id] || [INK, '#1B3566'];
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, c1); g.addColorStop(1, c2);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // a pitch behind everything, like the covers of the games
  ctx.strokeStyle = 'rgba(255,255,255,.09)'; ctx.lineWidth = 4;
  ctx.strokeRect(18, 18, W - 36, H - 36); ctx.beginPath(); ctx.moveTo(18, H / 2); ctx.lineTo(W - 18, H / 2); ctx.stroke();
  for (const y of [18, H - 168]) ctx.strokeRect(W / 2 - 170, y, 340, 150);

  ctx.textBaseline = 'middle'; ctx.fillStyle = WHITE; ctx.direction = 'rtl';
  ctx.font = font(34); ctx.textAlign = 'right'; ctx.fillText('ماتش الشلة', W - X - 6, 64);
  ctx.font = font(26, 500); ctx.textAlign = 'left'; ctx.globalAlpha = .85; ctx.fillText(`${GAME_INFO[rd.k]?.name || ''} · ${m.ri + 1} من ${m.n}`, X + 6, 64); ctx.globalAlpha = 1;
  text(ctx, plain(question(rd)), X, 96, CW, 124, { size: 50, color: WHITE, lead: 1.25, least: 28 });

  const faces = rd.optImg?.length === rd.opts.length && (rd.k === 'odd' || rd.k === 'older'), pictured = rd.optImg?.length === rd.opts.length || rd.optLogo?.length === rd.opts.length;
  const ch = clueHeight(rd), room = 836 - 2 * PAD - (ch ? ch + 22 : 0) - 14, oh = Math.min(room / 2, faces ? 400 : pictured ? 170 : 160);
  const ph = 2 * PAD + (ch ? ch + 22 : 0) + 2 * oh + 14, py = 236 + (836 - ph) / 2;
  box(ctx, X, py, CW, ph, 34, '#F7F9FC');
  if (ch) clue[rd.k]?.(ctx, rd, py + PAD, ch, t, done);
  const ow = (IW - 14) / 2, oy = py + PAD + (ch ? ch + 22 : 0);
  rd.opts.slice(0, 4).forEach((_, i) => choice(ctx, rd, m, i, IX + (1 - i % 2) * (ow + 14), oy + Math.floor(i / 2) * (oh + 14), ow, oh, faces));

  if (done) {
    box(ctx, X, 1096, CW, 78, 39, GOOD);
    text(ctx, `الجواب: ${name((rd.rv?.name || rd.opts[rd.ans]).split(' · ')[0])}`, X + 30, 1096, CW - 60, 78, { size: 34, least: 18, color: WHITE });
  } else {
    const left = Math.max(0, 1 - t / Math.max(1, m.endsAt - m.stageStart)), bar = CW * left;
    box(ctx, X, 1100, CW, 16, 8, 'rgba(255,255,255,.25)'); if (bar > 16) box(ctx, X + CW - bar, 1100, bar, 16, 8, WHITE);
    text(ctx, 'جاوب قبل ما يخلص الوقت', X, 1126, CW, 50, { size: 28, weight: 500, color: WHITE });
  }
  text(ctx, location.host, X, 1192, CW, 44, { size: 28, color: 'rgba(255,255,255,.85)' });
}
