// The covers of the game cards: each one is a miniature of the game itself, made from the site's real photos and crests.
// Without the data (still loading, or offline) a cover shows the game's icon.
import { STARS_PER_GAME, gameStars, nextStage, played } from './solo.js';
import { GAME_INFO } from './demos.js';
import { small } from './rounds-ui.js';
import { esc, ar, icon } from './ui.js';

const FACES = { photo: 'Mohamed Salah', career: 'Cristiano Ronaldo', guess: ['Riyad Mahrez', 'Luka Modrić', 'Karim Benzema'], grid: ['Ángel Di María', 'Zlatan Ibrahimović'], missing: 'Zlatan Ibrahimović', odd: ['Lionel Messi', 'Neymar', 'Cristiano Ronaldo', 'Luis Suárez'], flag: 'Achraf Hakimi', older: ['Zinedine Zidane', 'Kylian Mbappé'], scorer: 'Sergio Ramos', record: 'Lionel Messi', mix: 'Lionel Messi' };
const ID = { barca: 'Q7156', real: 'Q8682', united: 'Q18656', juve: 'Q1422', milan: 'Q1543', liverpool: 'Q1130849', bayern: 'Q15789', psg: 'Q483020', inter: 'Q631', atleti: 'Q8701' };

const img = (src, cls = '', lazy = true) => `<img class="${cls}" src="${esc(src)}" alt="" ${lazy ? 'loading="lazy"' : ''} decoding="async" referrerpolicy="no-referrer" draggable="false">`;

export function coverHTML(game, c) {
  const none = `<span class="cv cv-none">${icon(GAME_INFO[game].icon)}</span>`;
  if (!c?.players?.length) return none;
  const player = n => c.players.find(p => p.nameEn === n && p.img) || c.players.find(p => p.img);
  const pic = (n, cls) => img('data/img/' + player(n).img, cls);
  const club = k => c.clubs.find(x => x.id === ID[k]);
  const crest = (k, cls = '') => { const x = club(k); return `<span class="chip ${cls}">${x?.logo ? img(small(x.logo, 96)) : icon('crest')}</span>`; };
  const q = '<b class="q">?</b>';
  const F = FACES[game];
  const inner = {
    photo: () => `<span class="blur3">${['b3', 'b2', 'b1'].map(b => `<i>${pic(F, b)}</i>`).join('')}</span>`,
    crest: () => `<span class="tiles3">${club('milan')?.logo ? img(small(club('milan').logo, 200)) : ''}${[0, 1, 1, 1, 0, 0, 1, 0, 1].map(o => `<i class="${o ? 'on' : ''}"></i>`).join('')}</span>`,
    ground: () => { const g = club('barca')?.ground?.img || c.clubs.find(x => x.ground?.img)?.ground.img; return g ? `${img('data/img/' + g, 'full')}${q}` : null; },
    career: () => `<span class="line">${['united', 'real', 'juve'].map(k => crest(k)).join('')}<span class="chip face">${q}</span></span>`,
    guess: () => `<span class="cards">${F.map((n, i) => `<span class="card ${i === 0 ? 'up' : 'out'}">${pic(n)}</span>`).join('')}</span><span class="bubble">من الجزائر</span>`,
    grid: () => `<span class="ttt"><i></i>${crest('real', 'bare')}${crest('united', 'bare')}${crest('psg', 'bare')}<i class="cell">${pic(F[0])}</i><i class="cell">${pic(F[1])}</i>${crest('juve', 'bare')}<i class="cell"></i><i class="cell q">?</i></span>`,
    missing: () => `<span class="line">${crest('inter')}${crest('barca')}<span class="chip hole">${q}</span>${crest('psg')}</span>${pic(F, 'mini-face')}`,
    odd: () => `<span class="faces4">${F.map((n, i) => `<span class="${i === 2 ? 'not' : ''}">${pic(n)}${i === 2 ? icon('x') : ''}</span>`).join('')}</span>${crest('barca', 'mid')}`,
    flag: () => `${pic(F, 'round')}<span class="flags">${['Q1028', 'Q79', 'Q262'].map(id => c.countries?.[id]?.flag).filter(Boolean).map(u => img(small(u, 96))).join('')}</span>`,
    older: () => `<span class="pair">${F.map(n => `<span>${pic(n)}</span>`).join('')}</span>${q}`,
    story: () => `<span class="lines"><i></i><i></i><i></i></span><b class="res" dir="ltr">7–1</b>`,
    know: () => `<span class="bubble">السيدة العجوز</span><span class="line plain">${['milan', 'juve', 'inter'].map(k => crest(k)).join('')}</span>`,
    scorer: () => `<span class="sb">${crest('real')}<b dir="ltr">1–4</b>${crest('atleti')}</span><span class="goal-by">${pic(F, 'mini-face')}<b dir="ltr">90+3</b></span>`,
    champ: () => `<span class="cup">${icon('trophy')}</span><span class="line plain">${['liverpool', 'real', 'bayern', 'milan'].map(k => crest(k)).join('')}</span>`,
    score: () => `<span class="sb big">${crest('barca')}<b class="q2">?</b><b>–</b><b class="q2">?</b>${crest('psg')}</span>`,
    when: () => `<span class="year" dir="ltr">${['2', '0', '1', '?'].map(d => `<b>${d}</b>`).join('')}</span>`,
    record: () => `${pic(F, 'round')}<span class="gold">${icon('ball')}</span>`,
    arab: () => `<span class="flags4">${['Q796', 'Q851', 'Q79', 'Q1028', 'Q262', 'Q948'].map(id => c.countries?.[id]?.flag).filter(Boolean).map(u => img(small(u, 96))).join('')}</span>`,
    mix: () => `<span class="four"><span>${pic(F)}</span><span class="w">${club('liverpool')?.logo ? img(small(club('liverpool').logo, 96)) : ''}</span><span class="w">${c.countries?.Q155 ? img(small(c.countries.Q155.flag, 96)) : ''}</span><span class="t">?</span></span>`,
  }[game]?.();
  return inner ? `<span class="cv cv-${game}">${inner}</span>` : none;
}

export function gameCardHTML(game, p, c) {
  const info = GAME_INFO[game], stars = gameStars(p, game), next = nextStage(p, game);
  return `<a class="g-card" href="#/g/${game}" data-gamecard="${game}">
      <span class="cover" aria-hidden="true">${coverHTML(game, c)}</span>
      <span class="g-body"><b class="g-name">${info.name}</b><small>${info.short}</small></span>
      <span class="g-foot"><span class="g-stars" aria-label="${ar(stars)} من ${ar(STARS_PER_GAME)} نجمة">${icon('star')}${ar(stars)}<i>/${ar(STARS_PER_GAME)}</i></span><span class="g-go">${played(p, game) ? `المرحلة ${ar(next)}` : 'ابدأ'}${icon('next')}</span></span>
    </a>`;
}
