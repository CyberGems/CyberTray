import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ACCENT_TINTS } from '../src/lib/accentTints';

/**
 * The tray menu, pin tip and watcher prompt are separate BrowserWindows with
 * their own CSS. They share the --ct-* token contract with the renderer: one
 * complete surface token set per surface, no selector remaps, accent tints
 * keyed by data-theme and AA contrast for readable text and status tokens.
 */
const ROOT = path.resolve(__dirname, '..');
const AUXILIARY_FILES = [
  { file: 'public/tray/tray-menu.css', label: 'tray menu' },
  { file: 'public/tray/tray-pin-tip.css', label: 'tray pin tip' },
  { file: 'public/watcher/watcher-prompt.css', label: 'watcher prompt' },
] as const;

const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function escapeSelector(selector: string): string {
  return selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractBlock(css: string, selector: string): string {
  const match = css.match(new RegExp(`${escapeSelector(selector)}\\s*\\{([\\s\\S]*?)\\n\\}`));
  if (!match) throw new Error(`Block not found: ${selector}`);
  return match[1];
}

function tokenMap(block: string): Record<string, string> {
  const tokens: Record<string, string> = {};
  for (const match of block.matchAll(/(--ct-[a-z0-9-]+):\s*([^;]+);/gi)) {
    tokens[match[1]] = match[2].trim();
  }
  return tokens;
}

function surfaceTokens(css: string, surface: 'default' | 'gray' | 'light'): Record<string, string> {
  if (surface === 'default') return tokenMap(extractBlock(css, ':root'));
  return tokenMap(extractBlock(css, `html[data-surface="${surface}"]`));
}

type Rgba = { r: number; g: number; b: number; a: number };

function parseColor(value: string): Rgba {
  const text = value.trim();
  const hex = text.match(/^#([0-9a-f]{6})$/i);
  if (hex) {
    return {
      r: parseInt(hex[1].slice(0, 2), 16),
      g: parseInt(hex[1].slice(2, 4), 16),
      b: parseInt(hex[1].slice(4, 6), 16),
      a: 1,
    };
  }
  const rgb = text.match(/^rgba?\(([^)]+)\)$/i);
  if (!rgb) throw new Error(`Unsupported color: ${value}`);
  const parts = rgb[1].split(/[,\s/]+/).filter(Boolean).map(Number);
  if (parts.length < 3 || parts.some(Number.isNaN)) throw new Error(`Unsupported color: ${value}`);
  return { r: parts[0], g: parts[1], b: parts[2], a: parts[3] ?? 1 };
}

function composite(over: Rgba, under: Rgba): Rgba {
  const alpha = over.a;
  return {
    r: over.r * alpha + under.r * (1 - alpha),
    g: over.g * alpha + under.g * (1 - alpha),
    b: over.b * alpha + under.b * (1 - alpha),
    a: 1,
  };
}

function luminance(color: Rgba): number {
  const channels = [color.r, color.g, color.b].map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(foreground: Rgba, background: Rgba): number {
  const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

function contrastOnPanel(foreground: string, panel: Rgba): number {
  const fg = parseColor(foreground);
  const solid = fg.a < 1 ? composite(fg, panel) : fg;
  return contrast(solid, panel);
}

function contrastOnTokenBackground(foreground: string, background: string, panel: Rgba): number {
  const bg = composite(parseColor(background), panel);
  return contrastOnPanel(foreground, bg);
}

for (const { file, label } of AUXILIARY_FILES) {
  const css = read(file);
  const surfaces = {
    default: surfaceTokens(css, 'default'),
    gray: surfaceTokens(css, 'gray'),
    light: surfaceTokens(css, 'light'),
  } as const;
  const SURFACES = ['default', 'gray', 'light'] as const;

  describe(`${label} surface tokens`, () => {
    it('defines the complete default surface token set on every surface', () => {
      const expected = Object.keys(surfaces.default)
        .filter((name) => !name.startsWith('--ct-accent'))
        .sort();
      expect(expected.length).toBeGreaterThan(15);
      for (const surface of ['gray', 'light'] as const) {
        const keys = Object.keys(surfaces[surface]);
        expect(expected.filter((name) => !keys.includes(name)), `${surface} missing tokens`).toEqual([]);
        expect(keys.filter((name) => !expected.includes(name)), `${surface} extra tokens`).toEqual([]);
        expect(
          keys.filter((name) => name.startsWith('--ct-accent')),
          `${surface} must keep the selected accent tint`,
        ).toEqual([]);
      }
    });

    it('keeps the text ladder at AA contrast on every surface', () => {
      for (const surface of SURFACES) {
        const tokens = surfaces[surface];
        const panel = parseColor(tokens['--ct-bg-panel']);
        for (const token of ['--ct-text', '--ct-text-3', '--ct-text-4', '--ct-text-hover']) {
          expect(tokens[token], `${surface} ${token}`).toBeDefined();
          const ratio = contrastOnPanel(tokens[token], panel);
          expect(ratio, `${surface} ${token} (${ratio.toFixed(2)})`).toBeGreaterThanOrEqual(4.5);
        }
      }
    });

    it('defines every accent tint and keeps it readable on each surface', () => {
      for (const tint of ACCENT_TINTS) {
        const dark = tokenMap(extractBlock(css, `html[data-theme="${tint.id}"]`));
        const light = tokenMap(extractBlock(css, `html[data-surface="light"][data-theme="${tint.id}"]`));
        expect(dark['--ct-accent'], `${tint.id} dark`).toBe(tint.dark);
        expect(light['--ct-accent'], `${tint.id} light`).toBe(tint.light);
        for (const token of ['--ct-accent', '--ct-accent-rgb', '--ct-accent-border']) {
          expect(dark[token], `dark ${tint.id} ${token}`).toBeDefined();
          expect(light[token], `light ${tint.id} ${token}`).toBeDefined();
        }
        for (const surface of ['default', 'gray'] as const) {
          const panel = parseColor(surfaces[surface]['--ct-bg-panel']);
          const ratio = contrastOnPanel(tint.dark, panel);
          expect(ratio, `${tint.id} on ${surface} (${ratio.toFixed(2)})`).toBeGreaterThanOrEqual(4.5);
        }
        const lightRatio = contrastOnPanel(tint.light, parseColor(surfaces.light['--ct-bg-panel']));
        expect(lightRatio, `${tint.id} on light (${lightRatio.toFixed(2)})`).toBeGreaterThanOrEqual(4.5);
      }
    });

    it('has no legacy surface variables or light selector remaps', () => {
      expect(css).not.toMatch(/(?<![\w-])--(?:accent(?:-rgb|-glow)?|border|border-subtle|text-main|text-muted|text-dim|bg-card|bg-hover|pin-primary-fill)\b/);
      const remaps = css
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => /^html\[data-surface="light"\]\s+\./.test(line));
      expect(remaps).toEqual([]);
    });

    if (label === 'tray menu') {
      it('keeps the tooltip and danger tokens readable on every surface', () => {
        for (const surface of SURFACES) {
          const tokens = surfaces[surface];
          const panel = parseColor(tokens['--ct-bg-panel']);
          const tooltipBg = composite(parseColor(tokens['--ct-tooltip-bg']), panel);
          const tooltipRatio = contrast(parseColor(tokens['--ct-tooltip-text']), tooltipBg);
          expect(tooltipRatio, `${surface} tooltip (${tooltipRatio.toFixed(2)})`).toBeGreaterThanOrEqual(4.5);

          const dangerRatio = contrastOnPanel(tokens['--ct-danger-text'], panel);
          expect(dangerRatio, `${surface} danger text (${dangerRatio.toFixed(2)})`).toBeGreaterThanOrEqual(4.5);

          const hoverRatio = contrastOnTokenBackground(tokens['--ct-danger-hover-text'], tokens['--ct-danger-tint'], panel);
          expect(hoverRatio, `${surface} danger hover (${hoverRatio.toFixed(2)})`).toBeGreaterThanOrEqual(4.5);

          const successRatio = contrastOnPanel(tokens['--ct-success-solid'], panel);
          expect(successRatio, `${surface} success indicator (${successRatio.toFixed(2)})`).toBeGreaterThanOrEqual(4.5);
        }
      });
    }

    if (label === 'tray pin tip') {
      it('keeps the illustration cursor readable on every surface', () => {
        for (const surface of SURFACES) {
          const tokens = surfaces[surface];
          const fill = tokens['--ct-anim-cursor-fill'];
          const stroke = tokens['--ct-anim-cursor-stroke'];
          expect(fill, `${surface} cursor fill`).toBeDefined();
          expect(stroke, `${surface} cursor stroke`).toBeDefined();
          const ratio = contrast(parseColor(fill), parseColor(stroke));
          expect(ratio, `${surface} cursor outline (${ratio.toFixed(2)})`).toBeGreaterThanOrEqual(3);
        }
      });
    }

    if (label === 'watcher prompt') {
      it('keeps picker, input and urgent-countdown tokens readable on every surface', () => {
        for (const surface of SURFACES) {
          const tokens = surfaces[surface];
          const panel = parseColor(tokens['--ct-bg-panel']);
          const popoverRatio = contrastOnTokenBackground(tokens['--ct-text-3'], tokens['--ct-bg-popover'], panel);
          expect(popoverRatio, `${surface} picker option (${popoverRatio.toFixed(2)})`).toBeGreaterThanOrEqual(4.5);

          const inputRatio = contrastOnTokenBackground(tokens['--ct-text'], tokens['--ct-bg-input'], panel);
          expect(inputRatio, `${surface} picker trigger (${inputRatio.toFixed(2)})`).toBeGreaterThanOrEqual(4.5);

          const urgentRatio = contrastOnTokenBackground(tokens['--ct-warning-text'], tokens['--ct-warning-tint'], panel);
          expect(urgentRatio, `${surface} urgent countdown (${urgentRatio.toFixed(2)})`).toBeGreaterThanOrEqual(4.5);
        }
      });
    }
  });
}

describe('auxiliary window scripts', () => {
  const AUX_HTML_JS = [
    'public/tray/tray-menu.html',
    'public/tray/tray-menu.js',
    'public/tray/tray-pin-tip.html',
    'public/tray/tray-pin-tip.js',
    'public/watcher/watcher-prompt.html',
    'public/watcher/watcher-prompt.js',
  ];

  it('read and write the --ct-* tokens instead of the legacy names', () => {
    const watcherJs = read('public/watcher/watcher-prompt.js');
    expect(watcherJs).toContain("'var(--ct-text-4)'");
    expect(watcherJs).toContain("color: 'var(--ct-text-3)'");
    expect(watcherJs).not.toContain('var(--text-dim)');

    const pinJs = read('public/tray/tray-pin-tip.js');
    expect(pinJs).toContain("getPropertyValue('--ct-accent')");
    expect(pinJs).toContain("setProperty('--ct-accent-solid'");
    expect(pinJs).toContain("removeProperty('--ct-accent-solid')");
    const pinHtml = read('public/tray/tray-pin-tip.html');
    expect(pinHtml).toContain('fill="var(--brand-base)"');
    expect(pinHtml).toContain('fill="var(--ct-anim-cursor-fill)"');
    expect(pinHtml).toContain('stroke="var(--ct-anim-cursor-stroke)"');
    expect(read('public/tray/tray-pin-tip.css')).toContain('var(--ct-accent-solid, #0e7490)');
  });

  it('keeps literal colors out of auxiliary HTML and scripts', () => {
    const literalColor = /#[0-9a-f]{3,8}\b|rgba?\s*\(|hsla?\s*\(/i;
    for (const file of AUX_HTML_JS) {
      expect(read(file), `${file} literal color`).not.toMatch(literalColor);
    }
  });
});
