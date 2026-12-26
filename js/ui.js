// Small UI helpers shared by the site pages and the party rooms.
import { icon } from './icons.js';
export { icon };

export const $ = (s, el = document) => el.querySelector(s);
import { esc } from './text.js';
export { esc };
export const ar = n => Number(n).toLocaleString('en-US'); // Western digits everywhere, like scores
const NO_PICTO = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{20E3}]/gu;
export const clean = s => String(s ?? '').replace(NO_PICTO, '').replace(/\s{2,}/g, ' ').trim(); // no emoji, even in fetched text

export function toast(msg) {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const t = document.createElement('div');
  t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
  document.body.append(t);
  setTimeout(() => t.remove(), 2600);
}
export function sheet(html, { onOpen, dismissable = true } = {}) {
  const bd = document.createElement('div');
  bd.className = 'sheet-backdrop';
  bd.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
  const close = () => { bd.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape' && dismissable) close(); };
  if (dismissable) bd.addEventListener('click', e => { if (e.target === bd) close(); });
  document.addEventListener('keydown', onKey);
  document.body.append(bd);
  onOpen?.(bd.firstElementChild, close);
  return close;
}
export const relTime = iso => {
  const diff = (Date.parse(iso) - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat('ar', { numeric: 'auto' });
  const abs = Math.abs(diff);
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  return rtf.format(Math.round(diff / 86400), 'day');
};
export async function copy(text, done) {
  try { await navigator.clipboard.writeText(text); toast(done); return true; }
  catch { prompt('انسخ:', text); return false; }
}
// kick-off time and dates in the visitor's own time zone, Western digits
export const hhmm = iso => new Date(iso).toLocaleTimeString('ar-u-nu-latn', { hour: '2-digit', minute: '2-digit', hour12: false });
export const dayName = d => d.toLocaleDateString('ar-u-nu-latn', { weekday: 'long' });
export const dateShort = d => d.toLocaleDateString('ar-u-nu-latn', { day: 'numeric', month: 'long' });
export const loading = (text = 'لحظة…') => `<div class="wait" role="status"><span class="spinner" aria-hidden="true"></span>${esc(text)}</div>`;
export const emptyBox = (ic, text) => `<div class="empty">${icon(ic, 'ic big')}<p>${text}</p></div>`;

// the page on screen: the #/ part of the address, or, on a page with its own address (like /team/real-madrid/), the section it names
export const homeRoute = () => document.querySelector('meta[name="mtch-route"]')?.content ?? '';
// what the page came with in its HTML: the pages that make themselves put their first screen there
export const pageShell = globalThis.document?.querySelector('#view')?.innerHTML || '';
export const currentRoute = () => location.hash.replace(/^#\/?/, '') || homeRoute();
