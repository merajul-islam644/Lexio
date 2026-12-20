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

/** Languages a learner can write meanings / translations in. */
export const SUPPORT_LANGUAGES = [
  { code: 'en', name: 'English', nativeName: 'English', locale: 'en' },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা', locale: 'bn' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', locale: 'hi' },
  { code: 'es', name: 'Spanish', nativeName: 'Español', locale: 'es' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', locale: 'ar' },
] as const;

export function getSupportLanguage(code: string) {
  return SUPPORT_LANGUAGES.find((l) => l.code === code) ?? SUPPORT_LANGUAGES[0];
}

function letters(list: string[]): LetterConfig[] {
  return list.map((ch) => ({ key: ch, display: ch }));
}

const LATIN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

/** German learner alphabet: A–Z followed by Ä Ö Ü ß (teaching-material order). */
const GERMAN_ALPHABET: LetterConfig[] = [
  ...letters(LATIN),
  { key: 'Ä', display: 'Ä' },
  { key: 'Ö', display: 'Ö' },
  { key: 'Ü', display: 'Ü' },
  { key: 'ß', display: 'ß' },
];

const SPANISH_ALPHABET: LetterConfig[] = [
  ...letters(LATIN.slice(0, 14)),
  { key: 'Ñ', display: 'Ñ' },
  ...letters(LATIN.slice(14)),
];

/** Bengali script alphabet — deliberately not A–Z. */
const BENGALI_ALPHABET: LetterConfig[] = [
  'অ', 'আ', 'ই', 'ঈ', 'উ', 'ঊ', 'ঋ', 'এ', 'ঐ', 'ও', 'ঔ',
  'ক', 'খ', 'গ', 'ঘ', 'ঙ', 'চ', 'ছ', 'জ', 'ঝ', 'ঞ',
  'ট', 'ঠ', 'ড', 'ঢ', 'ণ', 'ত', 'থ', 'দ', 'ধ', 'ন',
  'প', 'ফ', 'ব', 'ভ', 'ম', 'য', 'র', 'ল', 'শ', 'ষ', 'স', 'হ',
  'য়', 'ড়', 'ঢ়', 'ৎ',
].map((ch) => ({ key: ch, display: ch }));

export const LANGUAGE_CATALOG: LanguageCatalogEntry[] = [
  {
    code: 'de', name: 'German', nativeName: 'Deutsch', mark: 'DE', locale: 'de-DE', dateLocale: 'de-DE',
    description: 'Including Ä, Ö, Ü and ß',
    alphabet: GERMAN_ALPHABET,
  },
  {
    code: 'en', name: 'English', nativeName: 'English', mark: 'EN', locale: 'en', dateLocale: 'en-GB',
    description: 'Standard A–Z alphabet',
    alphabet: letters(LATIN),
  },
  {
    code: 'fr', name: 'French', nativeName: 'Français', mark: 'FR', locale: 'fr-FR', dateLocale: 'fr-FR',
    description: 'A–Z; accented letters sort under their base letter',
    alphabet: letters(LATIN),
  },
  {
    code: 'es', name: 'Spanish', nativeName: 'Español', mark: 'ES', locale: 'es-ES', dateLocale: 'es-ES',
    description: 'Including Ñ after N',
    alphabet: SPANISH_ALPHABET,
  },
  {
    code: 'bn', name: 'Bengali', nativeName: 'বাংলা', mark: 'BN', locale: 'bn-BD', dateLocale: 'bn-BD',
    description: 'Bengali script alphabet (বাংলা বর্ণমালা)',
    alphabet: BENGALI_ALPHABET,
  },
];

export function getLanguage(code: string | null | undefined): LanguageCatalogEntry | null {
  return LANGUAGE_CATALOG.find((l) => l.code === code) ?? null;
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
