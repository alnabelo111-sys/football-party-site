// Is this story about football? The sport feeds also carry other sports and events, and two sources (BBC and Al Jazeera)
// send all their news. "Goals", "player" and "victory" are everyday words in Arabic too, "النصر" can be a village,
// "المنتخب" an elected president and "ملعب" the court the ball is in, so there one loose word is not enough.

// whole words only, with what Arabic glues in front of them: "رالي" must not be found inside "الكونفدرالية"
const whole = (words, flags = 'u') => new RegExp('(?<!\\p{L})(?:[وف]?[بلك]?(?:ال)?|[وف]?لل)(?:' + words + ')(?!\\p{L})', flags);
const any = (...list) => new RegExp(list.map(r => r.source).join('|'), 'u');
const plain = s => s.replace(/[\u064B-\u0652\u0640]/g, ''); // one source writes the vowel signs

// says it in so many words ("as big as 500 football pitches" does not count)
const NAMED = whole('(?<!(?:ملعب|ملاعب|ملعبا) )كرة (?:ال)?قدم(?! (?:ال)?(?:أمريكية|أميركية))');
// football wherever it stands
const STRONG = 'اتحاد الكرة|كرة الذهبية|مونديال|فيفا|يويفا|ليغا|بريمي?رليغ|بوندسليغا|كالتشيو|ديربي|كلاسيكو|ميركاتو|(?:ركلة|ركلات|ضربة|ضربات) (?:ال)?(?:جزاء|ترجيح)'
  + '|دوري (?:(?:ال)?أبطال|روشن|المؤتمر|(?:ال)?(?:إنجليزي|انجليزي|إسباني|اسباني|إيطالي|ايطالي|ألماني|الماني|فرنسي|سعودي|مصري|مغربي|عراقي|تركي|هولندي|برتغالي|أوروبي|جزائري|تونسي|قطري|إماراتي|كويتي|أردني|أمريكي|ممتاز))'
  + '|كأس (?:العالم|أمم|الأمم|آسيا|أفريقيا|إفريقيا|السوبر|الكونفدرالية|القارات|الملك|الخليج|العرب)'
  + '|ريال مدريد|أتلتيكو مدريد|مانشستر (?:سيتي|يونايتد)|نيوكاسل يونايتد|باريس سان جيرمان|بايرن ميونخ?|بوروسيا دورتموند|يوفنتوس|إنتر ميلان|[أآ]رسنال|أستون فيلا|نادي (?:الكتالوني|الملكي)';
// often football: in a source with all the news, two different kinds of these are needed
const KINDS = whole('(?<strong>' + STRONG + ')|(?<match>مبارا\\p{L}+|مباريات\\p{L}*)|(?<coach>مدرب(?:ه|هم|ي|و)?)|(?<people>لاعب(?:و|ي|ين|ون|ا|ه|يه)?|ملعب|ملاعب|مشجع(?:و|ي|ين|ون)?|جماهير)'
  + '|(?<club>نادي(?:ه|هم|ا)?(?! ليلي)|أندية)|(?<cup>كأس)|(?<national>(?<!(?:رئيس|رئيسا|مجلس|برلمان|زعيم|عمدة) (?:ال)?)منتخب(?:ات)?)|(?<goal>هداف|حارس (?:ال)?مرمى|كروي\\p{L}*)'
  + '|(?<team>برشلونة|ليفربول|تشيل?سي|توتنهام|ميلان|نيوكاسل|نابولي|بيراميدز|زمالك)', 'gu');
const kinds = text => new Set([...text.matchAll(KINDS)].flatMap(m => Object.keys(m.groups).filter(k => m.groups[k])));
const STRONG_WORD = whole(STRONG);

// for a source that sends only sport: a title with one of these, or one of the loose words anywhere
const TITLE = any(STRONG_WORD, whole('دوري|دوريات|كأس|كؤوس|سوبر|منتخب\\p{L}*|مبارا\\p{L}+|مباريات\\p{L}*|مدرب\\p{L}*|لاعب\\p{L}*'));
const LOOSE = any(TITLE, whole('كرة|كروي\\p{L}*|هدف|هدفا|هدفين|هدفي|أهداف\\p{L}*|نادي\\p{L}*|أندية|برشلونة|ليفربول|مانشستر|هلال|نصر|أهلي|زمالك|وداد|رجاء|ركلة|حارس|ملعب\\p{L}*|انتقالات'));

