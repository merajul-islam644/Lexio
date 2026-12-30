import type { CefrLevel, LanguageCatalogEntry, LetterConfig } from '@/types';

export const CEFR_LEVELS: { id: CefrLevel; label: string; description: string }[] = [
  { id: 'A1', label: 'Beginner', description: 'Basic everyday words and simple expressions' },
  { id: 'A2', label: 'Elementary', description: 'Common phrases and familiar everyday topics' },
  { id: 'B1', label: 'Intermediate', description: 'Communication about familiar situations and experiences' },
  { id: 'B2', label: 'Upper Intermediate', description: 'More detailed communication and abstract topics' },
  { id: 'C1', label: 'Advanced', description: 'Flexible, fluent use across complex contexts' },
  { id: 'C2', label: 'Proficient', description: 'Precise, nuanced understanding and expression' },
];

export const CEFR_IDS = CEFR_LEVELS.map((l) => l.id);

// ---------------------------------------------------------------- catalog
/**
 * The learning-language catalog is DERIVED, not hand-written: every entry
 * below is a plain ISO 639-1 code. Names and native names come from the
 * browser's CLDR data (`Intl.DisplayNames`), the writing script from
 * `Intl.Locale().maximize()`, and the alphabet is generated from Unicode
 * ranges for that script. Adding a language = appending one code here.
 */
const LANGUAGE_CODES = [
  'de', 'en', 'fr', 'es', 'bn', 'hi', 'ur', 'ar', 'fa', 'he', 'ru', 'uk',
  'sr', 'el', 'ja', 'ko', 'zh', 'it', 'pt', 'nl', 'sv', 'no', 'da', 'fi',
  'pl', 'cs', 'hu', 'ro', 'tr', 'vi', 'id', 'tl', 'sw',
];

function letters(list: string[]): LetterConfig[] {
  return list.map((ch) => ({ key: ch, display: ch }));
}

function codePoints(from: number, to: number, skip: number[] = []): string[] {
  const out: string[] = [];
  for (let cp = from; cp <= to; cp++) {
    if (!skip.includes(cp)) out.push(String.fromCodePoint(cp));
  }
  return out;
}

const LATIN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

/** Alphabet letter lists per CLDR script (from Unicode ranges). */
const SCRIPT_ALPHABETS: Record<string, string[]> = {
  Latn: LATIN,
  // Russian order — Ё sits between Е and Ж. (Uppercase block only.)
  Cyrl: ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ё', ...codePoints(0x0416, 0x042F)],
  Grek: codePoints(0x0391, 0x03A9, [0x03A2]),
  // Standard Arabic — skips madda/hamza carriers, teh marbuta, small letters, alef maksura.
  Arab: codePoints(0x0621, 0x064A, [0x0621, 0x0622, 0x0623, 0x0624, 0x0625, 0x0626, 0x0629, 0x063B, 0x063C, 0x063D, 0x063E, 0x063F, 0x0640, 0x0649]),
  Deva: [
    ...codePoints(0x0905, 0x0914, [0x090C, 0x090D, 0x090E, 0x0911, 0x0912]),
    ...codePoints(0x0915, 0x0928),
    ...codePoints(0x092A, 0x0930),
    ...codePoints(0x0932, 0x0939, [0x0931, 0x0932, 0x0933]),
  ],
  // Korean jamo — the consonant range sweeps in the cluster digraphs
  // (ㄳ ㄵ ㄶ ㄺ …), which are letter combinations, not letters; the skip
  // list keeps the 14 basics + 5 doubles, then all 21 vowels.
  Kore: [
    ...codePoints(0x3131, 0x314E, [0x3133, 0x3135, 0x3136, 0x313A, 0x313B, 0x313C, 0x313D, 0x313E, 0x313F, 0x3140, 0x3144]),
    ...codePoints(0x314F, 0x3163),
  ],
};

