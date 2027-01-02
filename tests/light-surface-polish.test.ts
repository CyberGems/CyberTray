import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Light surface polish (suite standard, mirrors CyberLauncher PR #165).
 * Default and Gray keep their neon glows and black shadows; on Light the
 * markers below must neutralize them: neutral token shadows on cards and
 * menus, no colored halos or drop shadows, a bright hover wash on cards,
 * softened badge opacity and AA-neutral header and scrollbar ink.
 */
const root = path.resolve(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
const css = read('src/index.css');

function readBlock(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`Missing block ${selector}`);
  const body = css.slice(start, css.indexOf('\n}', start));
  const tokens: Record<string, string> = {};
  for (const match of body.matchAll(/(--ct-[a-z0-9-]+):\s*([^;]+);/gi)) {
    tokens[match[1]] = match[2].trim();
  }
  return tokens;
}

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16)) as [number, number, number];
}

function parseColor(value: string): { rgb: [number, number, number]; alpha: number } {
  const hex = value.match(/^#([0-9a-f]{6})$/i);
  if (hex) return { rgb: hexToRgb(value), alpha: 1 };
  const rgb = value.match(/^rgb\((\d+)\s+(\d+)\s+(\d+)\s*\/\s*([\d.]+)\)$/i);
  if (!rgb) throw new Error(`Unsupported color ${value}`);
  return { rgb: [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])], alpha: Number(rgb[4]) };
}

function composite(color: { rgb: [number, number, number]; alpha: number }, bg: [number, number, number]) {
  return color.rgb.map((channel, i) => Math.round(channel * color.alpha + bg[i] * (1 - color.alpha))) as [number, number, number];
}

