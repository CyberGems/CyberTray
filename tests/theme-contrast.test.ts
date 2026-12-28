import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * B8: text and surface colors are semantic --ct-* tokens per surface. This
 * guard parses the three surface blocks and checks the contrast of the text
 * ladder against the application background in default, gray and light.
 */
const root = path.resolve(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'src', 'index.css'), 'utf8');

function readSurface(name: 'default' | 'gray' | 'light'): Record<string, string> {
  const match = css.match(new RegExp(`\\[data-surface="${name}"\\] \\{([\\s\\S]*?)\\n\\}`));
  if (!match) throw new Error(`Surface block not found: ${name}`);
  const tokens: Record<string, string> = {};
  for (const line of match[1].split('\n')) {
    const token = line.match(/--ct-([a-z0-9-]+):\s*([^;]+);/i);
    if (token) tokens[token[1]] = token[2].trim();
  }
  return tokens;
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

const surfaces = {
  default: readSurface('default'),
  gray: readSurface('gray'),
  light: readSurface('light'),
};

describe('surface text token contrast', () => {
  it.each(['default', 'gray', 'light'] as const)(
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
    for (const surface of ['default', 'gray', 'light'] as const) {
      expect(surfaces[surface]['on-accent']).toBe('#ffffff');
    }
    expect(surfaces.light['on-neon']).toBe('#ffffff');
    expect(surfaces.default['on-neon']).toBe('#020617');
    expect(surfaces.gray['on-neon']).toBe('#020617');
  });
});
