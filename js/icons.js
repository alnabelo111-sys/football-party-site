// Line icons drawn in SVG (the site uses no emoji anywhere). 24x24, stroke = currentColor.
const P = {
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
  more: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  next: '<path d="M15 5l-7 7 7 7"/>',
  back: '<path d="M9 5l7 7-7 7"/>',
  grid: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/>',
  guess: '<rect x="3" y="4" width="7" height="9" rx="1.5"/><rect x="14" y="4" width="7" height="9" rx="1.5"/><path d="M3 17h7M14 17h7M3 20h4M14 20h4"/><circle cx="6.5" cy="7.5" r="1.5"/><circle cx="17.5" cy="7.5" r="1.5"/>',
  career: '<circle cx="5" cy="18" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="6" r="2"/><path d="M6.5 16.5l4-3M13.5 10.5l4-3"/>',
  games: '<rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 11v4M5 13h4"/><circle cx="15.5" cy="12" r="1" fill="currentColor"/><circle cx="18" cy="14" r="1" fill="currentColor"/>',
  leagues: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H4a3 3 0 0 0 4 4M16 6h4a3 3 0 0 1-4 4"/><path d="M12 13v4M8 21h8M9 17h6v4H9z"/>',
  transfer: '<path d="M4 8h14l-3-3M20 16H6l3 3"/>',
  pitch: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M12 5v14"/><circle cx="12" cy="12" r="3"/><path d="M3 9h3v6H3M21 9h-3v6h3"/>',
  trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  news: '<rect x="3" y="4" width="15" height="16" rx="2"/><path d="M18 8h3v10a2 2 0 0 1-2 2"/><path d="M7 8h7M7 12h7M7 16h4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  phone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
  ball: '<circle cx="12" cy="12" r="9"/><path d="M12 7l4 3-1.5 4.5h-5L8 10z"/><path d="M12 7V3M16 10l4-1M14.5 14.5l2.5 3.5M9.5 14.5L7 18M8 10L4 9"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
  share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.5M8.2 13.2l7.6 4.5"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  out: '<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  again: '<path d="M4 12a8 8 0 0 1 14-5.3L20 9"/><path d="M20 4v5h-5"/><path d="M20 12a8 8 0 0 1-14 5.3L4 15"/><path d="M4 20v-5h5"/>',
  check: '<path d="M4 12.5l5 5 11-11"/>',
  ticket: '<path d="M3 7h18v3.5a1.5 1.5 0 0 0 0 3V17H3v-3.5a1.5 1.5 0 0 0 0-3z"/><path d="M14 7.5v2M14 11v2M14 14.5v2"/>',
  duel: '<path d="M4 4l11 11M20 4L9 15"/><path d="M13 17l4-4M7 13l4 4"/><path d="M16 16l4 4M8 16l-4 4"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  exit: '<path d="M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5"/><path d="M15 8l4 4-4 4M19 12H9"/>',
  host: '<path d="M4 18h16l1-10-5 4-4-7-4 7-5-4z"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  unlock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/>',
  skip: '<path d="M5 5l9 7-9 7z"/><path d="M18 5v14"/>',
  kick: '<circle cx="10" cy="8" r="4"/><path d="M3 21c1.2-3.6 3.8-6 7-6 1.5 0 2.8.4 4 1.2"/><path d="M16 15l5 5M21 15l-5 5"/>',
  hide: '<path d="M3 3l18 18"/><path d="M10.6 6.2A10 10 0 0 1 12 6c5 0 9 4.5 10 6-.4.7-1.4 2-2.8 3.3M6.5 7.6C4.5 9 3 11 2 12c1 1.5 5 6 10 6 1.6 0 3-.4 4.3-1"/><path d="M9.9 10a3 3 0 0 0 4.1 4.1"/>',
  show: '<path d="M2 12c1-1.5 5-6 10-6s9 4.5 10 6c-1 1.5-5 6-10 6S3 13.5 2 12z"/><circle cx="12" cy="12" r="3"/>',
  tv: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M12 17v4"/>',
  flag: '<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  shuffle: '<path d="M3 7h3c5 0 7 10 12 10h3"/><path d="M3 17h3c2 0 3.3-1.5 4.5-3.5M13.5 10C14.7 8 16 7 18 7h3"/><path d="M18 4l3 3-3 3M18 14l3 3-3 3"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  shadow: '<circle cx="12" cy="8" r="4" fill="currentColor"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6z" fill="currentColor"/>',
  picture: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M3 17l5-4 4 3 3-2 6 4"/>',
  story: '<path d="M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2z"/><path d="M4 21a2 2 0 0 1 2-2h12v2"/><path d="M8 7h6M8 11h6"/>',
  flip: '<path d="M12 3v18"/><path d="M8 7L4 12l4 5M16 7l4 5-4 5"/>',
  zoom: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4M8 11h6"/>',
  mixed: '<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  record: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4" fill="currentColor"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5"/><path d="M5 20h14"/>',
  upload: '<path d="M12 20V9M7 14l5-5 5 5"/><path d="M5 4h14"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  whistle: '<circle cx="9" cy="14" r="5"/><path d="M12 10l9-4v5l-6 2"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H4c0 3 1.5 4.5 4 5M16 6h4c0 3-1.5 4.5-4 5M12 13v4M8 21h8M10 17h4v4h-4z"/>',
  wifi: '<path d="M2 9a15 15 0 0 1 20 0M5.5 12.5a10 10 0 0 1 13 0M9 16a5 5 0 0 1 6 0"/><circle cx="12" cy="19.5" r="1" fill="currentColor"/>',
  crest: '<path d="M12 3c3 1.6 5.5 2 8 2v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V5c2.5 0 5-.4 8-2z"/><path d="M12 3v18M4.3 11h15.4"/>',
  stadium: '<ellipse cx="12" cy="9" rx="9" ry="4"/><path d="M3 9v6c0 2.2 4 4 9 4s9-1.8 9-4V9"/><ellipse cx="12" cy="9" rx="4" ry="1.5"/><path d="M7 12.6v5.6M17 12.6v5.6"/>',
  missing: '<circle cx="4.5" cy="12" r="2.5"/><circle cx="19.5" cy="12" r="2.5"/><path d="M10.2 9.6a1.9 1.9 0 1 1 2.8 1.7c-.7.4-1 .8-1 1.6M12 15.9v.1"/>',
  odd: '<circle cx="7" cy="8" r="3"/><path d="M2 19c.6-3 2.4-5 5-5s4.4 2 5 5"/><circle cx="17" cy="7" r="3"/><path d="M14.5 14.5l5 5M19.5 14.5l-5 5"/>',
  cake: '<rect x="4" y="11" width="16" height="9" rx="2"/><path d="M4 15.5c1.3 1.2 2.7 1.2 4 0s2.7-1.2 4 0 2.7 1.2 4 0 2.7-1.2 4 0M12 11V7M12 3.8v.4"/>',
  sound: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.8a5 5 0 0 1 0 6.4M19 6a9 9 0 0 1 0 12"/>',
  mute: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9.5l5 5M22 9.5l-5 5"/>',
  scissors: '<circle cx="6" cy="6.5" r="2.6"/><circle cx="6" cy="17.5" r="2.6"/><path d="M8.2 8l11.8 9.5M8.2 16L20 6.5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
};

