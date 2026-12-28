import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * B8: text and surface colors are semantic --ct-* tokens per surface. This
 * guard parses the three surface blocks and the Gray + Silver overrides, and
 * checks the contrast of the core text ladder and accent tokens.
 */
const root = path.resolve(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'src', 'index.css'), 'utf8');

function escapeSelector(selector: string): string {
  return selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function readBlock(selector: string): Record<string, string> {
  const match = css.match(new RegExp(`${escapeSelector(selector)} \\{([\\s\\S]*?)\\n\\}`));
  if (!match) throw new Error(`Theme block not found: ${selector}`);
  const tokens: Record<string, string> = {};
  for (const line of match[1].split('\n')) {
    const token = line.match(/--ct-([a-z0-9-]+):\s*([^;]+);/i);
    if (token) tokens[token[1]] = token[2].trim();
  }
  return tokens;
}

function readSurface(name: 'default' | 'gray' | 'light'): Record<string, string> {
  return readBlock(`[data-surface="${name}"]`);
}

function luminance(color: string): number {
  const hex = color.match(/^#([0-9a-f]{6})$/i);
  if (!hex) throw new Error(`Expected a 6-digit hex color, got ${color}`);
  const channels = hex[1].match(/../g)!.map((part) => {
    const value = parseInt(part, 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(foreground: string, background: string): number {
  const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

function blend(foreground: string, background: string, alpha: number): string {
  const parse = (color: string) => color.match(/^#([0-9a-f]{6})$/i);
  const fg = parse(foreground);
  const bg = parse(background);
  if (!fg || !bg) throw new Error(`Expected hex colors to blend, got ${foreground} over ${background}`);
  const channels = fg[1].match(/../g)!.map((part, index) => {
    const f = parseInt(part, 16);
    const b = parseInt(bg[1].match(/../g)![index], 16);
    return Math.round(f * alpha + b * (1 - alpha));
  });
  return `#${channels.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}

const surfaces = {
  default: readSurface('default'),
  gray: readSurface('gray'),
  light: readSurface('light'),
};
const silver = { ...surfaces.gray, ...readBlock('[data-surface="gray"].theme-silver') };

const ACCENT_TEXT_TOKENS = [
  'info-200', 'info-300', 'info-400',
  'success-300', 'success-400', 'success-500',
  'blue-400', 'violet-400',
  'warning-200', 'warning-300', 'warning-400', 'warning-500',
  'danger-300', 'danger-400', 'danger-500',
  'rose-200', 'rose-300', 'rose-400',
];
const SOLID_ACCENT_TOKENS = ['danger-solid', 'danger-solid-strong', 'rose-solid'];
const TINTED_ACCENT_PAIRS = [
  { text: 'info-400', tint: 'info-500', alpha: 0.30 },
  { text: 'success-400', tint: 'success-500', alpha: 0.25 },
  { text: 'warning-400', tint: 'warning-500', alpha: 0.20 },
  { text: 'danger-400', tint: 'danger-500', alpha: 0.30 },
  { text: 'rose-400', tint: 'rose-500', alpha: 0.20 },
  { text: 'violet-400', tint: 'violet-500', alpha: 0.20 },
  { text: 'blue-400', tint: 'blue-500', alpha: 0.10 },
];
const SURFACES = ['default', 'gray', 'light'] as const;

describe('surface text token contrast', () => {
  it.each(SURFACES)(
    'keeps the core text ladder at AA contrast on %s',
    (surface) => {
      const tokens = surfaces[surface];
      for (const token of ['text', 'text-strong', 'text-2', 'text-3']) {
        expect(tokens[token], `${surface} --ct-${token}`).toBeDefined();
        const ratio = contrast(tokens[token], tokens['bg-app']);
        expect(ratio, `${surface} --ct-${token} on --ct-bg-app (${ratio.toFixed(2)})`).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  it('keeps muted text at AA on light and gray and preserves the dark palette', () => {
    for (const surface of ['light', 'gray'] as const) {
      const tokens = surfaces[surface];
      for (const token of ['text-4', 'text-5']) {
        const ratio = contrast(tokens[token], tokens['bg-app']);
        expect(ratio, `${surface} --ct-${token} on --ct-bg-app (${ratio.toFixed(2)})`).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(surfaces.default['text-4']).toBe('#64748b');
    expect(surfaces.default['text-5']).toBe('#475569');
  });

  it('defines accent and neon foregrounds for every surface', () => {
    for (const surface of SURFACES) {
      expect(surfaces[surface]['on-accent']).toBe('#ffffff');
    }
    expect(surfaces.light['on-neon']).toBe('#ffffff');
    expect(surfaces.default['on-neon']).toBe('#020617');
    expect(surfaces.gray['on-neon']).toBe('#020617');
  });
});

describe('accent token contrast', () => {
  it.each(SURFACES)('keeps accent text tokens at AA contrast on %s', (surface) => {
    const tokens = surfaces[surface];
    for (const token of ACCENT_TEXT_TOKENS) {
      const value = tokens[token];
      expect(value, `${surface} --ct-${token}`).toBeDefined();
      const ratio = contrast(value, tokens['bg-app']);
      expect(ratio, `${surface} --ct-${token} on --ct-bg-app (${ratio.toFixed(2)})`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps accent text at AA contrast over its own tinted background', () => {
    for (const surface of [...SURFACES, 'silver'] as const) {
      const tokens = surface === 'silver' ? silver : surfaces[surface];
      for (const pair of TINTED_ACCENT_PAIRS) {
        const tinted = blend(tokens[pair.tint], tokens['bg-app'], pair.alpha);
        const ratio = contrast(tokens[pair.text], tinted);
        expect(
          ratio,
          `${surface} --ct-${pair.text} on ${Math.round(pair.alpha * 100)}% --ct-${pair.tint} (${ratio.toFixed(2)})`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('keeps white text readable on solid danger and rose accents', () => {
    for (const surface of [...SURFACES, 'silver'] as const) {
      const tokens = surface === 'silver' ? silver : surfaces[surface];
      for (const token of SOLID_ACCENT_TOKENS) {
        const ratio = contrast(tokens['on-accent'], tokens[token]);
        expect(ratio, `${surface} --ct-${token} with --ct-on-accent (${ratio.toFixed(2)})`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('keeps the neon badge readable on info-400', () => {
    for (const surface of [...SURFACES, 'silver'] as const) {
      const tokens = surface === 'silver' ? silver : surfaces[surface];
      const ratio = contrast(tokens['on-neon'], tokens['info-400']);
      expect(ratio, `${surface} --ct-on-neon on --ct-info-400 (${ratio.toFixed(2)})`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('neutralizes functional accents in Gray + Silver without touching danger or rose', () => {
    for (const token of ['info-400', 'info-500', 'success-400', 'blue-400', 'violet-400', 'warning-400', 'warning-500']) {
      expect(silver[token], `silver --ct-${token}`).toBe('#d4d4d8');
    }
    for (const token of ['danger-300', 'danger-400', 'danger-500', 'danger-solid', 'rose-400', 'rose-solid']) {
      expect(silver[token], `silver --ct-${token}`).toBe(surfaces.gray[token]);
    }
    const silverBg = silver['bg-app'];
    for (const token of ACCENT_TEXT_TOKENS) {
      const ratio = contrast(silver[token], silverBg);
      expect(ratio, `silver --ct-${token} on --ct-bg-app (${ratio.toFixed(2)})`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
