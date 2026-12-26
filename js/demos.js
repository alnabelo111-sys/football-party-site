// The games' names and one-line rules, and a 5-second visual example of each, built from the site's real photos and clubs.
import { icon, kitSVG } from './icons.js';
import { clubName } from './questions.js';

import { esc } from './text.js';
import { rich, partsOf } from './bank.js';
import { matchCard } from './card.js';
const ring = `<svg class="ring" viewBox="0 0 40 40" aria-hidden="true"><circle class="bg" cx="20" cy="20" r="18"/><circle class="fg" cx="20" cy="20" r="18"/></svg>`;

export const GAME_INFO = {
  photo: { name: 'الصورة تتضح', icon: 'picture', short: 'صورة لاعب تتضح شوي شوي', how: 'صورة لاعب مشوّشة وتتضح شوي شوي. عرفته بدري؟ جاوب وخذ نقاط السرعة.' },
  crest: { name: 'الشعار المخفي', icon: 'crest', short: 'شعار ينكشف قطعة قطعة', how: 'شعار نادي مغطّى بـ 9 مربعات تنفتح واحد واحد. أي نادي؟' },
  ground: { name: 'ملعب مين؟', icon: 'stadium', short: 'صورة ملعب حقيقي', how: 'صورة ملعب حقيقي. أي نادي يلعب عليه؟' },
  career: { name: 'مسيرة لاعب', icon: 'career', short: 'أنديته بالترتيب', how: 'أندية اللاعب تنقلب وحدة وحدة بالترتيب. عرفته من أول نادي؟ جاوب وخذ نقاط السرعة.' },
  guess: { name: 'مين أنا؟', icon: 'guess', short: 'بطاقات و3 تلميحات', how: 'مثل لعبة «مين أنا؟»: بطاقات لاعبين، وكل كم ثانية تنزل تلميحة تستبعد بطاقة. جاوب بدري تاخذ نقاط أكثر.' },
  grid: { name: 'الشبكة', icon: 'grid', short: 'لاعب لعب للناديين', how: 'مثل إكس-أو: الأندية على الصفوف والأعمدة. كل سؤال مربع واحد: اختر اللاعب اللي لعب للناديين.' },
  missing: { name: 'النادي الناقص', icon: 'missing', short: 'مسيرة ناقصها نادي', how: 'مسيرة لاعب بالترتيب، وناقصها نادي واحد. أي نادي؟' },
  odd: { name: 'الدخيل', icon: 'odd', short: 'واحد ما لعب للنادي', how: 'نادي ومجموعة لاعبين. كلهم لعبوا له إلا واحد. مين هو؟' },
  flag: { name: 'من أي بلد؟', icon: 'flag', short: 'لاعب ومجموعة أعلام', how: 'لاعب ومجموعة أعلام. من أي بلد هو؟' },
  older: { name: 'مين الأكبر؟', icon: 'cake', short: 'مين انولد أول؟', how: 'مجموعة لاعبين. مين فيهم انولد أول؟ سنة ميلاد كل واحد تطلع مع الجواب.' },
  story: { name: 'قصة ماتش', icon: 'story', short: 'ماتش مشهور بالوصف', how: 'وصف ماتش مشهور بدون أسماء الفرق. أي ماتش هذا؟' },
  mix: { name: 'كوكتيل', icon: 'mixed', short: 'كل ركلة من لعبة', how: '5 أسئلة، وكل سؤال من لعبة مختلفة.' },
  know: { name: 'ثقافة كروية', icon: 'info', short: 'ألقاب وقوانين وملاعب', how: 'أسئلة عن ألقاب الأندية والقوانين والملاعب والمدربين. اختر الجواب الصح.' },
  scorer: { name: 'مين سجّل؟', icon: 'ball', short: 'هدف من ماتش حقيقي', how: 'ماتش حقيقي بنتيجته ودقيقة الهدف. مين اللي سجّل؟' },
  champ: { name: 'مين البطل؟', icon: 'trophy', short: 'أبطال كل موسم', how: 'بطولة وسنة. مين فاز بيها؟ من كأس العالم لين الدوريات.' },
  score: { name: 'كم خلصت؟', icon: 'pitch', short: 'نتيجة ماتش مشهور', how: 'ماتش مشهور بدون نتيجته. كم خلص؟' },
  when: { name: 'أي سنة؟', icon: 'calendar', short: 'متى صار الحدث؟', how: 'نتيجة أو بطولة ما تنتسى. بأي سنة صارت؟' },
  record: { name: 'أرقام وجوائز', icon: 'star', short: 'كرة ذهبية وهدافين', how: 'الكرة الذهبية، هدافين البطولات، وأفضل اللاعبين. مين صاحب الرقم؟' },
  arab: { name: 'كورة العرب', icon: 'flag', short: 'منتخباتنا وأنديتنا', how: 'منتخبات وأندية العرب: كأس العالم، كأس آسيا، كأس أفريقيا، كأس الخليج والدوري السعودي.' },
  quote: { name: 'مين قال؟', icon: 'quote', short: 'جملة مشهورة', how: 'مفاجأة تجي تقريباً جولة من كل 4: جملة مشهورة قالها لاعب أو مدرب. مين قالها؟' },
};