function luminance(rgb: number[]): number {
  const channels = rgb.map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(a: number[], b: number[]): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const light = readBlock('[data-surface="light"]');
const appBg = hexToRgb(light['--ct-bg-app']);
const panelBg = hexToRgb('#ffffff');

describe('Light surface polish', () => {
  it('uses neutral token shadows on Light and keeps the heavy dark ones for Default and Gray', () => {
    const def = readBlock('[data-surface="default"]');
    const gray = readBlock('[data-surface="gray"]');
    expect(def['--ct-card-shadow']).toContain('rgb(0 0 0 / 0.30)');
    expect(gray['--ct-card-shadow']).toContain('rgb(0 0 0 / 0.30)');
    expect(def['--ct-menu-shadow']).toContain('rgb(0 0 0 / 0.80)');
    expect(light['--ct-card-shadow']).toBe('0 1px 2px rgb(31 41 51 / 0.06), 0 4px 12px rgb(31 41 51 / 0.08)');
    expect(light['--ct-card-shadow-hover']).toBe('0 2px 6px rgb(31 41 51 / 0.08), 0 8px 20px rgb(31 41 51 / 0.10)');
    expect(light['--ct-menu-shadow']).toBe('0 10px 24px rgb(31 41 51 / 0.14), 0 2px 6px rgb(31 41 51 / 0.08)');
    expect(light['--ct-toast-shadow']).toContain('rgb(31 41 51 / 0.12)');
    for (const token of ['--ct-card-shadow', '--ct-card-shadow-hover', '--ct-menu-shadow', '--ct-toast-shadow']) {
      expect(light[token], token).not.toMatch(/rgb\(0 0 0/);
    }
  });

  it('lifts Light cards with a bright wash instead of darkening them', () => {
    expect(light['--ct-card-hover']).toBe('rgb(255 255 255 / 0.72)');
    expect(light['--ct-fill-hover']).toBe('rgb(100 116 139 / 0.08)');
    const def = readBlock('[data-surface="default"]');
    const gray = readBlock('[data-surface="gray"]');
    expect(def['--ct-card-hover']).toBe('rgb(255 255 255 / 0.08)');
    expect(gray['--ct-card-hover']).toBe('rgb(255 255 255 / 0.08)');
    const card = read('src/components/ShortcutCard.tsx');
    const folder = read('src/components/ShortcutFolderTile.tsx');
    expect((card.match(/ct-card-hover/g) ?? []).length).toBe(2);
    expect(folder.includes('ct-card-hover')).toBe(true);
    expect(card.includes('hover:bg-[var(--ct-card-hover)]')).toBe(true);
    expect(folder.includes('hover:bg-[var(--ct-card-hover)]')).toBe(true);
    expect(card.includes('hover:bg-[var(--ct-fill-hover)]')).toBe(false);
    expect(folder.includes('hover:bg-[var(--ct-fill-hover)]')).toBe(false);
  });

  it('drops decorative glows and icon drop shadows on Light only through markers', () => {
    const rules: [string, RegExp][] = [
      ['icon glow', /\[data-surface="light"\] \.ct-icon-glow\s*\{[^}]*filter:\s*none !important/s],
      ['glow suppression', /\[data-surface="light"\] \.ct-glow,\s*\n\[data-surface="light"\] \.ct-glow:hover,\s*\n\[data-surface="light"\] \.ct-glow-hover:hover\s*\{[^}]*box-shadow:\s*none !important/s],
      ['menu shadow + no blur', /\[data-surface="light"\] \.ct-menu\s*\{[^}]*box-shadow:\s*var\(--ct-menu-shadow\) !important;[^}]*backdrop-filter:\s*none !important/s],
      ['modal shadow', /\[data-surface="light"\] \.ct-modal\s*\{[^}]*box-shadow:\s*0 14px 38px rgb\(31 41 51 \/ 0\.18\) !important/s],
      ['toast shadow', /\[data-surface="light"\] \.ct-toast\s*\{[^}]*box-shadow:\s*var\(--ct-toast-shadow\) !important;[^}]*backdrop-filter:\s*none !important/s],
      ['toast progress', /\[data-surface="light"\] \.ct-toast-progress\s*\{[^}]*box-shadow:\s*none !important/s],
    ];
    for (const [label, pattern] of rules) expect(css, label).toMatch(pattern);

    // Card, menu and toast markers are used by the components.
    for (const rel of [
      'src/components/ShortcutCard.tsx',
      'src/components/ToastStack.tsx',
      'src/components/NotificationCenter.tsx',
      'src/components/Toggle.tsx',
      'src/components/TelemetryBar.tsx',
      'src/components/ThemePreviewCard.tsx',
      'src/components/ShelfOverlays.tsx',
      'src/components/SettingsHotspotsSection.tsx',
      'src/components/SettingsAppearanceTab.tsx',
      'src/components/ShortcutFormModal.tsx',
      'src/components/ShortcutGrid.tsx',
      'src/components/ProcessMatrixView.tsx',
      'src/App.tsx',
    ]) {
      expect(read(rel), `${rel} must mark its glows`).toMatch(/\bct-(?:glow|glow-hover|icon-glow|menu|modal|toast)\b/);
    }

    // No rgba(0,0,0,...) shadow literal may reappear in a Light-specific rule.
    for (const match of css.matchAll(/\[data-surface="light"\][^{]*\{([^}]*)\}/gs)) {
      expect(match[1], 'Light rule with black shadow').not.toMatch(/rgba?\(0[ ,]+0[ ,]+0/);
    }
  });

  it('softens status badge opacity a touch on Light without touching Default/Gray', () => {
    expect(css).toMatch(/\[data-surface="light"\] \.ct-badge\s*\{\s*opacity:\s*0\.82;\s*\}/s);
    expect(css).not.toMatch(/\[data-surface="(?:default|gray)"\][^{]*\.ct-badge/);
    const notification = read('src/components/NotificationCenter.tsx');
    expect(notification).toMatch(/ct-badge[^`]*shadow-\[0_0_8px_rgba\(34,211,238,0\.8\)\]/);
  });

  it('keeps Light headers, tabs and chevrons in AA neutral ink', () => {
    expect(css).toMatch(/\[data-surface="light"\] \.ct-heading,\s*\n\[data-surface="light"\] \.ct-heading svg,\s*\n\[data-surface="light"\] \.ct-chevron\s*\{[^}]*color:\s*var\(--ct-text-2\) !important/s);
    expect(css).toMatch(/\[data-surface="light"\] \.ct-tab\[aria-selected="true"\],\s*\n\[data-surface="light"\] \.ct-tab\[aria-selected="true"\] svg\s*\{[^}]*color:\s*var\(--ct-text\) !important/s);
    const ink = parseColor(light['--ct-text-2']);
    expect(contrast(composite(ink, appBg), appBg)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(composite(parseColor(light['--ct-text']), appBg), appBg)).toBeGreaterThanOrEqual(4.5);
    expect(read('src/App.tsx')).toContain('data-no-dead-zone className="ct-heading h-12 shrink-0');
    expect(read('src/components/TelemetryBar.tsx')).toContain('data-no-dead-zone className="ct-heading h-12 shrink-0');
    expect(read('src/components/SettingsPanel.tsx')).toContain('ct-tab flex items-center');
    expect(read('src/components/ShortcutFolderTile.tsx')).toContain('ct-chevron');
  });

  it('keeps Light scrollbars above the 3:1 non-text contrast bar with a readable hover and rail', () => {
    for (const token of ['--ct-scrollbar-thumb', '--ct-scrollbar-thumb-hover']) {
      const color = parseColor(light[token]);
      const onApp = composite(color, appBg);
      const ratio = contrast(onApp, appBg);
      expect(ratio, `${token} on --ct-bg-app (${ratio.toFixed(2)})`).toBeGreaterThanOrEqual(3);
      expect(contrast(composite(color, panelBg), panelBg), `${token} on white`).toBeGreaterThanOrEqual(3);
    }
    expect(light['--ct-scrollbar-corner']).toBeDefined();
    expect(css).toMatch(/\[data-surface="light"\] \.custom-scrollbar::-webkit-scrollbar-thumb:hover,\s*\n\[data-surface="light"\] \.custom-scrollbar::-webkit-scrollbar-thumb:active\s*\{[^}]*background:\s*var\(--ct-scrollbar-thumb-hover\)/s);
    expect(css).toMatch(/\.custom-scrollbar::-webkit-scrollbar-thumb:active,\s*\n\[data-cyber-scroll\]::-webkit-scrollbar-thumb:active\s*\{/);
    expect(css).toMatch(/::-webkit-scrollbar-corner\s*\{\s*\n\s*background:\s*var\(--ct-scrollbar-corner\);/);
  });

  it('opens the Settings panel without a translucent first frame and neutralizes the peek shadow', () => {
    const panel = read('src/components/SettingsPanel.tsx');
    expect(panel).toContain("initial={{ x: '100%' }}");
    expect(panel).toContain("exit={{ x: '100%' }}");
    expect(panel).not.toContain('opacity: 0.9');
    expect(css).toMatch(/\[data-surface="light"\] \.settings-overlay\.is-peeking \+ \[role="dialog"\]\s*\{[^}]*box-shadow:\s*0 10px 30px rgb\(31 41 51 \/ 0\.14\) !important/s);
    expect(css).toContain('--settings-saved-shadow: none;');
  });

  it('gives auxiliary windows the same pale palette without dark-surface shadows', () => {
    const tray = read('public/tray/tray-menu.css');
    const watcher = read('public/watcher/watcher-prompt.css');
    const pin = read('public/tray/tray-pin-tip.css');
    for (const [label, source] of [['tray', tray], ['watcher', watcher], ['pin', pin]] as const) {
      expect(source, `${label} light shadow token`).toMatch(/html\[data-surface="light"\] \{[^}]*--ct-card-shadow:/s);
      expect(source, `${label} light shadow is neutral`).not.toMatch(/html\[data-surface="light"\] \{[^}]*rgb\(0[ ,]+0[ ,]+0/s);
    }
    expect(tray).toContain('box-shadow: var(--ct-card-shadow);');
    expect(tray).toContain('box-shadow: var(--ct-tooltip-shadow);');
    expect(tray).toContain('box-shadow: var(--ct-status-dot-shadow);');
    expect(watcher).toContain('box-shadow: var(--ct-card-shadow);');
    expect(watcher).toContain('box-shadow: var(--ct-dot-shadow);');
    expect(watcher).toContain('box-shadow: var(--ct-meter-shadow);');
    expect(watcher).toContain('--ct-scrollbar-thumb: rgba(71, 85, 105, 0.55);');
    expect(pin).toContain('filter: var(--ct-cursor-shadow);');
    expect(pin).toContain('filter: var(--ct-drag-shadow);');
  });
});
