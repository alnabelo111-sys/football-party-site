// What every built page is made of: the shell around index.html, addresses, and links for search engines.
export const ORIGIN = 'https://football.getaniport.com';
export const BRAND = 'ماتش الشلة';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const slugify = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

// stable addresses: a league or club keeps its address as long as its English name stays the same
export function addresses(teams) {
  const used = new Set(['games', 'stream', 'matches', 'news', 'transfers', 'leagues']);
  const league = new Map(), team = new Map();
  for (const c of teams.competitions) { let s = slugify(c.en) || slugify(c.id); if (used.has(s)) s += '-' + slugify(c.id); used.add(s); league.set(c.id, s); }
  const seen = new Set();
  for (const t of teams.teams) { let s = slugify(t.en) || 'team'; if (seen.has(s)) s += '-' + t.id; seen.add(s); team.set(t.id, s); }
  return { league: id => `/league/${league.get(id)}/`, team: id => `/team/${team.get(id)}/` };
}

export function shell(tpl, p) {
  let h = tpl;
  const title = p.title.includes(BRAND) ? p.title : `${p.title} | ${BRAND}`;
  h = h.replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>\n  <link rel="canonical" href="${ORIGIN}${p.path}">`);
  h = h.replace(/(<meta name="description" content=")[^"]*"/, `$1${esc(p.desc)}"`);
  h = h.replace(/(<meta property="og:title" content=")[^"]*"/, `$1${esc(title)}"`);
  h = h.replace(/(<meta property="og:description" content=")[^"]*"/, `$1${esc(p.desc)}"`);
  h = h.replace(/(<meta property="og:url" content=")[^"]*"/, `$1${ORIGIN}${p.path}"`);
  if (p.path !== '/') h = h.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n  <base href="/">\n  <meta name="mtch-route" content="${esc(p.route)}">`);
  const ld = [].concat(p.ld || []);
  if (ld.length) h = h.replace('</head>', `  <script type="application/ld+json">${JSON.stringify(ld.length === 1 ? ld[0] : ld).replace(/</g, '\\u003c')}</script>\n</head>`);
  const empty = '<main id="view" class="page" tabindex="-1"></main>';
  if (p.main) h = h.replace(empty, () => `<main id="view" class="page" tabindex="-1">${p.main}</main>`);
  if (p.about) h = h.replace('</main>', () => '</main>\n  ' + (p.path === '/' ? `<details class="about quiet" id="about">${p.about}</details>` : `<section class="about" id="about" aria-label="عن هذه الصفحة">${p.about}</section>`));
  return h;
}

export const crumbs = list => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: list.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: ORIGIN + path })) });
export const linkList = items => `<ul class="about-links">${items.map(([href, text, img]) => `<li><a href="${href}">${img ? `<img src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}<span dir="auto">${esc(text)}</span></a></li>`).join('')}</ul>`;
