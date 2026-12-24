import { beforeEach, describe, expect, it, vi } from 'vitest';

// db.ts's import chain reaches the Blocks SDK client; the module builds its
// collections at load time. Stub the client so the pure chunking logic under
// test can load without any network surface.
vi.mock('@/lib/blocks/client', () => ({
  blocksClient: {
    data: {
      collection: () => ({ list: async () => ({ items: [] }) }),
    },
  },
}));

const { splitMarkdownToParts } = await import('./db');

const bytes = (s: string) => new TextEncoder().encode(s).length;

describe('splitMarkdownToParts — chunking under the gateway write limit', () => {
  it('keeps a short text as one part', () => {
    expect(splitMarkdownToParts('Ein kurzer Satz.')).toEqual(['Ein kurzer Satz.']);
  });

  it('returns nothing for empty or whitespace-only input', () => {
    expect(splitMarkdownToParts('')).toEqual([]);
    expect(splitMarkdownToParts('   \n\n  ')).toEqual([]);
  });

  it('every part stays within the byte budget, including multibyte text', () => {
    // Bengali runs 3 UTF-8 bytes per character — paragraphs of it force
    // multibyte-aware splitting.
    const para = 'আমি ভাষা শিখছি। '.repeat(40).trim();
    const md = Array.from({ length: 8 }, () => para).join('\n\n');
    const parts = splitMarkdownToParts(md, 300);
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) expect(bytes(part)).toBeLessThanOrEqual(300);
  });

  it('is lossless: the parts joined back are the original text', () => {
    const md = [
      '# Kapitel 1',
      '',
      'Ein Absatz über Substantive. ' + 'Wörter folgen. '.repeat(30),
      '',
      '| Artikel | Wort |',
      '| --- | --- |',
      '| der | Apfel |',
      '| die | Arbeit |',
      '',
      'আবার বাংলা অনুচ্ছেদ। ' + 'শব্দ আসছে। '.repeat(25),
    ].join('\n');
    const parts = splitMarkdownToParts(md, 300);
    expect(parts.join('')).toBe(md);
  });

  it('hard-cuts one enormous line without splitting a codepoint', () => {
    const line = 'x'.repeat(250) + 'ä'.repeat(250); // 750 bytes, one line
    const parts = splitMarkdownToParts(line, 300);
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) expect(bytes(part)).toBeLessThanOrEqual(300);
    expect(parts.join('')).toBe(line);
    // Codepoint safety: no part carries a broken multibyte tail.
    for (const part of parts) expect(part).not.toMatch(/[\u0080-\u00BF]$/);
  });

  it('keeps a heading glued to its paragraph across an oversized block — the separator survives', () => {
    // Regression: a forced push used to drop the '\n\n', so the reassembled
    // chapter fused the heading with the next paragraph. The separator now
    // rides inside the first fragment that follows the pushed heading part.
    const md = `# Kapitel 1\n\n${'Sehr langer Absatz. '.repeat(40).trim()}`;
    const parts = splitMarkdownToParts(md, 300);
    expect(parts[0]).toBe('# Kapitel 1');
    expect(parts[1].startsWith('\n\n')).toBe(true);
    expect(parts.join('')).toBe(md);
  });

  it('never splits a markdown table row from its block', () => {
    const table = ['| A | B |', '| --- | --- |', '| 1 | 2 |', '| 3 | 4 |'].join('\n');
    const parts = splitMarkdownToParts(`${table}\n\nkleiner Absatz`, 300);
    // Both fit under the budget together — the greedy merge keeps them as
    // one part, every table row intact.
    expect(parts).toEqual([`${table}\n\nkleiner Absatz`]);
  });
});
