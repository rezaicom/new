/**
 * Persian / Arabic Contextual Shaper & Visual BiDi Reorderer for PDFKit.
 *
 * PDFKit lays out text left-to-right without Arabic/Persian GSUB contextual joining.
 * This utility converts Persian & Arabic characters (including پ چ ژ گ ک ی ه)
 * into their proper Unicode Presentation Forms-B glyphs (isolated/final/initial/medial),
 * applies Lam-Alef ligatures, respects ZWNJ (نیم‌فاصله), and visually reorders RTL runs
 * while preserving LTR order for Latin serial codes and numbers (e.g. `CP-001`, `1405/10/06`).
 */

// [isolated, final, initial, medial] — null means letter does not join to the left
const FORMS: Record<string, [string, string, string | null, string | null]> = {
  '\u0621': ['\uFE80', '\uFE80', null, null], // ء
  '\u0622': ['\uFE81', '\uFE82', null, null], // آ
  '\u0623': ['\uFE83', '\uFE84', null, null], // أ
  '\u0624': ['\uFE85', '\uFE86', null, null], // ؤ
  '\u0625': ['\uFE87', '\uFE88', null, null], // إ
  '\u0626': ['\uFE89', '\uFE8A', '\uFE8B', '\uFE8C'], // ئ
  '\u0627': ['\uFE8D', '\uFE8E', null, null], // ا
  '\u0628': ['\uFE8F', '\uFE90', '\uFE91', '\uFE92'], // ب
  '\u067E': ['\uFB56', '\uFB57', '\uFB58', '\uFB59'], // پ
  '\u0629': ['\uFE93', '\uFE94', null, null], // ة
  '\u062A': ['\uFE95', '\uFE96', '\uFE97', '\uFE98'], // ت
  '\u062B': ['\uFE99', '\uFE9A', '\uFE9B', '\uFE9C'], // ث
  '\u062C': ['\uFE9D', '\uFE9E', '\uFE9F', '\uFEA0'], // ج
  '\u0686': ['\uFB7A', '\uFB7B', '\uFB7C', '\uFB7D'], // چ
  '\u062D': ['\uFEA1', '\uFEA2', '\uFEA3', '\uFEA4'], // ح
  '\u062E': ['\uFEA5', '\uFEA6', '\uFEA7', '\uFEA8'], // خ
  '\u062F': ['\uFEA9', '\uFEAA', null, null], // د
  '\u0630': ['\uFEAB', '\uFEAC', null, null], // ذ
  '\u0631': ['\uFEAD', '\uFEAE', null, null], // ر
  '\u0632': ['\uFEAF', '\uFEB0', null, null], // ز
  '\u0698': ['\uFB8A', '\uFB8B', null, null], // ژ
  '\u0633': ['\uFEB1', '\uFEB2', '\uFEB3', '\uFEB4'], // س
  '\u0634': ['\uFEB5', '\uFEB6', '\uFEB7', '\uFEB8'], // ش
  '\u0635': ['\uFEB9', '\uFEBA', '\uFEBB', '\uFEBC'], // ص
  '\u0636': ['\uFEBD', '\uFEBE', '\uFEBF', '\uFEC0'], // ض
  '\u0637': ['\uFEC1', '\uFEC2', '\uFEC3', '\uFEC4'], // ط
  '\u0638': ['\uFEC5', '\uFEC6', '\uFEC7', '\uFEC8'], // ظ
  '\u0639': ['\uFEC9', '\uFECA', '\uFECB', '\uFECC'], // ع
  '\u063A': ['\uFECD', '\uFECE', '\uFECF', '\uFED0'], // غ
  '\u0641': ['\uFED1', '\uFED2', '\uFED3', '\uFED4'], // ف
  '\u0642': ['\uFED5', '\uFED6', '\uFED7', '\uFED8'], // ق
  '\u0643': ['\uFED9', '\uFEDA', '\uFEDB', '\uFEDC'], // ك
  '\u06A9': ['\uFB8E', '\uFB8F', '\uFB90', '\uFB91'], // ک (Persian Kaf)
  '\u06AF': ['\uFB92', '\uFB93', '\uFB94', '\uFB95'], // گ (Persian Gaf)
  '\u0644': ['\uFEDD', '\uFEDE', '\uFEDF', '\uFEE0'], // ل
  '\u0645': ['\uFEE1', '\uFEE2', '\uFEE3', '\uFEE4'], // م
  '\u0646': ['\uFEE5', '\uFEE6', '\uFEE7', '\uFEE8'], // ن
  '\u0647': ['\uFEE9', '\uFEEA', '\uFEEB', '\uFEEC'], // ه
  '\u0648': ['\uFEED', '\uFEEE', null, null], // و
  '\u0649': ['\uFEEF', '\uFEF0', null, null], // ى
  '\u064A': ['\uFEF1', '\uFEF2', '\uFEF3', '\uFEF4'], // ي
  '\u06CC': ['\uFBFC', '\uFBFD', '\uFBFE', '\uFBFF'], // ی (Persian Yeh)
};

