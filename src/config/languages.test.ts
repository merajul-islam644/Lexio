import { describe, expect, it } from 'vitest';
import {
  getLanguage, isCefrLevel, isValidLetter, LANGUAGE_CATALOG,
  SUPPORT_LANGUAGES, supportLanguageFromTag, getLetter,
} from './languages';

const keys = (code: string) => getLanguage(code)?.alphabet.map((l) => l.key) ?? [];

describe('the derived language catalog', () => {
  it('builds an entry for every supported learning language', () => {
    expect(LANGUAGE_CATALOG.length).toBeGreaterThan(25);
    expect(getLanguage('de')?.name).toBe('German');
    expect(getLanguage('de')?.nativeName).toBe('Deutsch');
  });

  it('German appends Ä Ö Ü ß in teaching order after A–Z', () => {
    const de = keys('de');
    expect(de.slice(0, 26)).toEqual('ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''));
    expect(de.slice(26)).toEqual(['Ä', 'Ö', 'Ü', 'ß']);
  });

  it('Spanish inserts Ñ right after N', () => {
    const es = keys('es');
    expect(es.length).toBe(27);
    expect(es[13]).toBe('N');
    expect(es[14]).toBe('Ñ');
  });

  it('Chinese files by pinyin, so its alphabet is A–Z', () => {
    expect(keys('zh')).toEqual('ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''));
  });

  it('Bengali ships its script alphabet in proper order', () => {
    const bn = keys('bn');
    expect(bn[0]).toBe('অ');
    expect(bn[bn.length - 1]).toBe('ৎ');
    expect(bn).toContain('ক');
    expect(bn).not.toContain('A');
  });

  it('Japanese uses the 46-letter hiragana gojūon', () => {
    const ja = keys('ja');
    expect(ja.length).toBe(46);
    expect(ja[0]).toBe('あ');
    expect(ja[ja.length - 1]).toBe('ん');
  });

  it('Hebrew excludes the five final forms', () => {
    const he = keys('he');
    expect(he.length).toBe(22);
    expect(he[0]).toBe('א');
    expect(he[he.length - 1]).toBe('ת');
    for (const final of ['ך', 'ם', 'ן', 'ף', 'ץ']) {
      expect(he).not.toContain(final);
    }
  });

  it('Russian keeps Ё between Е and Ж', () => {
    const ru = keys('ru');
    expect(ru.indexOf('Е')).toBeLessThan(ru.indexOf('Ё'));
    expect(ru.indexOf('Ё')).toBeLessThan(ru.indexOf('Ж'));
  });
});

describe('lookups', () => {
  it('resolves a catalog entry and returns null otherwise', () => {
    expect(getLanguage('fr')?.code).toBe('fr');
    expect(getLanguage('xx')).toBeNull();
    expect(getLanguage(null)).toBeNull();
    expect(getLanguage(undefined)).toBeNull();
  });

  it('validates CEFR levels', () => {
    expect(isCefrLevel('A1')).toBe(true);
    expect(isCefrLevel('C2')).toBe(true);
    expect(isCefrLevel('Z9')).toBe(false);
    expect(isCefrLevel('')).toBe(false);
  });

  it('validates letters against the language alphabet', () => {
    const de = getLanguage('de')!;
    expect(isValidLetter(de, 'A')).toBe(true);
    expect(isValidLetter(de, 'ß')).toBe(true);
    expect(isValidLetter(de, 'Æ')).toBe(false);
    expect(isValidLetter(de, '1')).toBe(false);
    expect(getLetter(de, 'Ä')?.display).toBe('Ä');
    expect(getLetter(de, 'Qx')).toBeNull();
  });
});

describe('support languages', () => {
  it('offers exactly the five supported meaning languages', () => {
    expect(SUPPORT_LANGUAGES.map((l) => l.code)).toEqual(['en', 'bn', 'hi', 'es', 'ar']);
  });

  it('maps a BCP-47 tag to its base support language', () => {
    expect(supportLanguageFromTag('bn-BD')).toBe('bn');
    expect(supportLanguageFromTag('hi-IN')).toBe('hi');
    expect(supportLanguageFromTag('EN')).toBe('en');
  });

  it('returns null for unsupported languages and empty input', () => {
    expect(supportLanguageFromTag('de-DE')).toBeNull();
    expect(supportLanguageFromTag('fr')).toBeNull();
    expect(supportLanguageFromTag('')).toBeNull();
    expect(supportLanguageFromTag(undefined)).toBeNull();
  });
});
