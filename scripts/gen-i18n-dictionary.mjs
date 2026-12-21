/**
 * Regenerates src/lib/i18n/dictionary.ts from blocks/localization/common.en-US.json
 * (the English file is the source of truth for the key set; the build-time
 * dictionary is the first-paint/offline fallback layer under the cloud one).
 * Run: node scripts/gen-i18n-dictionary.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = resolve(root, 'blocks/localization/common.en-US.json');
const target = resolve(root, 'src/lib/i18n/dictionary.ts');

const dict = JSON.parse(readFileSync(source, 'utf8'));
const entries = Object.entries(dict)
  .map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`)
  .join('\n');

const out = `/**
 * Build-time English defaults for the \`common\` localization module — mirrors
 * blocks/localization/common.en-US.json (the key-set source of truth). At
 * runtime the Blocks Localization cloud dictionary overlays this; any key
 * missing from the cloud still renders English here instead of a raw key.
 * Regenerate with: node scripts/gen-i18n-dictionary.mjs
 */
export const DEFAULT_DICTIONARY: Record<string, string> = {
${entries}
};

/** Blocks Localization modules the app loads at runtime. */
export const I18N_MODULES = ['common'] as const;
`;

mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, out, 'utf8');
console.log(`Wrote ${target} (${Object.keys(dict).length} keys)`);
