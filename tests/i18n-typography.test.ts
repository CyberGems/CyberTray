/**
 * Tests for the typography rules behind i18n:check.
 *
 * The guard exports typographyProblems, so these assertions reach the rules
 * without running the whole check.
 */
import { describe, expect, it } from 'vitest';
import { typographyProblems } from '../scripts/check-i18n.mjs';

/** `entries` becomes the flat Map the guard builds before calling the rules. */
const typography = (locale: string, entries: Array<[string, unknown]>) =>
    typographyProblems(locale, new Map(entries));

describe('typography guard', () => {
    it('flags an Italian particle separated from its word by a space', () => {
        const found = typography('it', [
            ['startup', "All' avvio"],
            ['instances', "aprire un' altra finestra"],
            ['filter', "Filtra l' elenco"],
        ]);
        expect(found).toHaveLength(3);
        expect(found.every((item) => item.rule === 'space after an apostrophe')).toBe(true);
    });

    it('accepts Italian elision written without a space', () => {
        expect(
            typography('it', [
                ['a', "All'avvio"],
                ['b', "un'altra finestra"],
            ])
        ).toEqual([]);
    });

    it("accepts the apocope in \"un po'\" even before a word", () => {
        // po' is a truncated "poco", not an elision, so the space is correct.
        expect(typography('it', [['a', "potrebbe volerci un po' e mostrare"]])).toEqual([]);
    });

    it("flags \"e'\" used as a substitute for è", () => {
        const found = typography('it', [
            ['a', "La cronologia e' vuota."],
            ['b', "E' andato a buon fine"],
        ]);
        expect(found).toHaveLength(2);
        expect(found.every((item) => item.rule === 'ASCII "e\'" for "è"')).toBe(true);
    });

    it('accepts correctly accented Italian vowels', () => {
        expect(
            typography('it', [
                ['a', 'La cronologia è vuota.'],
                ['b', 'È andato a buon fine'],
            ])
        ).toEqual([]);
    });

    it('flags the corrupted sort labels in every language', () => {
        for (const locale of ['en', 'es', 'de', 'fr', 'it', 'pt']) {
            const found = typography(locale, [
                ['sidebar.quickAccessSortName', 'Arzyz'],
                ['quickAccessSortNameDescending', 'ZILOGA'],
            ]);
            expect(found, locale).toHaveLength(2);
            expect(found.every((item) => item.rule === 'corrupted sort label')).toBe(true);
        }
    });

    it('accepts the A-Z / Z-A sort labels in every language', () => {
        for (const locale of ['en', 'es', 'de', 'fr', 'it', 'pt']) {
            expect(
                typography(locale, [
                    ['sidebar.quickAccessSortName', 'A–Z'],
                    ['quickAccessSortNameDescending', 'Z–A'],
                ]),
                locale
            ).toEqual([]);
        }
    });

    it('reports an ASCII hyphen in a sort label as its own defect', () => {
        const found = typography('en', [
            ['sidebar.quickAccessSortName', 'A-Z'],
            ['quickAccessSortNameDescending', 'Z-A'],
        ]);
        expect(found).toHaveLength(2);
        expect(found.every((item) => item.rule === 'ASCII hyphen in a sort label')).toBe(true);
        expect(found[0].hint).toMatch(/en dash/);
    });

    it('does not apply Italian rules to other languages', () => {
        expect(typography('fr', [['a', "l' autre"]])).toEqual([]);
        expect(typography('pt', [['a', "d' água"]])).toEqual([]);
    });

    it('ignores non-string values instead of throwing', () => {
        expect(typography('it', [['a', 42], ['b', null]])).toEqual([]);
    });
});
