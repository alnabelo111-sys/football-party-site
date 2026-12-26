// Result pictures to share: drawn on a canvas in the browser (no server), in the site's own font and colours.
// On a phone the system share sheet opens with the picture and a "challenge me" link; on a computer the
// picture is saved and the text copied.
import { copy } from './ui.js';

const NAVY = '#0E1B33', NAVY_2 = '#1B3566', ACCENT = '#1747D1', WHITE = '#FFFFFF', MUTED = '#AEB8CC', GREEN = '#1F9D5E', RED = '#E0262F';
const W = 1080, H = 1080;

let logoP = null;
const logo = () => (logoP ||= new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = 'icons/icon.svg'; }));

async function fonts() {
  try { await Promise.all(['700 64px "Readex Pro"', '500 40px "Readex Pro"', '400 34px "Readex Pro"'].map(f => document.fonts.load(f, 'ماتش 0123'))); } catch { }
}
const font = (w, px) => `${w} ${px}px "Readex Pro", Tahoma, sans-serif`;
function text(ctx, s, x, y, { size = 40, weight = 500, color = WHITE, align = 'center', max = W - 160 } = {}) {
  ctx.font = font(weight, size); ctx.fillStyle = color; ctx.textAlign = align; ctx.direction = 'rtl';
  ctx.fillText(String(s), x, y, max);
}
function round(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function mark(ctx, x, y, s, ok) {
  round(ctx, x, y, s, s, 22); ctx.fillStyle = ok ? GREEN : RED; ctx.fill();
  ctx.strokeStyle = WHITE; ctx.lineWidth = 12; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath();
  if (ok) { ctx.moveTo(x + s * .27, y + s * .52); ctx.lineTo(x + s * .44, y + s * .68); ctx.lineTo(x + s * .74, y + s * .34); }
  else { ctx.moveTo(x + s * .32, y + s * .32); ctx.lineTo(x + s * .68, y + s * .68); ctx.moveTo(x + s * .68, y + s * .32); ctx.lineTo(x + s * .32, y + s * .68); }
  ctx.stroke();
}

// card: { kicker, title, big, unit, line, marks: [true,false,...], name, footer }
export async function resultImage(card) {
  await fonts();
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, NAVY); g.addColorStop(1, NAVY_2);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = ACCENT; ctx.fillRect(0, 0, W, 14);
  const img = await logo();
  if (img) ctx.drawImage(img, W - 80 - 84, 64, 84, 84);
  text(ctx, 'ماتش الشلة', W - 80 - 84 - 24, 122, { size: 46, weight: 700, align: 'right' });
  if (card.kicker) text(ctx, card.kicker, 80, 122, { size: 32, weight: 400, color: MUTED, align: 'left', max: 420 });
  text(ctx, card.title, W / 2, 290, { size: 64, weight: 700 });
  text(ctx, card.big, W / 2, 520, { size: 220, weight: 700 });
  if (card.unit) text(ctx, card.unit, W / 2, 590, { size: 40, weight: 500, color: MUTED });
  if (card.line) text(ctx, card.line, W / 2, 680, { size: 52, weight: 700 });
  const marks = card.marks || [];
  if (marks.length) {
    const s = 96, gap = 22, total = marks.length * s + (marks.length - 1) * gap;
    // right to left, like the questions
    marks.forEach((ok, i) => mark(ctx, W / 2 + total / 2 - (i + 1) * s - i * gap, 730, s, ok));
  }
  if (card.name) text(ctx, card.name, W / 2, 900, { size: 40, weight: 500, color: MUTED });
  round(ctx, 80, 940, W - 160, 96, 48); ctx.fillStyle = ACCENT; ctx.fill();
  text(ctx, card.footer, W / 2, 1002, { size: 38, weight: 700 });
  return new Promise(res => c.toBlob(res, 'image/jpeg', 0.92)); // a JPEG is a tenth of the PNG's size: quick to send in any chat
}

export async function shareResult(blob, textLine, url) {
  const msg = `${textLine}\n${url}`;
  const file = new File([blob], 'mtch-result.jpg', { type: 'image/jpeg' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], text: msg }); return 'shared'; }
    catch (e) { if (e?.name === 'AbortError') return 'cancelled'; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'mtch-result.jpg';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  await copy(msg, 'حفظنا الصورة ونسخنا النتيجة مع الرابط');
  return 'saved';
}