// one real question for the example of each game about events
const EXAMPLE = {
  know: ['نادي ينعرف بلقب «السيدة العجوز»', 'Juventus', ['AC Milan', 'Napoli', 'Roma']],
  scorer: ['دوري أبطال أوروبا {2013–14}، النهائي|{Real Madrid}|4–1|{Atlético Madrid}||مين سجّل هدف {Real Madrid} بالدقيقة {90+3}؟', 'Sergio Ramos', ['Gareth Bale', 'Marcelo', 'Karim Benzema']],
  champ: ['مين فاز بكأس العالم سنة 2010؟', 'إسبانيا', ['هولندا', 'ألمانيا', 'البرازيل']],
  score: ['كأس العالم {2014}، نص النهائي|ألمانيا|?|البرازيل||ألمانيا فازت. كم خلص الماتش؟', '7–1', ['4–1', '5–0', '3–1']],
  when: ['كأس العالم، النهائي|الأرجنتين|3–3|فرنسا||أي سنة؟', '2022', ['2014', '2018', '2010']],
  record: ['مين هداف كأس العالم 2014؟', 'James Rodríguez', ['Thomas Müller', 'Neymar', 'Lionel Messi']],
  arab: ['مين فاز بكأس آسيا سنة 2007؟', 'العراق', ['السعودية', 'اليابان', 'إيران']],
};
const byName = (c, n) => c.players.find(p => p.nameEn === n && p.img);
const club = (c, id) => c.clubs.find(x => x.id === id);
const badge = cl => cl?.logo ? `<img class="crest" src="${esc(cl.logo)}" alt="" referrerpolicy="no-referrer">` : `<span class="kit-mini">${kitSVG(cl?.colours || ['#888', '#ddd'])}</span>`;
const face = (p, cls = '') => `<span class="mini-card ${cls}"><img src="data/img/${esc(p.img)}" alt=""><b dir="ltr">${esc(p.nameEn)}</b></span>`;
const words = (list, right) => `<div class="mini-opts">${list.map(o => `<span class="${o === right ? 'ok' : ''}" dir="auto">${esc(o)}</span>`).join('')}</div>`;
const logos = (list, right) => `<div class="mini-opts">${list.map(([src, name]) => `<span class="mini-card ${name === right ? 'ok' : ''}"><img class="logo" src="${esc(src)}" alt="" referrerpolicy="no-referrer"><b dir="auto">${esc(name)}</b></span>`).join('')}</div>`;
const who = p => `<span class="mini-who"><img src="data/img/${esc(p.img)}" alt=""><b dir="ltr">${esc(p.nameEn)}</b></span>`;

