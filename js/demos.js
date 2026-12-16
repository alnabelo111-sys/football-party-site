// 5-second visual examples instead of written rules, built from the site's real photos and clubs.
import { icon, kitSVG } from './icons.js';
import { clubName } from './questions.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ring = `<svg class="ring" viewBox="0 0 40 40" aria-hidden="true"><circle class="bg" cx="20" cy="20" r="18"/><circle class="fg" cx="20" cy="20" r="18"/></svg>`;

export const GAME_INFO = {
  grid: { name: 'الشبكة', icon: 'grid', short: 'لاعب لعب للناديين', how: 'مثل إكس-أو: الأندية على الصفوف والأعمدة. كل جولة مربع واحد: اختر اللاعب اللي لعب للناديين.' },
  guess: { name: 'مين أنا؟', icon: 'guess', short: '4 بطاقات و3 تلميحات', how: 'مثل لعبة «مين أنا؟»: 4 بطاقات لاعبين، وكل كم ثانية تنزل تلميحة تستبعد بطاقة. جاوب بدري تاخذ نقاط أكثر.' },
  career: { name: 'مسيرة لاعب', icon: 'career', short: 'أنديته بالترتيب', how: 'أندية اللاعب تنقلب وحدة وحدة بالترتيب. عرفته من أول نادي؟ جاوب وخذ نقاط السرعة.' },
  quote: { name: 'مين قال؟', icon: 'quote', short: 'جملة مشهورة', how: 'مفاجأة تجي تقريباً جولة من كل 4: جملة مشهورة قالها لاعب أو مدرب. مين قالها؟' },
};

const byName = (c, n) => c.players.find(p => p.nameEn === n && p.img);
const club = (c, id) => c.clubs.find(x => x.id === id);
const badge = cl => cl?.logo ? `<img class="crest" src="${esc(cl.logo)}" alt="" referrerpolicy="no-referrer">` : `<span class="kit-mini">${kitSVG(cl?.colours || ['#888', '#ddd'])}</span>`;
const face = (p, cls = '') => `<span class="mini-card ${cls}"><img src="data/img/${esc(p.img)}" alt=""><b dir="ltr">${esc(p.nameEn)}</b></span>`;

export function demoHTML(kind, c) {
  let stage = '<p class="mini-text">4 خيارات، جواب واحد صح.</p>';
  if (c?.players?.length) {
    const ronaldo = byName(c, 'Cristiano Ronaldo') || c.players[0];
    const pick = names => names.map(n => byName(c, n)).filter(Boolean);
    if (kind === 'grid') {
      const rm = club(c, 'Q8682'), ju = club(c, 'Q1422'), mu = club(c, 'Q18656'), ba = club(c, 'Q7156');
      const opts = pick(['Lionel Messi', 'Cristiano Ronaldo', 'Paul Pogba', 'Karim Benzema']);
      stage = `<div class="mini-grid"><span></span><span class="h">${badge(ju)}<small dir="ltr">${esc(clubName(ju?.nameEn))}</small></span><span class="h">${badge(mu)}<small dir="ltr">${esc(clubName(mu?.nameEn))}</small></span>
        <span class="h">${badge(rm)}<small dir="ltr">${esc(clubName(rm?.nameEn))}</small></span><span class="cell target"></span><span class="cell"></span>
        <span class="h">${badge(ba)}<small dir="ltr">${esc(clubName(ba?.nameEn))}</small></span><span class="cell"></span><span class="cell"></span></div>
        <div class="mini-opts faces">${opts.map(p => face(p, p === ronaldo ? 'ok' : '')).join('')}</div>`;
    } else if (kind === 'guess') {
      const cards = pick(['Mohamed Salah', 'Virgil van Dijk', 'Karim Benzema', 'Sadio Mané']);
      // each clue rules out exactly one card: Van Dijk is a defender, Benzema never played in England, Mané is from Senegal
      stage = `<ol class="mini-clues"><li>مركزه: مهاجم</li><li>لعب في الدوري الإنجليزي الممتاز</li><li>من مصر</li></ol>
        <div class="mini-opts faces">${cards.map((p, i) => face(p, p.nameEn === 'Mohamed Salah' ? 'ok' : 'out out' + i)).join('')}</div>`;
    } else if (kind === 'career') {
      const path = ronaldo.clubs.map(id => club(c, id)).filter(Boolean).slice(-6);
      stage = `<ol class="mini-path">${path.map((cl, i) => `<li style="--i:${i}">${badge(cl)}<small dir="ltr">${esc(clubName(cl.nameEn))}</small></li>`).join('')}</ol>
        <div class="mini-opts faces">${pick(['Cristiano Ronaldo', 'Luís Figo', 'Wayne Rooney', 'Gareth Bale']).map(p => face(p, p === ronaldo ? 'ok' : '')).join('')}</div>`;
    } else if (kind === 'quote' && c.story) {
      const q = c.story.quotes[4];
      stage = `<p class="mini-text quote">«${esc(q.text)}»</p><div class="mini-opts" dir="ltr">${[q.who, 'José Mourinho', 'Pep Guardiola', 'Alex Ferguson'].sort().map(o => `<span class="${o === q.who ? 'ok' : ''}">${esc(o)}</span>`).join('')}</div>`;
    }
  }
  const info = GAME_INFO[kind] || {};
  return `${ring}<p class="demo-title">${icon(info.icon || 'ball')}${esc(info.name || '')}</p>
    <p class="demo-how">${esc(info.how || '')}</p>
    <div class="stage demo-${kind}">${stage}<span class="plus" dir="ltr">+150</span></div>
    <p class="demo-rule">${icon('check')}100 نقطة للجواب الصح، و50 زيادة للأسرع</p>`;
}
