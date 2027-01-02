import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { estimateRowSize } from '../src/lib/shortcutView';

/**
 * Icon-only view mode: a persisted config flag that hides the text column of
 * the grid cards; the shortcut name stays available in the hover tooltip and
 * the aria-label. The list view keeps its text.
 */
const root = path.resolve(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

describe('icon-only view mode', () => {
  it('persists iconOnly through the config sanitizer and defaults it off', () => {
    const defaults = read('src/lib/configDefaults.ts');
    expect(defaults).toContain('iconOnly?: boolean;');
    expect(defaults).toContain("'iconOnly',");
    expect(defaults).toContain("setIfPresent('iconOnly', (v) => keepBoolean(v, false));");
    expect(defaults).toMatch(/showSuiteRecommendations: true,\s*iconOnly: false,/);
  });

  it('hides the card text only in the grid and keeps it in the list view or aria', () => {
    const card = read('src/components/ShortcutCard.tsx');
    const folder = read('src/components/ShortcutFolderTile.tsx');
    expect(card).toContain('const hideText = Boolean(config.iconOnly);');
    expect(folder).toContain('const hideText = Boolean(config.iconOnly);');
    // Both cards keep their aria-label and the hover tooltip with the name.
    expect(card).toContain('aria-label={item.name}');
    expect(card).toContain('showTooltip(e, item.name, tooltipTarget(item))');
    expect(folder).toContain('showTooltip(e, folder.name, path)');
    // Text column is wrapped behind !hideText in both tiles.
    expect((card.match(/\{!hideText && \(/g) ?? []).length).toBeGreaterThanOrEqual(1);
    expect((folder.match(/\{!hideText && \(/g) ?? []).length).toBeGreaterThanOrEqual(1);
  });

  it('offers the toggle in the top bar and in Settings → Appearance', () => {
    const app = read('src/App.tsx');
    expect(app).toContain("handleUpdateConfigSetting('iconOnly', !config.iconOnly)");
    expect(app).toContain("translate('view_mode_icons')");
    expect(app).toContain('aria-pressed={!!config.iconOnly}');
    const appearance = read('src/components/SettingsAppearanceTab.tsx');
    expect(appearance).toContain("handleUpdateConfigSetting('iconOnly', !config.iconOnly)");
    expect(appearance).toContain("translate('view_mode_icons')");
    // The search registry maps the new copy to the view mode unit.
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
    // The radiogroup holds exactly the two view modes and nothing about iconOnly.
    expect(group).toContain('view_mode_grid');
    expect(group).toContain('view_mode_list');
    expect(group).not.toContain('iconOnly');
    expect(group).not.toContain('view_mode_icons');
    // The toggle is its own pressed button after the group.
    const afterGroup = app.slice(groupEnd);
    expect(afterGroup).toContain("handleUpdateConfigSetting('iconOnly', !config.iconOnly)");
    expect(afterGroup).toContain('aria-pressed={!!config.iconOnly}');
    expect(afterGroup).toContain("translate('view_mode_icons')");
    // Settings uses a switch, not a third pressed mode chip.
    const appearance = read('src/components/SettingsAppearanceTab.tsx');
    expect(appearance).toContain('<Toggle');
    expect(appearance).toContain('on={!!config.iconOnly}');
  });

  it('toggles icon-only from the keyboard (Ctrl+I) and lists the chord in the sheet', () => {
    const app = read('src/App.tsx');
    expect(app).toContain("event.key.toLowerCase() === 'i'");
    expect(app).toContain("handleUpdateConfigSetting('iconOnly', !configRef.current.iconOnly)");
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
    expect(grid).toContain('config.iconOnly');
    expect(grid).toContain('config.iconSize + 24');
    expect(grid).toContain('estimateRowSize(rows[index], viewMode, config.iconSize, !!config.iconOnly)');
    const itemRow = { kind: 'items' as const, key: 'items-1', items: [] };
    const itemRowWithItem = { kind: 'items' as const, key: 'items-1', items: [{ item: { id: 1, name: 'x', path: '' } as never, index: 0 }] };
    expect(estimateRowSize(itemRowWithItem, 'grid', 60, true)).toBeLessThan(estimateRowSize(itemRowWithItem, 'grid', 60, false));
    expect(estimateRowSize(itemRowWithItem, 'list', 60, true)).toBe(60);
    expect(estimateRowSize(itemRowWithItem, 'list', 60, false)).toBe(76);
    expect(estimateRowSize(itemRow, 'grid', 60)).toBe(136);
  });
});
