import { describe, expect, it } from 'vitest';
import { KEYBOARD_SHORTCUTS_SHEET, KEYBOARD_SHORTCUTS_OPEN } from './keyboardShortcutsSheet';
import { translations } from '../locales';
import { LANGUAGE_CODES } from '../shared/languages';

const MODIFIERS = new Set(['Ctrl', 'Alt', 'Shift', 'Meta', 'Cmd', 'Win', 'Super']);

function modifiersIn(chord: string): number {
  return chord
    .split('+')
    .slice(0, -1)
    .map((part) => part.trim())
    .filter((part) => MODIFIERS.has(part)).length;
}

describe('keyboardShortcutsSheet', () => {
  it('has unique groups and entry ids', () => {
    const groupIds = new Set<string>();
    for (const group of KEYBOARD_SHORTCUTS_SHEET) {
      expect(groupIds.has(group.id), group.id).toBe(false);
      groupIds.add(group.id);
      const entryIds = new Set<string>();
      for (const entry of group.entries) {
        expect(entryIds.has(entry.id), `${group.id}/${entry.id}`).toBe(false);
        entryIds.add(entry.id);
      }
    }
  });

  it('documents one-modifier local chords only', () => {
    expect(KEYBOARD_SHORTCUTS_OPEN).toBe('Ctrl+/');
    for (const group of KEYBOARD_SHORTCUTS_SHEET) {
      for (const entry of group.entries) {
        for (const chord of entry.chords) {
          expect(chord.trim(), `${group.id}/${entry.id}`).not.toBe('');
          expect(modifiersIn(chord), `${group.id}/${entry.id} ${chord}`).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it('localizes every group and entry label in all six shipped catalogs', () => {
    const keys = [
      ...KEYBOARD_SHORTCUTS_SHEET.map((group) => group.labelKey),
      ...KEYBOARD_SHORTCUTS_SHEET.flatMap((group) => group.entries.map((entry) => entry.labelKey)),
    ];
    for (const code of LANGUAGE_CODES) {
      const catalog = translations[code] as Record<string, string>;
      for (const key of keys) {
        expect(catalog[key]?.trim(), `${code} ${key}`).toBeTruthy();
      }
    }
  });
});
