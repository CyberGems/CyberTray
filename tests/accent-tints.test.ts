import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

function extractBlock(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`${escaped}\\s*\\{([\\s\\S]*?)\\}`));
  return match ? match[1] : '';
}

describe('accent tints standardization', () => {
  it('keeps accent tints active on Gray surface and defines Silver in main and auxiliary CSS', () => {
    const mainCss = read('src/index.css');
    expect(mainCss).toContain('.theme-silver');
    expect(mainCss).toContain('[data-surface="light"].theme-silver');
    expect(mainCss).toContain('[data-surface="gray"].theme-silver .text-cyan-400');

    const grayBlockMain = extractBlock(mainCss, '[data-surface="gray"]');
    expect(grayBlockMain).not.toBe('');
    expect(grayBlockMain).not.toContain('--neon-glow-color');
    expect(grayBlockMain).not.toContain('--neon-glow-color-raw');
    expect(grayBlockMain).not.toContain('--neon-glow-border');

    for (const rel of [
      'public/tray/tray-menu.css',
      'public/tray/tray-pin-tip.css',
      'public/watcher/watcher-prompt.css',
    ]) {
      const css = read(rel);
      expect(css).toContain('html[data-theme="silver"]');
      expect(css).toContain('html[data-surface="light"][data-theme="silver"]');

      const grayBlock = extractBlock(css, 'html[data-surface="gray"]');
      expect(grayBlock).not.toBe('');
      expect(grayBlock).not.toMatch(/--accent(?:-rgb|-glow)?:/);
      expect(grayBlock).not.toMatch(/--border:/);
      expect(grayBlock).not.toMatch(/--bg-hover:/);
    }
  });

  it('protects brand wordmarks and logo halo from user accent tints', () => {
    const logoTsx = read('src/components/CyberTrayLogo.tsx');
    expect(logoTsx).toContain('--logo-accent');
    expect(logoTsx).not.toContain('--neon-glow-color');

    const mainCss = read('src/index.css');
    expect(mainCss).toContain('.ct-wordmark-tray { color: var(--logo-accent); }');
    expect(mainCss).not.toMatch(/\[data-surface="light"\]\s*\.ct-wordmark-tray/);

    const trayCss = read('public/tray/tray-menu.css');
    expect(trayCss).toContain('--brand-accent: #22d3ee;');
    expect(trayCss).toContain('--brand-accent: #0e7490;');
    expect(extractBlock(trayCss, '.head-title-accent')).toContain('color: var(--brand-accent);');
  });

  it('accepts silver across all auxiliary window state handlers', () => {
    for (const rel of [
      'public/tray/tray-menu.js',
      'public/tray/tray-pin-tip.js',
      'public/watcher/watcher-prompt.js',
    ]) {
      const js = read(rel);
      expect(js).toContain("'silver'");
    }
  });
});
