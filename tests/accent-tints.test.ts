import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ACCENT_TINTS,
  BRAND_ICON_PALETTES,
  CANONICAL_TINT_IDS,
  accentTintColor,
  brandCssVars,
  brandPaletteForSurface,
  normalizeAccentTint,
} from '../src/lib/accentTints';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

function extractBlock(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`${escaped}\\s*\\{([\\s\\S]*?)\\}`));
  return match ? match[1] : '';
}

type Rgb = { r: number; g: number; b: number };

function parseHex(hex: string): Rgb {
  const value = hex.replace('#', '');
  return {
    r: parseInt(value.slice(0, 2), 16),
    g: parseInt(value.slice(2, 4), 16),
    b: parseInt(value.slice(4, 6), 16),
  };
}

function linear(channel: number): number {
  const s = channel / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function luminance(color: Rgb): number {
  return 0.2126 * linear(color.r) + 0.7152 * linear(color.g) + 0.0722 * linear(color.b);
}

function contrast(a: Rgb, b: Rgb): number {
  const high = Math.max(luminance(a), luminance(b));
  const low = Math.min(luminance(a), luminance(b));
  return (high + 0.05) / (low + 0.05);
}

function saturation(color: Rgb): number {
  const r = color.r / 255;
  const g = color.g / 255;
  const b = color.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return 0;
  const delta = max - min;
  const lightness = (max + min) / 2;
  return lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
}

function lab(color: Rgb): [number, number, number] {
  const r = linear(color.r);
  const g = linear(color.g);
  const b = linear(color.b);
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
  const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function deltaE76(a: Rgb, b: Rgb): number {
  const first = lab(a);
  const second = lab(b);
  return Math.sqrt(
    (first[0] - second[0]) ** 2 + (first[1] - second[1]) ** 2 + (first[2] - second[2]) ** 2,
  );
}

const SURFACES = {
  default: ['#070b13', '#0a0f18', '#0c121e', '#0f172a'],
  gray: ['#0c0c0e', '#101012', '#131315', '#161618', '#18181b'],
  light: ['#eef1f6', '#f1f4f9', '#f7f9fc', '#ffffff'],
} as const;

const INKS = {
  default: '#020617',
  gray: '#020617',
  light: '#ffffff',
} as const;

describe('accent tints standardization', () => {
  it('ships the ten canonical ids in order and maps legacy ids', () => {
    expect(CANONICAL_TINT_IDS).toEqual([
      'cyan', 'blue', 'violet', 'pink', 'rose', 'red', 'coral', 'amber', 'green', 'silver',
    ]);
    expect(ACCENT_TINTS.map((tint) => tint.id)).toEqual(CANONICAL_TINT_IDS);
    expect(normalizeAccentTint('purple')).toBe('violet');
    expect(normalizeAccentTint('crimson')).toBe('rose');
    expect(normalizeAccentTint('emerald')).toBe('green');
    expect(normalizeAccentTint('PURPLE')).toBe('violet');
    expect(normalizeAccentTint('unknown')).toBe('cyan');
    expect(normalizeAccentTint(null)).toBe('cyan');
    expect(accentTintColor('pink', 'light')).toBe('#be185d');
    expect(accentTintColor('pink', 'default')).toBe('#f472b6');
  });

  it('certifies contrast, saturation and distinctness on every face', () => {
    for (const tint of ACCENT_TINTS) {
      for (const face of ['default', 'gray', 'light'] as const) {
        const hex = face === 'light' ? tint.light : tint.dark;
        const accent = parseHex(hex);
        for (const surface of SURFACES[face]) {
          const ratio = contrast(accent, parseHex(surface));
          expect(ratio, `${tint.id} on ${face} ${surface}`).toBeGreaterThanOrEqual(4.5);
        }
        expect(contrast(accent, parseHex(INKS[face])), `${tint.id} ink on ${face}`).toBeGreaterThanOrEqual(4.5);
        if (tint.id !== 'silver') {
          expect(saturation(accent), `${tint.id} saturation on ${face}`).toBeGreaterThanOrEqual(0.35);
        }
      }
    }

    for (const face of ['default', 'gray', 'light'] as const) {
      for (let i = 0; i < ACCENT_TINTS.length; i++) {
        for (let j = i + 1; j < ACCENT_TINTS.length; j++) {
          const first = ACCENT_TINTS[i]!;
          const second = ACCENT_TINTS[j]!;
          const a = parseHex(face === 'light' ? first.light : first.dark);
          const b = parseHex(face === 'light' ? second.light : second.dark);
          expect(deltaE76(a, b), `${first.id}/${second.id} on ${face}`).toBeGreaterThanOrEqual(20);
        }
      }
    }
  });

  it('keeps accent tints active on Gray surface and defines every tint in main and auxiliary CSS', () => {
    const mainCss = read('src/index.css');
    expect(mainCss).toContain('.theme-silver');
    expect(mainCss).toContain('[data-surface="light"].theme-silver');
    expect(mainCss).toContain('[data-surface="gray"].theme-silver');
    expect(mainCss).toContain('--ct-info-400: #d4d4d8;');
    expect(mainCss).toContain('--ct-warning-400: #d4d4d8;');
    expect(mainCss).not.toContain('.theme-purple');
    expect(mainCss).not.toContain('.theme-crimson');
    expect(mainCss).not.toContain('.theme-emerald');

    const grayBlockMain = extractBlock(mainCss, '[data-surface="gray"]');
    expect(grayBlockMain).not.toBe('');
    expect(grayBlockMain).not.toContain('--neon-glow-color');
    expect(grayBlockMain).not.toContain('--neon-glow-color-raw');
    expect(grayBlockMain).not.toContain('--neon-glow-border');

    for (const tint of ACCENT_TINTS) {
      expect(extractBlock(mainCss, `.theme-${tint.id}`)).toContain(`--neon-glow-color: ${tint.dark};`);
      expect(extractBlock(mainCss, `[data-surface="light"].theme-${tint.id}`)).toContain(
        `--neon-glow-color: ${tint.light};`,
      );
    }

    for (const rel of [
      'public/tray/tray-menu.css',
      'public/tray/tray-pin-tip.css',
      'public/watcher/watcher-prompt.css',
    ]) {
      const css = read(rel);
      expect(css).not.toContain('data-theme="purple"');
      expect(css).not.toContain('data-theme="crimson"');
      expect(css).not.toContain('data-theme="emerald"');

      const grayBlock = extractBlock(css, 'html[data-surface="gray"]');
      expect(grayBlock).not.toBe('');
      expect(grayBlock).not.toMatch(/--accent(?:-rgb|-glow)?:/);
      expect(grayBlock).not.toMatch(/--border:/);
      expect(grayBlock).not.toMatch(/--bg-hover:/);

      for (const tint of ACCENT_TINTS) {
        expect(extractBlock(css, `html[data-theme="${tint.id}"]`)).toContain(`--accent: ${tint.dark};`);
        expect(extractBlock(css, `html[data-surface="light"][data-theme="${tint.id}"]`)).toContain(
          `--accent: ${tint.light};`,
        );
      }
    }
  });

  it('uses suite adaptive branding across in-app surfaces while keeping TrayPinAnimation cyan', () => {
    const hexColor = /^#[0-9a-f]{6}$/;
    for (const surface of ['default', 'gray', 'light'] as const) {
      for (const tintId of CANONICAL_TINT_IDS) {
        const palette = brandPaletteForSurface(tintId, surface);
        expect(palette).toEqual(BRAND_ICON_PALETTES[surface][tintId]);
        const vars = brandCssVars(tintId, surface);
        for (const key of ['--brand-base', '--brand-mid', '--brand-bright', '--brand-tab', '--brand-line']) {
          expect(vars[key], `${surface}/${tintId} ${key}`).toMatch(hexColor);
        }
        expect(vars['--brand-wordmark-suffix']).toBe(
          `color-mix(in srgb, ${palette.bright} 55%, var(--brand-wordmark-base, #ffffff))`,
        );
      }
    }
    expect(brandPaletteForSurface('silver', 'gray')).toEqual({
      base: '#1c1c1c',
      mid: '#8e8e8e',
      bright: '#c2c2c2',
      tab: '#d6d6d6',
      line: '#e2e2e2',
    });

    const logoTsx = read('src/components/CyberTrayLogo.tsx');
    const markTsx = read('src/components/CyberTrayMark.tsx');
    for (const token of ['--brand-base', '--brand-tab', '--brand-mid', '--brand-bright']) {
      expect(logoTsx, `CyberTrayLogo.tsx missing ${token}`).toContain(token);
      expect(markTsx, `CyberTrayMark.tsx missing ${token}`).toContain(token);
    }
    expect(logoTsx).not.toContain('icon.png');
    expect(markTsx).not.toContain('#70CCDD');
    expect(markTsx).not.toContain('#53EAFD');

    const mainCss = read('src/index.css');
    expect(mainCss).toContain('.brand-wordmark');
    expect(mainCss).toContain('.brand-wordmark__prefix');
    expect(mainCss).toContain('.brand-wordmark__suffix');
    expect(mainCss).toContain('55%');

    const trayJs = read('public/tray/tray-menu.js');
    const trayCss = read('public/tray/tray-menu.css');
    expect(trayJs).toContain('applyBrandPalette');
    expect(trayJs).toContain('brand-wordmark__suffix');
    expect(trayJs).toContain("document.createElementNS(ns, tag)");
    expect(trayJs).not.toContain('../icon.png');
    expect(extractBlock(trayCss, '.head-logo')).not.toContain('grayscale(0.5)');

    const pinHtml = read('public/tray/tray-pin-tip.html');
    const pinJs = read('public/tray/tray-pin-tip.js');
    expect(pinHtml).toContain('<svg class="title-icon"');
    expect(pinJs).toContain('applyBrandPalette');
    const animStage = pinHtml.slice(pinHtml.indexOf('class="tray-pin-anim-stage"'));
    const animIconMatches = animStage.match(/src="\.\.\/icon\.png"/g) ?? [];
    expect(animIconMatches).toHaveLength(3);
  });

  it('accepts every canonical tint across all auxiliary window state handlers', () => {
    for (const rel of [
      'public/tray/tray-menu.js',
      'public/tray/tray-pin-tip.js',
      'public/watcher/watcher-prompt.js',
    ]) {
      const js = read(rel);
      for (const id of CANONICAL_TINT_IDS) {
        expect(js).toContain(`'${id}'`);
      }
    }
  });
});