// lead: the line under the example (the rooms show how points work; the solo games have their own)
export function demoHTML(kind, c, { lead = '100 نقطة للجواب الصح، و50 زيادة للأسرع' } = {}) {
  let stage = '<p class="mini-text">4 خيارات، جواب واحد صح.</p>';
  if (c?.players?.length) {
    const pick = names => names.map(n => byName(c, n)).filter(Boolean);
    const ronaldo = byName(c, 'Cristiano Ronaldo') || c.players[0], messi = byName(c, 'Lionel Messi') || c.players[0];
    const clubs = ids => ids.map(id => club(c, id)).filter(Boolean);
    const [ba, rm, mu, ju, li, bm] = ['Q7156', 'Q8682', 'Q18656', 'Q1422', 'Q1130849', 'Q15789'].map(id => club(c, id));
    if (kind === 'photo') {
      stage = `<figure class="mini-photo"><img src="data/img/${esc(messi.img)}" alt=""></figure>${words(['Neymar', messi.nameEn, 'Luka Modrić', 'Luis Suárez'], messi.nameEn)}`;
    } else if (kind === 'crest' && ba) {
      stage = `<div class="mini-crest">${badge(ba)}${[4, 0, 7, 2, 8, 1, 6, 3, 5].map((o, i) => `<i style="--o:${[4, 0, 7, 2, 8, 1, 6, 3, 5].indexOf(i)}"></i>`).join('')}</div>${words(['Chelsea', 'Barcelona', 'Roma', 'Bayern Munich'], 'Barcelona')}`;
    } else if (kind === 'ground' && rm?.ground) {
      stage = `<figure class="mini-ground"><img src="data/img/${esc(rm.ground.img)}" alt=""></figure>${logos([ju, rm, bm, li].filter(x => x?.logo).map(x => [x.logo, clubName(x.nameEn)]), 'Real Madrid')}`;
    } else if (kind === 'grid') {
      const opts = pick(['Lionel Messi', 'Cristiano Ronaldo', 'Paul Pogba', 'Karim Benzema']);
      const h = x => `<span class="h">${badge(x)}<small dir="ltr">${esc(clubName(x?.nameEn))}</small></span>`;
      stage = `<div class="mini-grid"><span></span>${h(ju)}${h(mu)}${h(rm)}<span class="cell target"></span><span class="cell"></span>${h(ba)}<span class="cell"></span><span class="cell"></span></div>
        <div class="mini-opts faces">${opts.map(p => face(p, p === ronaldo ? 'ok' : '')).join('')}</div>`;
    } else if (kind === 'guess') {
      const cards = pick(['Mohamed Salah', 'Virgil van Dijk', 'Karim Benzema', 'Sadio Mané']);
      // each clue rules out exactly one card: Van Dijk is a defender, Benzema never played in England, Mané is from Senegal
      stage = `<ol class="mini-clues"><li>مركزه: مهاجم</li><li>لعب لنادي في إنجلترا</li><li>من مصر</li></ol>
        <div class="mini-opts faces">${cards.map((p, i) => face(p, p.nameEn === 'Mohamed Salah' ? 'ok' : 'out out' + i)).join('')}</div>`;
    } else if (kind === 'career' || kind === 'missing') {
      const path = clubs(ronaldo.clubs).slice(-6);
      const hole = kind === 'missing' ? path.indexOf(rm) : -1;
      stage = `${hole >= 0 ? who(ronaldo) : ''}<ol class="mini-path">${path.map((cl, i) => `<li class="${i === hole ? 'hole' : ''}" style="--i:${kind === 'career' ? i : 0}">${i === hole ? '<b>?</b>' : ''}${badge(cl)}<small dir="ltr">${esc(clubName(cl.nameEn))}</small></li>`).join('')}</ol>
        ${hole >= 0 ? logos([ba, rm, li, bm].filter(x => x?.logo).map(x => [x.logo, clubName(x.nameEn)]), 'Real Madrid')
          : `<div class="mini-opts faces">${pick(['Cristiano Ronaldo', 'Luís Figo', 'Wayne Rooney', 'Gareth Bale']).map(p => face(p, p === ronaldo ? 'ok' : '')).join('')}</div>`}`;
    } else if (kind === 'odd' && ba) {
      const cards = pick(['Lionel Messi', 'Neymar', 'Cristiano Ronaldo', 'Luis Suárez']);
      stage = `<div class="mini-club">${badge(ba)}<b dir="ltr">Barcelona</b></div><div class="mini-opts faces">${cards.map(p => face(p, p === ronaldo ? 'ok' : '')).join('')}</div>`;
    } else if (kind === 'flag') {
      const salah = byName(c, 'Mohamed Salah');
      const flags = ['Q1028', 'Q79', 'Q262', 'Q948'].map(id => c.countries?.[id]).filter(Boolean).map(x => [x.flag, x.ar]);
      if (salah && flags.length === 4) stage = `${who(salah)}${logos(flags, c.countries.Q79.ar)}`;
    } else if (kind === 'older') {
      const cards = pick(['Kylian Mbappé', 'Zinedine Zidane', 'Neymar', 'Mohamed Salah']);
      const first = cards.slice().sort((a, b) => a.born - b.born)[0];
      stage = `<div class="mini-opts faces years">${cards.map(p => face(p, p === first ? 'ok' : '').replace('</b></span>', `<em>${p.born}</em></b></span>`)).join('')}</div>`;
    } else if (kind === 'story' && c.story) {
      const m = c.story.matches[0];
      stage = `<p class="mini-text small">${esc(m.text)}</p>${words(['Spain vs Netherlands · World Cup 2010 final', m.label], m.label)}`;
    } else if (kind === 'mix') {
      stage = `<div class="mini-mix">${['photo', 'crest', 'career', 'scorer', 'champ'].map((k, i) => `<span style="--i:${i}">${icon(GAME_INFO[k].icon)}<small>${GAME_INFO[k].name}</small></span>`).join('')}</div>`;
    } else if (EXAMPLE[kind]) {
      const [text, right, wrong] = EXAMPLE[kind], p = partsOf(text);
      stage = `${p.a ? matchCard(p, c.bank?.logos || {}, 'mini') : ''}<p class="mini-text">${rich(p.ask)}</p>${words([wrong[0], right, wrong[1], wrong[2]], right)}`;
    } else if (kind === 'quote' && c.story) {
      const q = c.story.quotes[4];
      stage = `<p class="mini-text quote">«${esc(q.text)}»</p>${words([q.who, 'José Mourinho', 'Pep Guardiola', 'Alex Ferguson'].sort(), q.who)}`;
    }
  }
  const info = GAME_INFO[kind] || {};
  return `${ring}<p class="demo-title">${icon(info.icon || 'ball')}${esc(info.name || '')}</p>
    <p class="demo-how">${esc(info.how || '')}</p>
    <div class="stage demo-${kind}">${stage}${kind === 'mix' ? '' : '<span class="plus" dir="ltr">+150</span>'}</div>
    ${lead ? `<p class="demo-rule">${icon('check')}${lead}</p>` : ''}`;
}
