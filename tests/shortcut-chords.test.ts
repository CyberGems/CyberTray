import { describe, expect, it } from 'vitest';
import {
  chordFromKeyboardEvent,
  isRecordableChord,
  normalizeAccelerator,
  parseChord,
} from '../src/lib/shortcutChords';

describe('normalizeAccelerator', () => {
  it('uses the Electron spelling of modifiers and trims', () => {
    expect(normalizeAccelerator('Ctrl+Alt+T')).toBe('CommandOrControl+Alt+T');
    expect(normalizeAccelerator('Meta+E')).toBe('Super+E');
    expect(normalizeAccelerator('  Alt+T  ')).toBe('Alt+T');
    expect(normalizeAccelerator('')).toBe('');
    expect(normalizeAccelerator(null as unknown as string)).toBe('');
  });
});

describe('parseChord', () => {
  it('splits modifiers and key, collapsing duplicates and case', () => {
    expect(parseChord('Alt+Shift+T')).toEqual({ modifiers: ['Alt', 'Shift'], key: 'T' });
    // The key keeps its stored casing; only modifier names normalize.
    expect(parseChord('alt+shift+shift+t')).toEqual({ modifiers: ['Alt', 'Shift'], key: 't' });
    expect(parseChord('Meta+Space')).toEqual({ modifiers: ['Meta'], key: 'Space' });
  });

  it('returns a key-only chord with no modifiers', () => {
    expect(parseChord('T')).toEqual({ modifiers: [], key: 'T' });
  });

  it('rejects empty strings and unknown modifier tokens', () => {
    expect(parseChord('')).toBeNull();
    expect(parseChord('Foo+T')).toBeNull();
    expect(parseChord('Ctrl+F+o')).toBeNull();
  });
});

describe('isRecordableChord', () => {
  it('applies the suite rule: at least one modifier plus a key', () => {
    expect(isRecordableChord('Alt+Shift+T')).toBe(true);
    expect(isRecordableChord('Ctrl+Alt+Delete')).toBe(true);
    expect(isRecordableChord('T')).toBe(false);
    expect(isRecordableChord('Ctrl')).toBe(false);
    expect(isRecordableChord('')).toBe(false);
    expect(isRecordableChord('Ctrl+')).toBe(false);
  });
});
describe('chordFromKeyboardEvent', () => {
  it('builds the stored chord from modifiers and the main key', () => {
    expect(chordFromKeyboardEvent({ key: 't', ctrlKey: true, altKey: true })).toBe('Ctrl+Alt+T');
    expect(chordFromKeyboardEvent({ key: ' ', ctrlKey: true })).toBe('Ctrl+Space');
    expect(chordFromKeyboardEvent({ key: 'Unidentified', code: 'Space', altKey: true })).toBe('Alt+Space');
    expect(chordFromKeyboardEvent({ key: 'ArrowUp', shiftKey: true })).toBe('Shift+ArrowUp');
  });

  it('ignores modifier-only presses', () => {
    for (const key of ['Control', 'Alt', 'Shift', 'Meta', 'OS']) {
      expect(chordFromKeyboardEvent({ key, ctrlKey: true })).toBeNull();
    }
  });
});
