// Nickname rules, checked on the phone and again by the room:
// 2 to 16 characters, no links, no insults (Arabic or English), no emoji.

const LINK = /(https?:|www\.|\.(com|net|org|io|gg|me|ly|tv|xyz|co|sa|ae)\b|discord\.gg|t\.me|@)/i;
const PICTO = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{20E3}]/gu;
// common insults, written the way they are usually typed (letters only, see norm())
const BAD = [
  'fuck', 'fuk', 'shit', 'bitch', 'cunt', 'dick', 'pussy', 'whore', 'slut', 'nigg', 'fag', 'retard', 'bastard', 'asshole', 'motherf', 'wank', 'twat', 'porn', 'sex',
  'كلب', 'حمار', 'زق', 'خرا', 'شرموط', 'قحب', 'منيوك', 'نيك', 'متناك', 'عرص', 'كس', 'طيز', 'زب', 'لوطي', 'خول', 'حقير', 'وسخ', 'تفو', 'ابن الكلب', 'يلعن', 'زاني', 'عاهر', 'سكس',
];
const norm = s => s.toLowerCase()
  .replace(/[ً-ْـ]/g, '')          // Arabic marks and tatweel
  .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  .replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's').replace(/\$/g, 's').replace(/@/g, 'a')
  .replace(/[^\p{L}]/gu, '');
const BAD_N = BAD.map(norm);
// short Arabic words that are also parts of normal names: only blocked when they are the whole name or a whole word
const WHOLE_ONLY = new Set(['كس', 'زب', 'زق', 'نيك', 'خرا', 'وسخ', 'تفو', 'خول', 'زاني', 'حمار', 'كلب', 'sex', 'dick', 'fag'].map(norm));

export function cleanNick(raw, max = 16) {
  const name = String(raw ?? '').replace(PICTO, '').replace(/[​-‏‪-‮⁦-⁩]/g, '').replace(/\s+/g, ' ').trim();
  const len = [...name].length;
  if (len < 2) return { ok: false, name, reason: 'short' };
  if (len > max) return { ok: false, name, reason: 'long' };
  if (LINK.test(name)) return { ok: false, name, reason: 'link' };
  const whole = norm(name);
  const words = name.split(' ').map(norm);
  for (const b of BAD_N) {
    if (WHOLE_ONLY.has(b) ? words.includes(b) || whole === b : whole.includes(b)) return { ok: false, name, reason: 'bad' };
  }
  return { ok: true, name };
}

export const NICK_MSG = {
  short: 'الاسم لازم يكون حرفين على الأقل',
  long: 'الاسم 16 حرف كحد أقصى',
  link: 'ممنوع الروابط في الاسم',
  bad: 'اختر اسم ثاني لو سمحت',
};
