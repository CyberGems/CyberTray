/**
 * Chord parsing and normalization shared by the renderer and the main process.
 *
 * The suite keyboard standard lives here as code: a recordable chord carries
 * at least one modifier (Ctrl, Alt, Shift, Meta) plus a key, so a bare key or
 * a bare modifier never becomes a shortcut. Electron renders the OS key as
 * `Super` and the control key as `CommandOrControl`, which `normalizeAccelerator`
 * handles at the boundary; everything stored in the config keeps the plain
 * names the recorder produces.
 *
 * Pure module: no Electron, no DOM, unit-tested in tests/shortcut-chords.test.ts.
 */

export const CHORD_MODIFIERS = ['Ctrl', 'Alt', 'Shift', 'Meta'] as const;

export type ChordModifier = (typeof CHORD_MODIFIERS)[number];

export interface Chord {
  modifiers: ChordModifier[];
  key: string;
}

/** Electron accelerator spelling of a stored chord ("Ctrl+Alt+T" -> "CommandOrControl+Alt+T"). */
export function normalizeAccelerator(shortcut: string): string {
  return String(shortcut || '')
    .replace(/Meta/g, 'Super')
    .replace(/Ctrl/g, 'CommandOrControl')
    .trim();
}

/**
 * Parses a stored chord into modifiers and key. Returns null when the string
 * holds a token that is neither a known modifier nor a final key, or when it
 * is empty. Modifier order follows first appearance; duplicates collapse.
 */
export function parseChord(chord: string): Chord | null {
  const parts = String(chord || '')
    .split('+')
    .map((part) => part.trim())
    .filter(Boolean);
  if (!parts.length) return null;
  const key = parts[parts.length - 1];
  const modifiers: ChordModifier[] = [];
  for (const part of parts.slice(0, -1)) {
    const modifier = CHORD_MODIFIERS.find((known) => known.toLowerCase() === part.toLowerCase());
    if (!modifier) return null;
    if (!modifiers.includes(modifier)) modifiers.push(modifier);
  }
  return { modifiers, key };
}

/** The suite rule: at least one modifier plus a key makes a recordable chord. */
export function isRecordableChord(chord: string): boolean {
  const parsed = parseChord(chord);
  return !!parsed && parsed.modifiers.length > 0 && parsed.key.length > 0;
}
/** Minimal KeyboardEvent shape the recorder needs (works in DOM and tests). */
export interface KeyboardChordEvent {
  key: string;
  code?: string;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  metaKey?: boolean;
}

/**
 * Builds the stored chord from a keydown event. Bare modifiers return null so
 * the recorder waits for the real key; Space is normalized regardless of
 * whether the browser reports `' '` or a layout-specific key name.
 */
export function chordFromKeyboardEvent(event: KeyboardChordEvent): string | null {
  if (['Control', 'Alt', 'Shift', 'Meta', 'OS'].includes(event.key)) return null;
  const parts: string[] = [];
  if (event.ctrlKey) parts.push('Ctrl');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');
  if (event.metaKey) parts.push('Meta');
  const rawKey = event.key === ' ' || event.code === 'Space' ? 'Space' : event.key;
  const mainKey = rawKey.length === 1 ? rawKey.toUpperCase() : rawKey;
  return [...parts, mainKey].join('+');
}
