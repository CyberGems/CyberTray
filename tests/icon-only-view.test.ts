import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { estimateRowSize } from '../src/lib/shortcutView';
import { resolveIconOnly } from '../src/lib/configDefaults';

/**
 * Icon-only view mode: a persisted config flag that hides the text column of
 * the cards in both grid and list; the shortcut name stays available in the
 * hover tooltip and the aria-label. The state is remembered per surface.
 */
const root = path.resolve(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

describe('icon-only view mode', () => {
  it('persists iconOnly and the per-surface map through the config sanitizer', () => {
    const defaults = read('src/lib/configDefaults.ts');
    expect(defaults).toContain('iconOnly?: boolean;');
    expect(defaults).toContain('iconOnlyBySurface?:');
    expect(defaults).toContain("'iconOnly',");
    expect(defaults).toContain("'iconOnlyBySurface',");
    expect(defaults).toContain("setIfPresent('iconOnly', (v) => keepBoolean(v, false));");
    expect(defaults).toMatch(/showSuiteRecommendations: true,\s*iconOnly: false,/);
    // Effective state: the surface map wins over the legacy global flag.
    expect(resolveIconOnly({ iconOnly: false, surfaceTheme: 'light', iconOnlyBySurface: { light: true } })).toBe(true);
    expect(resolveIconOnly({ iconOnly: true, surfaceTheme: 'light', iconOnlyBySurface: { light: false } })).toBe(false);
    expect(resolveIconOnly({ iconOnly: true, surfaceTheme: 'gray' })).toBe(true);
    expect(resolveIconOnly({})).toBe(false);
  });

  it('hides the card text in both views and keeps the name in the tooltip and aria', () => {
    const card = read('src/components/ShortcutCard.tsx');
    const folder = read('src/components/ShortcutFolderTile.tsx');
    expect(card).toContain('const hideText = resolveIconOnly(config);');
    expect(folder).toContain('const hideText = resolveIconOnly(config);');
    expect(card).toContain('aria-label={item.name}');
    expect(card).toContain('showTooltip(e, item.name, tooltipTarget(item))');
    expect(folder).toContain('showTooltip(e, folder.name, path)');
    expect((card.match(/\{!hideText && \(/g) ?? []).length).toBeGreaterThanOrEqual(1);
    expect((folder.match(/\{!hideText && \(/g) ?? []).length).toBeGreaterThanOrEqual(1);
  });

  it('drops the edit button and leaves no empty placeholder in icon-only mode', () => {
    const card = read('src/components/ShortcutCard.tsx');
    // Both edit buttons (list and grid) are gated by !hideText.
    const gated = card.match(/\{!selectionMode && !hideText && \(/g) ?? [];
    expect(gated.length).toBe(2);
    // The list badges are not rendered at all instead of opacity-0 (no gap).
    expect(card).not.toContain("${hideText ? 'opacity-0 pointer-events-none' : ''}");
  });

  it('offers the toggle in the top bar and in Settings → Appearance, remembered per surface', () => {
    const app = read('src/App.tsx');
    expect(app).toContain('setIconOnlyForSurface');
    expect(app).toContain('iconOnlyBySurface: { ...(current.iconOnlyBySurface || {}), [surface]: next }');
    expect(app).toContain("translate('view_mode_icons')");
    expect(app).toContain('aria-pressed={iconOnly}');
    const appearance = read('src/components/SettingsAppearanceTab.tsx');
    expect(appearance).toContain('resolveIconOnly(config)');
    expect(appearance).toContain('iconOnlyBySurface');
    expect(appearance).toContain("translate('view_mode_icons')");
    const search = read('src/lib/settingsSearch.ts');
    expect(search).toContain("'view_mode_icons'");
    expect(search).toContain("'view_mode_icons_tooltip'");
  });

  it('translates the new labels in all six catalogs', () => {
    const english = JSON.parse(read('src/shared/locales/en.json')) as Record<string, string>;
    for (const locale of ['en', 'es', 'de', 'fr', 'it', 'pt']) {
      const catalog = JSON.parse(read(`src/shared/locales/${locale}.json`)) as Record<string, string>;
      for (const key of ['view_mode_icons', 'view_mode_icons_tooltip']) {
        expect(typeof catalog[key], `${locale} ${key}`).toBe('string');
        expect(catalog[key].trim().length, `${locale} ${key}`).toBeGreaterThan(0);
        if (locale !== 'en') expect(catalog[key], `${locale} ${key}`).not.toBe(english[key]);
      }
    }
    expect(english.view_mode_icons).toBe('Icon Only');
  });

  it('keeps the icon-only toggle outside the grid/list radiogroup so only one view highlight shows', () => {
    const app = read('src/App.tsx');
    const groupStart = app.indexOf('role="radiogroup"');
    expect(groupStart).toBeGreaterThan(-1);
    const groupEnd = app.indexOf('</div>', app.indexOf('aria-label={translate(\'view_mode_list\')}', groupStart));
    const group = app.slice(groupStart, groupEnd);
    expect(group).toContain('view_mode_grid');
    expect(group).toContain('view_mode_list');
    expect(group).not.toContain('iconOnly');
    expect(group).not.toContain('view_mode_icons');
    const afterGroup = app.slice(groupEnd);
    expect(afterGroup).toContain('setIconOnlyForSurface(!iconOnly)');
    expect(afterGroup).toContain('aria-pressed={iconOnly}');
    expect(afterGroup).toContain("translate('view_mode_icons')");
    const appearance = read('src/components/SettingsAppearanceTab.tsx');
    expect(appearance).toContain('<Toggle');
    expect(appearance).toContain('on={iconOnlyState}');
  });

  it('toggles icon-only from the keyboard (Ctrl+I) and lists the chord in the sheet', () => {
    const app = read('src/App.tsx');
    expect(app).toContain("event.key.toLowerCase() === 'i'");
    expect(app).toContain('setIconOnlyForSurface(!resolveIconOnly(configRef.current))');
    const sheet = read('src/lib/keyboardShortcutsSheet.ts');
    expect(sheet).toContain("export const KEYBOARD_SHORTCUTS_ICON_ONLY = 'Ctrl+I';");
    expect(sheet).toContain("labelKey: 'shortcuts_sheet_toggle_icons'");
    const english = JSON.parse(read('src/shared/locales/en.json')) as Record<string, string>;
    for (const locale of ['en', 'es', 'de', 'fr', 'it', 'pt']) {
      const catalog = JSON.parse(read(`src/shared/locales/${locale}.json`)) as Record<string, string>;
      expect(catalog.shortcuts_sheet_toggle_icons, `${locale} chord label`).toBeTruthy();
      if (locale !== 'en') expect(catalog.shortcuts_sheet_toggle_icons).not.toBe(english.shortcuts_sheet_toggle_icons);
    }
  });

  it('narrows grid columns and row estimates in icon-only mode', () => {
    const grid = read('src/components/ShortcutGrid.tsx');
    expect(grid).toContain('resolveIconOnly(config)');
    expect(grid).toContain('config.iconSize + 24');
    expect(grid).toContain('estimateRowSize(rows[index], viewMode, config.iconSize, !!resolveIconOnly(config))');
    const itemRow = { kind: 'items' as const, key: 'items-1', items: [] };
    const itemRowWithItem = { kind: 'items' as const, key: 'items-1', items: [{ item: { id: 1, name: 'x', path: '' } as never, index: 0 }] };
    expect(estimateRowSize(itemRowWithItem, 'grid', 60, true)).toBeLessThan(estimateRowSize(itemRowWithItem, 'grid', 60, false));
    expect(estimateRowSize(itemRowWithItem, 'list', 60, true)).toBe(54);
    expect(estimateRowSize(itemRowWithItem, 'list', 60, false)).toBe(68);
    expect(estimateRowSize(itemRow, 'grid', 60)).toBe(136);
  });
});

describe('denser list view', () => {
  it('tightens the list row gap, card padding and alphabet headers', () => {
    const grid = read('src/components/ShortcutGrid.tsx');
    expect(grid).toContain('const LIST_ROW_GAP = 10;');
    expect(grid).toContain("viewMode === 'list' ? LIST_ROW_GAP : ROW_GAP");
    expect(grid).toContain('col-span-full mt-2 mb-1');
    const card = read('src/components/ShortcutCard.tsx');
    expect(card).toContain('rounded-xl px-2.5 py-1.5 flex items-center justify-between');
    const folder = read('src/components/ShortcutFolderTile.tsx');
    expect(folder).toContain('rounded-xl px-2.5 py-1.5 flex items-center justify-between');
  });
});

describe('marquee triggers and speed', () => {
  it('scrolls the shortcut name too, only while hovering the tile', () => {
    const card = read('src/components/ShortcutCard.tsx');
    // Both the list and the grid name are rendered with MarqueeText.
    expect((card.match(/<MarqueeText text=\{item\.name\}/g) ?? []).length).toBe(2);
    const marquee = read('src/components/MarqueeText.tsx');
    expect(marquee).not.toContain('IntersectionObserver');
    expect(marquee).not.toContain('auto');
    // Hover-only trigger lives in the CSS.
    const css = read('src/index.css');
    expect(css).toMatch(/\.group:hover \.ct-marquee-run[^{]*\{[^}]*animation:\s*ct-marquee-slide/s);
    expect(css).not.toContain('ct-marquee-auto');
  });

  it('also triggers the marquee with keyboard focus (focus-visible)', () => {
    const css = read('src/index.css');
    expect(css).toMatch(/\.group:hover \.ct-marquee-run,\s*\n\.group:has\(:focus-visible\) \.ct-marquee-run\s*\{[^}]*animation:\s*ct-marquee-slide/s);
    expect(css).toMatch(/\.group:hover \.ct-marquee,\s*\n\.group:has\(:focus-visible\) \.ct-marquee\s*\{[^}]*mask-image:\s*none/s);
  });

  it('slides slower than the old 26 px/s pace', () => {
    const marquee = read('src/components/MarqueeText.tsx');
    const speed = marquee.match(/shift\s*\/\s*(\d+(?:\.\d+)?)/);
    expect(speed, 'marquee speed literal').not.toBeNull();
    expect(Number(speed![1])).toBeLessThan(26);
    expect(Number(speed![1])).toBeGreaterThanOrEqual(12);
  });
});
