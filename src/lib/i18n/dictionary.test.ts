import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_DICTIONARY, I18N_MODULES } from './dictionary';

const LOCALIZATION_DIR = 'blocks/localization';

function cultureKeys(file: string): string[] {
  return Object.keys(JSON.parse(readFileSync(`${LOCALIZATION_DIR}/${file}`, 'utf8'))).sort();
}

describe('the build-time English dictionary', () => {
  it('mirrors common.en-US.json exactly — the regeneration contract', () => {
    const cloud = cultureKeys('common.en-US.json');
    const local = Object.keys(DEFAULT_DICTIONARY).sort();
    expect(local).toEqual(cloud);
  });

  it('has no empty English default', () => {
    for (const [key, value] of Object.entries(DEFAULT_DICTIONARY)) {
      expect(value.trim(), `empty default for ${key}`).not.toBe('');
    }
  });
});

describe('culture files', () => {
  it('bn-BD and de-DE cover the same key set as en-US', () => {
    const en = cultureKeys('common.en-US.json');
    expect(cultureKeys('common.bn-BD.json')).toEqual(en);
    expect(cultureKeys('common.de-DE.json')).toEqual(en);
  });
});

describe('I18N_MODULES', () => {
  it('loads the common module the dictionaries belong to', () => {
    expect(I18N_MODULES).toContain('common');
  });
});