const OTHER_SPORT = any(whole('سلة|كرة (?:ال)?(?:يد|طائرة|ماء|مضرب|طاولة)|بطولة \\p{L}+ المفتوحة|(?:منتخب|مونديال|دوري|كأس|بطولة|اتحاد) (?:ال)?(?:يد|طائرة)|كرة (?:ال)?قدم (?:ال)?(?:أمريكية|أميركية)|تنس|فورمولا|رالي|سباقات|ملاكم\\p{L}*|مصارع\\p{L}*'
  + '|غولف|جولف|جودو|كاراتيه|تايكواندو|سباح(?:ة|ا|ي|ين|ون|ات)?|ألعاب القوى|فروسية|خيول|هجن|شطرنج|رفع الأثقال|كريكيت|رغبي|هوكي|تزلج|متزلج\\p{L}*|تزحلق|بياثلون|جمباز|سلاح الشيش|فنون (?:ال)?قتال(?:ية)?|نزال\\p{L}*'),
/\b(?:NBA|NFL|UFC|PFL|WWE)\b|(?<!\p{L})(?:ال|لل)(?:سيارات|دراجات|بادل|مقاتلين)(?!\p{L})|(?<!\p{L})للمبارزة(?!\p{L})/u);
const POLITICS = any(whole('إسرائيل\\p{L}*|غزة|ترامب|ترمب|نتنياهو|حزب|أحزاب|حوثي\\p{L}*|بيت الأبيض|برلمان\\p{L}*|انتخابات|سياسي\\p{L}*|صواريخ|قصف|انفجار\\p{L}*'), /(?<!\p{L})[وف]?(?:بال|ال|لل)حرب(?!\p{L})/u);
const WAR = whole('قصف|غارة|غارات|صاروخ|صواريخ|انفجار\\p{L}*');

/** Is it about another sport? Enough for the video channels, which send only sport. */
export const otherSport = text => OTHER_SPORT.test(plain(text)) && !NAMED.test(plain(text));

/** general: the source sends all its news, not only sport. */
export function isFootball(title, summary = '', general = false) {
  title = plain(title);
  const all = title + ' ' + plain(summary);
  if (general && WAR.test(title)) return false;
  if (NAMED.test(title)) return true;
  if (OTHER_SPORT.test(title) || otherSport(all)) return false;
  if ((general ? STRONG_WORD : TITLE).test(title)) return true;
  if (POLITICS.test(all)) return false;
  return general ? NAMED.test(all) || kinds(all).size >= 2 : LOOSE.test(all);
}

/** A name as a whole word; Arabic may glue و/ب/ل/ف in front of it ("والنصر", "للنصر"). */
export const word = name => {
  const n = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return `(?<![\\p{L}\\p{M}])${n.startsWith('ال') ? '(?:[وف]?[بك]?ال|[وف]?لل)' + n.slice(2) : '[وف]?[بل]?' + n}(?![\\p{L}\\p{M}])`;
};

// Clubs in several countries share a name, and some names are also everyday words ("النصر" is victory).
const SAUDI = /السعودي(?!\p{L})|روشن/u;
const OTHER_LAND = /^ (?:المصري|القاهري|السكندري|السوداني|المغربي|الإماراتي|القطري|البحريني|الليبي|الأردني|الكويتي|التونسي|الجزائري|العراقي|اللبناني|العماني|اليمني|السوري)(?!\p{L})/u;
const NAMESAKE = { // a story with one of these means the club in Cairo or Omdurman, unless it also speaks of Saudi football
  'الأهلي': /المصري|القاهري|القاهرة|بيراميدز|الزمالك|(?<!\p{L})[وبلف]?مصر(?!\p{L})/u,
  'الهلال': /السوداني|السودان(?!\p{L})|أم درمان/u,
};
const BIG = new Set(['النصر', 'الهلال', 'الأهلي', 'الاتحاد', 'القادسية']); // in a story about Saudi football the bare name is enough

/** Does the story name this Saudi club, and not a club of that name elsewhere, a federation or the everyday word? */
export function saudiClub(text, name) {
  if (!text.includes(name.replace(/^ال/, ''))) return false;
  const saudi = SAUDI.test(text);
  if (!saudi && NAMESAKE[name]?.test(text)) return false;
  return [...text.matchAll(new RegExp(word(name), 'gu'))].some(m => {
    const before = text.slice(0, m.index), after = text.slice(m.index + m[0].length);
    if (OTHER_LAND.test(after) || /^ الأحمر/.test(after) || /شباب $/.test(before)) return false; // الهلال الأحمر، شباب الأهلي (دبي)
    if (/(?:نادي|فريق) $/.test(before)) return true;
    if (name === 'الاتحاد' && /^ ال/.test(after)) return false; // الاتحاد السعودي لكرة القدم، الاتحاد الدولي
    return /^ السعودي(?!\p{L})/u.test(after) || (saudi && BIG.has(name));
  });
}

/** Al Ahly of Cairo: by its full name, or as "الأهلي" in a story about Egyptian football. */
export const ahlyOfEgypt = text => /الأهلي (?:المصري|القاهري)(?!\p{L})/u.test(text)
  || (!SAUDI.test(text) && NAMESAKE['الأهلي'].test(text) && new RegExp(word('الأهلي'), 'u').test(text));

// Arab clubs the news here is full of, and what it calls them: data/players.json lists them far down, or not at all
const called = (...names) => { const re = new RegExp(names.map(word).join('|'), 'u'); return text => re.test(text); };
export const ARAB_CLUBS = {
  'الأهلي المصري': ahlyOfEgypt,
  ...Object.fromEntries(['الزمالك', 'بيراميدز', 'الرجاء', 'الوداد', 'الترجي', 'الجيش الملكي', 'نهضة بركان', 'مولودية الجزائر', 'القوة الجوية', 'الزوراء'].map(name => [name, called(name)])),
  'الشرطة العراقي': called('الشرطة العراقي', 'نادي الشرطة'),
};
