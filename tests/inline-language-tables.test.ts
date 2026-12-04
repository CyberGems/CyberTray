/**
 * Tests for the per-language table rule behind i18n:check.
 *
 * Two apps in the suite shipped `{ es, en }` tables and read them with a
 * language index, so four shipped languages rendered undefined. No catalog key
 * is involved, which is why no other check sees it. The rule counts languages
 * rather than matching a shape: a correct six-language table still writes
 * `en, es` on one line.
 */
import { describe, expect, it } from 'vitest';
import { inlineLanguageMapProblems } from '../scripts/check-i18n.mjs';

const LOCALES = ['en', 'es', 'de', 'fr', 'it', 'pt'];
const SIX = "en: 'Clock', es: 'Reloj', de: 'Uhr', fr: 'Horloge', it: 'Orologio', pt: 'Relógio'";
const table = (body: string): string => `const TABLE = {\n${body}\n};\n`;
const entry = (name: string, value: string): string => `  ${name}: { ${value} },`;
const problems = (source: string) => inlineLanguageMapProblems(source, LOCALES);

describe('inlineLanguageMapProblems', () => {
  it('reports a two-language entry with the codes it lacks', () => {
    const found = problems(table(entry('cybertray', "es: 'Reloj', en: 'Clock'")));
    expect(found).toHaveLength(1);
    expect(found[0].entry).toBe('cybertray');
    expect(found[0].missing).toEqual(['de', 'fr', 'it', 'pt']);
  });

  it('accepts a correct six-language table', () => {
    expect(problems(table(entry('cybertray', SIX)))).toEqual([]);
  });

  it('reports a partial revert even when a sibling entry is complete', () => {
    const source = `${table(entry('a', SIX))}\n${table(entry('b', "en: 'A', es: 'B'"))}`;
    const found = problems(source);
    expect(found).toHaveLength(1);
    expect(found[0].entry).toBe('b');
  });

  it('reports a single shipped code on its own', () => {
    // Stricter than a pair match: `{ en: 'Clock' }` works in one language out of
    // six, which is the same defect as `{ es, en }`.
    const found = problems(table(entry('x', "en: 'Clock'")));
    expect(found).toHaveLength(1);
    expect(found[0].missing).toEqual(['es', 'de', 'fr', 'it', 'pt']);
  });

  it('ignores a code the app does not ship', () => {
    expect(problems(table(entry('x', "ja: '時計'")))).toEqual([]);
  });

  it('ignores a catalog lookup', () => {
    // Moving the text into the catalog is the fix, so the check must accept it.
    expect(problems(table(entry('x', 't.apps[slug]')))).toEqual([]);
  });

  it('reads a typed declaration through its annotation', () => {
    const source = `const T: Record<string, Lang> = {\n  x: { en: 'A', es: 'B' },\n};\n`;
    const found = problems(source);
    expect(found).toHaveLength(1);
    expect(found[0].missing).toEqual(['de', 'fr', 'it', 'pt']);
  });

  it('reads a nested table through its braces, not its depth', () => {
    expect(problems(`const TABLE = {\n  x: { short: { ${SIX} } },\n};\n`)).toEqual([]);
    const partial = `const TABLE = {\n  x: { short: { en: 'A', es: 'B' } },\n};\n`;
    expect(problems(partial)).toHaveLength(1);
  });
});