export function icon(name, cls = 'ic') {
  return `<svg class="${cls}" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${P[name] || ''}</svg>`;
}

// a plain shirt from the back, for the player's own number and the stage map (coloured with CSS: --shirt, --trim)
export const shirtSVG = (cls = 'shirt') => `<svg class="${cls}" viewBox="0 0 172 172" aria-hidden="true"><path class="s-body" d="M56 6 L36 12 L2 36 L18 74 L38 64 L38 164 Q86 170 134 164 L134 64 L154 74 L170 36 L136 12 L116 6 Q86 26 56 6 Z"/><path class="s-trim" d="M56 6 Q86 26 116 6 M2 36 L18 74 M170 36 L154 74 M38 64 L38 46 M134 64 L134 46"/></svg>`;

// a football shirt drawn in the club's official colours (vertical stripes, one per colour). No crest, no logo.
export function kitSVG(colours, label = '') {
  const cols = colours?.length ? colours : ['#888888', '#FFFFFF'];
  const w = 120 / (cols.length * 2);
  const stripes = Array.from({ length: cols.length * 2 }, (_, i) => `<rect x="${40 + i * w}" y="0" width="${w + 0.5}" height="200" fill="${cols[i % cols.length]}"/>`).join('');
  return `<svg class="kit" viewBox="0 0 200 200" role="img" aria-label="${label}">
    <defs><clipPath id="shirt"><path d="M70 22 L50 28 L14 52 L30 92 L52 82 L52 182 L148 182 L148 82 L170 92 L186 52 L150 28 L130 22 Q100 46 70 22 Z"/></clipPath></defs>
    <g clip-path="url(#shirt)">
      <rect x="0" y="0" width="200" height="200" fill="${cols[0]}"/>
      ${stripes}
      <path d="M14 52 L50 28 L52 82 L30 92 Z M186 52 L150 28 L148 82 L170 92 Z" fill="${cols[1] || cols[0]}"/>
    </g>
    <path d="M70 22 L50 28 L14 52 L30 92 L52 82 L52 182 L148 182 L148 82 L170 92 L186 52 L150 28 L130 22 Q100 46 70 22 Z" fill="none" stroke="rgba(0,0,0,.35)" stroke-width="3" stroke-linejoin="round"/>
    <path d="M70 22 Q100 46 130 22" fill="none" stroke="${cols[cols.length - 1]}" stroke-width="6"/>
  </svg>`;
}
