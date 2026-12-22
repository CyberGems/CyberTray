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

export type BrandSurface = 'default' | 'gray' | 'light';

export interface BrandIconPalette {
  base: string;
  mid: string;
  bright: string;
  tab: string;
  line: string;
}

/**
 * Decoupled calibrated icon & wordmark palettes copied from
 * C:/CyberGems/_Branding/palette.json (global theme × tint matrix).
 */
export const BRAND_ICON_PALETTES: Readonly<Record<BrandSurface, Readonly<Record<AccentTintId, BrandIconPalette>>>> = {
  default: {
    cyan: { base: '#11161f', mid: '#249bb3', bright: '#5fd4e8', tab: '#7bc6d4', line: '#e6e8ec' },
    blue: { base: '#11161f', mid: '#4b83d6', bright: '#7caef5', tab: '#9fc2f5', line: '#e6e8ec' },
    violet: { base: '#11161f', mid: '#8c6dc7', bright: '#b89ced', tab: '#cab5f2', line: '#e6e8ec' },
    pink: { base: '#11161f', mid: '#c45b8f', bright: '#e88cb8', tab: '#f0b0ce', line: '#e6e8ec' },
    rose: { base: '#11161f', mid: '#c2526b', bright: '#e88298', tab: '#f0a8b8', line: '#e6e8ec' },
    red: { base: '#11161f', mid: '#c45454', bright: '#eb8383', tab: '#f2a8a8', line: '#e6e8ec' },
    coral: { base: '#11161f', mid: '#c76d50', bright: '#eb977a', tab: '#f2b8a2', line: '#e6e8ec' },
    amber: { base: '#11161f', mid: '#bf8b38', bright: '#e5b865', tab: '#edd093', line: '#e6e8ec' },
    green: { base: '#11161f', mid: '#439c68', bright: '#76cc98', tab: '#9fd9b6', line: '#e6e8ec' },
    silver: { base: '#11161f', mid: '#87919e', bright: '#bcc5d1', tab: '#d2d8e0', line: '#e6e8ec' },
  },
  gray: {
    cyan: { base: '#1c1c20', mid: '#249bb3', bright: '#5fd4e8', tab: '#7bc6d4', line: '#e2e2e6' },
    blue: { base: '#1c1c20', mid: '#4b83d6', bright: '#7caef5', tab: '#9fc2f5', line: '#e2e2e6' },
    violet: { base: '#1c1c20', mid: '#8c6dc7', bright: '#b89ced', tab: '#cab5f2', line: '#e2e2e6' },
    pink: { base: '#1c1c20', mid: '#c45b8f', bright: '#e88cb8', tab: '#f0b0ce', line: '#e2e2e6' },
    rose: { base: '#1c1c20', mid: '#c2526b', bright: '#e88298', tab: '#f0a8b8', line: '#e2e2e6' },
    red: { base: '#1c1c20', mid: '#c45454', bright: '#eb8383', tab: '#f2a8a8', line: '#e2e2e6' },
    coral: { base: '#1c1c20', mid: '#c76d50', bright: '#eb977a', tab: '#f2b8a2', line: '#e2e2e6' },
    amber: { base: '#1c1c20', mid: '#bf8b38', bright: '#e5b865', tab: '#edd093', line: '#e2e2e6' },
    green: { base: '#1c1c20', mid: '#439c68', bright: '#76cc98', tab: '#9fd9b6', line: '#e2e2e6' },
    silver: { base: '#1c1c1c', mid: '#8e8e8e', bright: '#c2c2c2', tab: '#d6d6d6', line: '#e2e2e2' },
  },
  light: {
    cyan: { base: '#1a2430', mid: '#1f8499', bright: '#1993ad', tab: '#5cb3c4', line: '#f0f3f7' },
    blue: { base: '#19202e', mid: '#3b6fc2', bright: '#3f78d1', tab: '#7fa6e0', line: '#f0f4fa' },
    violet: { base: '#1e1a2b', mid: '#7658b5', bright: '#7e5ec2', tab: '#a892d6', line: '#f4f1fa' },
    pink: { base: '#241821', mid: '#b0487c', bright: '#bd4d85', tab: '#d689b0', line: '#f8f0f5' },
    rose: { base: '#24181e', mid: '#b0405a', bright: '#bd4560', tab: '#d68396', line: '#f8f0f3' },
    red: { base: '#241818', mid: '#b04545', bright: '#bd4a4a', tab: '#d68989', line: '#f8f1f1' },
    coral: { base: '#211c1e', mid: '#b55b3e', bright: '#c46243', tab: '#d99882', line: '#f5f2f0' },
    amber: { base: '#241e16', mid: '#a67326', bright: '#b87e28', tab: '#cfa96b', line: '#f8f5ee' },
    green: { base: '#18241e', mid: '#338556', bright: '#37945e', tab: '#76b891', line: '#f0f7f2' },
    silver: { base: '#1f242c', mid: '#7a8391', bright: '#626c7a', tab: '#a5adb8', line: '#f1f3f6' },
  },
};

export function brandPaletteForSurface(id: unknown, surface: BrandSurface): BrandIconPalette {
  const normalized = normalizeAccentTint(id);
  return BRAND_ICON_PALETTES[surface][normalized];
}

export function brandCssVars(id: unknown, surface: BrandSurface): Record<string, string> {
  const palette = brandPaletteForSurface(id, surface);
  return {
    '--brand-base': palette.base,
    '--brand-mid': palette.mid,
    '--brand-bright': palette.bright,
    '--brand-tab': palette.tab,
    '--brand-line': palette.line,
    '--brand-wordmark-suffix': `color-mix(in srgb, ${palette.bright} 55%, var(--brand-wordmark-base, #ffffff))`,
  };
}

/** Face-specific accent value: Light uses the darkened value, dark faces use the bright one. */
export function accentTintColor(id: unknown, surface: 'default' | 'gray' | 'light'): string {
  const tint = accentTint(id);
  return surface === 'light' ? tint.light : tint.dark;
}
