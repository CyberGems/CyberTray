import type { TranslationKey } from '../locales';

/**
 * Canonical suite accent tints (see ../../SUITE-TINTS.md).
 *
 * Each entry carries the value for the dark (Default and Gray) faces and the
 * darkened value used on the Light face. The palette is measured in
 * tests/accent-tints.test.ts: WCAG AA contrast as text on every surface,
 * contrast under the face's label ink, minimum saturation except Silver and
 * a CIE Lab distance of at least 20 between every pair on both faces.
 */
export const CANONICAL_TINT_IDS = [
  'cyan',
  'blue',
  'violet',
  'pink',
  'rose',
  'red',
  'coral',
  'amber',
  'green',
  'silver',
] as const;

export type AccentTintId = (typeof CANONICAL_TINT_IDS)[number];

export interface AccentTintDefinition {
  id: AccentTintId;
  labelKey: TranslationKey;
  dark: string;
  light: string;
}

export const ACCENT_TINTS: readonly AccentTintDefinition[] = [
  { id: 'cyan', labelKey: 'preset_cyan', dark: '#22d3ee', light: '#0e7490' },
  { id: 'blue', labelKey: 'preset_blue', dark: '#5ea0f5', light: '#225eb3' },
  { id: 'violet', labelKey: 'preset_violet', dark: '#b172f8', light: '#7e22ce' },
  { id: 'pink', labelKey: 'preset_pink', dark: '#f472b6', light: '#be185d' },
  { id: 'rose', labelKey: 'preset_rose', dark: '#ff6987', light: '#c71035' },
  { id: 'red', labelKey: 'preset_red', dark: '#e08080', light: '#7f1d1d' },
  { id: 'coral', labelKey: 'preset_coral', dark: '#f07e5a', light: '#b84220' },
  { id: 'amber', labelKey: 'preset_amber', dark: '#f59e0b', light: '#8d5c07' },
  { id: 'green', labelKey: 'preset_green', dark: '#10b981', light: '#047857' },
  { id: 'silver', labelKey: 'preset_silver', dark: '#d4d4d8', light: '#52525b' },
];

/** Legacy identifiers stored by older profiles, mapped to the canonical id. */
const TINT_ALIASES: Readonly<Record<string, AccentTintId>> = {
  purple: 'violet',
  crimson: 'rose',
  emerald: 'green',
};

export function normalizeAccentTint(value: unknown): AccentTintId {
  if (typeof value !== 'string' || !value.trim()) {
    return 'cyan';
  }
  const normalized = value.trim().toLowerCase();
  if (normalized in TINT_ALIASES) {
    return TINT_ALIASES[normalized];
  }
  return (CANONICAL_TINT_IDS as readonly string[]).includes(normalized)
    ? (normalized as AccentTintId)
    : 'cyan';
}

export function accentTint(id: unknown): AccentTintDefinition {
  const normalized = normalizeAccentTint(id);
  return ACCENT_TINTS.find((tint) => tint.id === normalized) ?? ACCENT_TINTS[0];
}

/** Face-specific accent value: Light uses the darkened value, dark faces use the bright one. */
export function accentTintColor(id: unknown, surface: 'default' | 'gray' | 'light'): string {
  const tint = accentTint(id);
  return surface === 'light' ? tint.light : tint.dark;
}