/** Latin-script languages keep their extra letters in teaching order. */
const LATIN_TAILS: Record<string, string[]> = {
  de: ['Ä', 'Ö', 'Ü', 'ß'],
  sv: ['Å', 'Ä', 'Ö'],
  no: ['Æ', 'Ø', 'Å'],
  da: ['Æ', 'Ø', 'Å'],
  fi: ['Å', 'Ä', 'Ö'],
  pl: ['Ą', 'Ć', 'Ę', 'Ł', 'Ń', 'Ó', 'Ś', 'Ź', 'Ż'],
  cs: ['Á', 'Č', 'Ď', 'É', 'Ě', 'Í', 'Ň', 'Ó', 'Ř', 'Š', 'Ť', 'Ú', 'Ů', 'Ý', 'Ž'],
  hu: ['Á', 'É', 'Í', 'Ó', 'Ö', 'Ő', 'Ú', 'Ü', 'Ű'],
  ro: ['Ă', 'Â', 'Î', 'Ș', 'Ț'],
  tr: ['Ç', 'Ğ', 'I', 'İ', 'Ö', 'Ş', 'Ü'],
  // Vietnamese is Latin-script but its own letters (đ, ă, â, ê, ô, ơ, ư)
  // carry whole pages of words — a plain A–Z would strand them.
  vi: ['Đ', 'Ă', 'Â', 'Ê', 'Ô', 'Ơ', 'Ư'],
};

/** Script-specific alphabet orders that ranges cannot express. */
const ALPHABET_OVERRIDES: Record<string, string[]> = {
  // Hiragana gojūon — the block also holds dakuten/small variants ranges would sweep in.
  ja: [
    'あ', 'い', 'う', 'え', 'お',
    'か', 'き', 'く', 'け', 'こ',
    'さ', 'し', 'す', 'せ', 'そ',
    'た', 'ち', 'つ', 'て', 'と',
    'な', 'に', 'ぬ', 'ね', 'の',
    'は', 'ひ', 'ふ', 'へ', 'ほ',
    'ま', 'み', 'む', 'め', 'も',
    'や', 'ゆ', 'よ',
    'ら', 'り', 'る', 'れ', 'ろ',
    'わ', 'を', 'ん',
  ],
  // Hebrew — the range would include the five final forms.
  he: ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט', 'י', 'כ', 'ל', 'מ',
    'נ', 'ס', 'ע', 'פ', 'צ', 'ק', 'ר', 'ש', 'ת'],
  bn: [
    'অ', 'আ', 'ই', 'ঈ', 'উ', 'ঊ', 'ঋ', 'এ', 'ঐ', 'ও', 'ঔ',
    'ক', 'খ', 'গ', 'ঘ', 'ঙ', 'চ', 'ছ', 'জ', 'ঝ', 'ঞ',
    'ট', 'ঠ', 'ড', 'ঢ', 'ণ', 'ত', 'থ', 'দ', 'ধ', 'ন',
    'প', 'ফ', 'ব', 'ভ', 'ম', 'য', 'র', 'ল', 'শ', 'ষ', 'স', 'হ',
    'য়', 'ড়', 'ঢ়', 'ৎ',
  ],
  uk: ['А', 'Б', 'В', 'Г', 'Ґ', 'Д', 'Е', 'Є', 'Ж', 'З', 'И', 'І', 'Ї', 'Й',
    'К', 'Л', 'М', 'Н', 'О', 'П', 'Р', 'С', 'Т', 'У', 'Ф', 'Х', 'Ц',
    'Ч', 'Ш', 'Щ', 'Ь', 'Ю', 'Я'],
  sr: ['А', 'Б', 'В', 'Г', 'Д', 'Ђ', 'Е', 'Ж', 'З', 'И', 'Ј', 'К', 'Л', 'Љ',
    'М', 'Н', 'Њ', 'О', 'П', 'Р', 'С', 'Т', 'Ћ', 'У', 'Ф', 'Х', 'Ц', 'Ч', 'Џ', 'Ш'],
};

/** Letters a language adds to a borrowed script alphabet. */
const SCRIPT_TAILS: Record<string, string[]> = {
  fa: ['پ', 'چ', 'ژ', 'گ'],
  ur: ['پ', 'ٹ', 'ڈ', 'ڑ', 'ژ', 'ک', 'گ', 'ں', 'ہ', 'ھ', 'ے'],
};

const SCRIPT_LABELS: Record<string, string> = {
  Cyrl: 'Cyrillic', Grek: 'Greek', Hebr: 'Hebrew', Arab: 'Arabic',
  Deva: 'Devanagari', Beng: 'Bengali', Jpan: 'Hiragana', Kore: 'Hangul jamo',
};