const LAM_ALEF: Record<string, [string, string]> = {
  '\u0622': ['\uFEF5', '\uFEF6'], // لآ
  '\u0623': ['\uFEF7', '\uFEF8'], // لأ
  '\u0625': ['\uFEF9', '\uFEFA'], // لإ
  '\u0627': ['\uFEFB', '\uFEFC'], // لا
};

const RTL_CHAR_REGEX = /[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const LTR_RUN_REGEX = /[A-Za-z0-9._:/-]+/g;

function canJoinLeft(ch: string | undefined): boolean {
  if (!ch) return false;
  const f = FORMS[ch];
  return Boolean(f && f[2] !== null);
}

function canJoinRight(ch: string | undefined): boolean {
  if (!ch) return false;
  return Boolean(FORMS[ch]);
}

/**
 * Shapes Persian/Arabic characters into contextual presentation forms.
 */
export function reshapePersianWord(input: string): string {
  const chars = Array.from(input);
  const out: string[] = [];

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === '\u200C') {
      // ZWNJ breaks joining without emitting a visible glyph
      continue;
    }

    const prev = i > 0 ? chars[i - 1] : undefined;
    const next = i + 1 < chars.length ? chars[i + 1] : undefined;

    // Lam-Alef ligatures
    if (ch === '\u0644' && next && LAM_ALEF[next]) {
      const joinPrev = canJoinLeft(prev);
      out.push(joinPrev ? LAM_ALEF[next][1] : LAM_ALEF[next][0]);
      i++; // consume Alef
      continue;
    }

    const form = FORMS[ch];
    if (!form) {
      out.push(ch);
      continue;
    }

    const joinPrev = canJoinLeft(prev);
    const joinNext = canJoinRight(next) && form[2] !== null;

    if (joinPrev && joinNext && form[3]) {
      out.push(form[3]); // medial
    } else if (joinPrev) {
      out.push(form[1]); // final
    } else if (joinNext && form[2]) {
      out.push(form[2]); // initial
    } else {
      out.push(form[0]); // isolated
    }
  }

  return out.join('');
}

/**
 * Prepares a Persian or mixed Persian/Latin string for visually correct RTL display in PDFKit.
 */
export function shapePersianForPdf(text: string): string {
  if (!text || !RTL_CHAR_REGEX.test(text)) {
    return text;
  }

  // First shape Persian/Arabic letters
  const shaped = reshapePersianWord(text);

  // Reverse full string for LTR PDFKit rendering, then un-reverse embedded LTR runs (English/numbers)
  const reversed = Array.from(shaped).reverse().join('');
  return reversed.replace(LTR_RUN_REGEX, (ltrSegment) =>
    Array.from(ltrSegment).reverse().join(''),
  );
}
