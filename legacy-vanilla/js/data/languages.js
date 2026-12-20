/**
 * Language configuration registry.
 *
 * Every learning language declares its own alphabet as an ordered list of
 * { key, display } entries. The order is the language's own collation for
 * learning purposes — nothing here may assume A–Z. Letter keys are stable
 * identifiers (the native letter itself); routes percent-encode them, which
 * keeps URLs shareable and refresh-safe (e.g. /language/de/A1/%C3%84 for Ä).
 */

export const CEFR_LEVELS = [
  { id: 'A1', label: 'Beginner', description: 'Basic everyday words and simple expressions' },
  { id: 'A2', label: 'Elementary', description: 'Common phrases and familiar everyday topics' },
  { id: 'B1', label: 'Intermediate', description: 'Communication about familiar situations and experiences' },
  { id: 'B2', label: 'Upper Intermediate', description: 'More detailed communication and abstract topics' },
  { id: 'C1', label: 'Advanced', description: 'Flexible, fluent use across complex contexts' },
  { id: 'C2', label: 'Proficient', description: 'Precise, nuanced understanding and expression' },
];

/** Languages a learner can write meanings / translations in. */
export const SUPPORT_LANGUAGES = [
  { code: 'en', name: 'English', nativeName: 'English', locale: 'en' },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা', locale: 'bn' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', locale: 'hi' },
  { code: 'es', name: 'Spanish', nativeName: 'Español', locale: 'es' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', locale: 'ar' },
];

const LATIN = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z'];

function letters(list) {
  return list.map((ch) => ({ key: ch, display: ch }));
}

/** German learner alphabet: A–Z followed by Ä Ö Ü ß, the conventional order used in German teaching materials (DIN 5007 style). */
const GERMAN_ALPHABET = [
  ...letters(LATIN),
  { key: 'Ä', display: 'Ä' },
  { key: 'Ö', display: 'Ö' },
  { key: 'Ü', display: 'Ü' },
  { key: 'ß', display: 'ß' },
];

const SPANISH_ALPHABET = [
  ...letters(LATIN.slice(0, 14)), // A–N
  { key: 'Ñ', display: 'Ñ' },
  ...letters(LATIN.slice(14)),    // O–Z
];

/** Bengali alphabet — vowels, then consonants, then the khanda-ta / respelled letters. Deliberately not A–Z. */
const BENGALI_ALPHABET = [
  'অ', 'আ', 'ই', 'ঈ', 'উ', 'ঊ', 'ঋ', 'এ', 'ঐ', 'ও', 'ঔ',
  'ক', 'খ', 'গ', 'ঘ', 'ঙ', 'চ', 'ছ', 'জ', 'ঝ', 'ঞ',
  'ট', 'ঠ', 'ড', 'ঢ', 'ণ', 'ত', 'থ', 'দ', 'ধ', 'ন',
  'প', 'ফ', 'ব', 'ভ', 'ম', 'য', 'র', 'ল', 'শ', 'ষ', 'স', 'হ',
  'য়', 'ড়', 'ঢ়', 'ৎ',
].map((ch) => ({ key: ch, display: ch }));

export const LANGUAGE_CATALOG = [
  {
    code: 'de', name: 'German', nativeName: 'Deutsch', mark: 'DE', locale: 'de-DE',
    description: 'Including Ä, Ö, Ü and ß',
    alphabet: GERMAN_ALPHABET,
  },
  {
    code: 'en', name: 'English', nativeName: 'English', mark: 'EN', locale: 'en',
    description: 'Standard A–Z alphabet',
    alphabet: letters(LATIN),
  },
  {
    code: 'fr', name: 'French', nativeName: 'Français', mark: 'FR', locale: 'fr-FR',
    description: 'A–Z; accented letters sort under their base letter',
    alphabet: letters(LATIN),
  },
  {
    code: 'es', name: 'Spanish', nativeName: 'Español', mark: 'ES', locale: 'es-ES',
    description: 'Including Ñ after N',
    alphabet: SPANISH_ALPHABET,
  },
  {
    code: 'bn', name: 'Bengali', nativeName: 'বাংলা', mark: 'BN', locale: 'bn-BD',
    description: 'Bengali script alphabet (বাংলা বর্ণমালা)',
    alphabet: BENGALI_ALPHABET,
  },
];

export function getLanguage(code) {
  return LANGUAGE_CATALOG.find((l) => l.code === code) || null;
}

export function isCefrLevel(id) {
  return CEFR_LEVELS.some((l) => l.id === id);
}

export function getCefrLevel(id) {
  return CEFR_LEVELS.find((l) => l.id === id) || null;
}

export function getAlphabet(language) {
  return language ? language.alphabet : [];
}

/** Exact match against the configured alphabet — no guessing, no normalization surprises. */
export function getLetter(language, key) {
  return getAlphabet(language).find((l) => l.key === key) || null;
}

export function isValidLetter(language, key) {
  return Boolean(getLetter(language, key));
}

export function getSupportLanguage(code) {
  return SUPPORT_LANGUAGES.find((l) => l.code === code) || SUPPORT_LANGUAGES[0];
}