function alphabetFor(code: string, script: string): string[] {
  // Han-family scripts (Hani/Hans/Hant) are logographic — no alphabet of
  // their own exists, so words file by romanization and every such
  // language gets the roman A–Z. A script rule, not a per-language case.
  if (script.startsWith('Han')) return LATIN;
  if (ALPHABET_OVERRIDES[code]) return ALPHABET_OVERRIDES[code];
  const base = SCRIPT_ALPHABETS[script] ?? LATIN;
  if (code === 'es') return [...base.slice(0, 14), 'Ñ', ...base.slice(14)];
  const tail = SCRIPT_TAILS[code] ?? (script === 'Latn' ? LATIN_TAILS[code] : undefined);
  return tail ? [...base, ...tail] : base;
}

function describe(code: string, script: string, alphabet: string[]): string {
  if (script.startsWith('Han')) return 'Filed by pinyin romanization (A–Z)';
  if (code === 'es') return 'Including Ñ after N';
  if (script !== 'Latn') return `${SCRIPT_LABELS[script] ?? script} script alphabet`;
  if (alphabet.length > 26) return `A–Z plus ${alphabet.length - 26} additional letters`;
  return 'Standard A–Z alphabet';
}

function buildCatalog(): LanguageCatalogEntry[] {
  const englishNames = new Intl.DisplayNames(['en'], { type: 'language' });
  return LANGUAGE_CODES.map((code) => {
    let script = 'Latn';
    let region = '';
    let ownLocale = code;
    try {
      const max = new Intl.Locale(code).maximize();
      script = max.script ?? script;
      region = max.region ?? '';
      ownLocale = max.toString();
    } catch { /* older engines: fall back to the bare code */ }
    let nativeName = code;
    let name = code;
    try {
      nativeName = new Intl.DisplayNames([ownLocale], { type: 'language' }).of(code) ?? code;
      name = englishNames.of(code) ?? code;
    } catch { /* keep the code as the name */ }
    const alphabet = alphabetFor(code, script);
    return {
      code,
      name,
      nativeName,
      mark: code.toUpperCase(),
      locale: ownLocale,
      dateLocale: region ? `${code}-${region}` : code,
      script,
      description: describe(code, script, alphabet),
      alphabet: letters(alphabet),
    };
  });
}

export const LANGUAGE_CATALOG: LanguageCatalogEntry[] = buildCatalog();

// ------------------------------------------------------------ support langs
/** Languages a learner can write meanings / translations in (same derivation). */
const SUPPORT_CODES = ['en', 'bn', 'hi', 'es', 'ar'];

export const SUPPORT_LANGUAGES = SUPPORT_CODES.map((code) => {
  const entry = getLanguageEntry(code)!;
  return { code, name: entry.name, nativeName: entry.nativeName, locale: code };
});

export function getSupportLanguage(code: string) {
  return SUPPORT_LANGUAGES.find((l) => l.code === code) ?? SUPPORT_LANGUAGES[0];
}

// ------------------------------------------------- support language detection
/** Map a BCP-47 tag ("bn-BD") to a supported support-language code; null
 *  when the tag's language is not one the app can support. */
export function supportLanguageFromTag(tag: string | null | undefined): string | null {
  if (!tag) return null;
  const base = tag.slice(0, 2).toLowerCase();
  return SUPPORT_CODES.includes(base) ? base : null;
}

/** The learner's likely support language from the browser's own language
 *  preferences — first supported match wins, English when nothing matches.
 *  A new account's meanings start in the language the learner's device
 *  already speaks (a bn-BD browser gets Bengali meanings from day one). */
export function detectSupportLanguage(): string {
  try {
    const tags = [...(navigator.languages ?? []), navigator.language].filter(Boolean);
    for (const tag of tags) {
      const mapped = supportLanguageFromTag(tag);
      if (mapped) return mapped;
    }
  } catch { /* no navigator — keep the English default */ }
  return 'en';
}

// ----------------------------------------------------------------- lookups
function getLanguageEntry(code: string): LanguageCatalogEntry | null {
  return LANGUAGE_CATALOG.find((l) => l.code === code) ?? null;
}

export function getLanguage(code: string | null | undefined): LanguageCatalogEntry | null {
  return getLanguageEntry(code ?? '');
}

export function isCefrLevel(id: string): id is CefrLevel {
  return CEFR_IDS.includes(id as CefrLevel);
}

export function getCefrLevel(id: CefrLevel) {
  return CEFR_LEVELS.find((l) => l.id === id) ?? null;
}

export function getLetter(language: LanguageCatalogEntry, key: string): LetterConfig | null {
  return language.alphabet.find((l) => l.key === key) ?? null;
}

export function isValidLetter(language: LanguageCatalogEntry, key: string): boolean {
  return getLetter(language, key) !== null;
}
