// The home page before its data comes: the big buttons, today's matches, the latest news. Pure, so the page builder puts
// the same thing in the HTML: visitors see it at once and nothing moves when the matches and the news arrive.
import { icon } from './icons.js';

export const HOME_MATCHES = 6, HOME_NEWS = 5;
export const HOME_FACES = ['Lionel Messi', 'Cristiano Ronaldo', 'Mohamed Salah'];
export const HOME_PICS = ['d8186074293995.jpg', '15bd6c948e6d42.jpg', '0990dde5c2ecec.jpg']; // tests/home.test.js checks them
export const WHO_FACES = ['Zlatan Ibrahimović', 'Neymar', 'Luka Modrić', 'Riyad Mahrez', 'Karim Benzema', 'Kylian Mbappé', 'Zinedine Zidane', 'Achraf Hakimi'];
export const WHO_PICS = ['e0d5de755b2996.jpg', '5cba9359eac3d2.jpg', '4bba4daa9bcffd.jpg', '20076d7440cf4e.jpg', 'c7d87753f110ab.jpg', '9a07180223168a.jpg', '396578c209edcb.jpg', '274d3f0e1f2348.jpg'];
const wait = (n, cls) => `<div class="sk ${cls}" aria-hidden="true"></div>`.repeat(n);
const head = (title, href, id) => `<div class="panel-h"><h2${id ? ` id="${id}"` : ''}>${title}</h2><a class="more" href="${href}">الكل</a></div>`;

export const homeShell = () => `<div class="home">
    <nav class="h-play" aria-label="العب">
      <a class="hp hp-play" href="#/games"><span class="faces" aria-hidden="true">${HOME_PICS.map(f => `<img src="data/img/${f}" alt="" width="64" height="64">`).join('')}</span><b>العب الحين</b>${icon('play')}</a>
      <a class="hp hp-who" href="#/who"><span class="wall" aria-hidden="true">${WHO_PICS.map((f, i) => `<img class="${[1, 3, 4, 6].includes(i) ? 'x' : ''}" src="data/img/${f}" alt="" width="44" height="44">`).join('')}</span><b>مين لاعبي؟</b>${icon('next')}</a>
      <a class="hp hp-friends" href="#/friends">${icon('user')}<b>مع أصحابك</b></a>
      <a class="hp hp-daily" href="#/daily">${icon('calendar')}<b>تحدي اليوم</b></a>
    </nav>
    <section class="panel h-matches">${head('مباريات اليوم', '#/matches', 'hDay')}<div id="hMatchList" class="mlist">${wait(HOME_MATCHES, 'sk-m')}</div></section>
    <section class="panel h-news">${head('آخر الأخبار', '#/news')}<div id="hNews">${wait(HOME_NEWS, 'sk-n')}</div></section>
  </div>`;
