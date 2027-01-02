import { describe, expect, it } from 'vitest';
import {
  alphaLabel,
  buildFolderTiles,
  buildRowIndexMap,
  buildShortcutRows,
  estimateRowSize,
} from './shortcutView';
import type { CyberFolder, LibraryShortcut } from './appUtils';

const folder = (id: string, name: string, parentId: string | null): CyberFolder => ({
  id, name, color: '#fff', parentId, order: 0,
});
const shortcut = (id: number, name: string): LibraryShortcut => ({ id, name, path: `C:\\Apps\\${name}.exe` });

const TOOLS = folder('tools', 'Tools', null);
const BROWSERS = folder('browsers', 'Browsers', null);
const CHAT = folder('chat', 'Chat', 'tools');

describe('alphaLabel', () => {
  it('uses the first alphanumeric letter and falls back to "#"', () => {
    expect(alphaLabel(shortcut(1, 'Alpha'))).toBe('A');
    expect(alphaLabel(shortcut(2, '123 apps'))).toBe('1');
    expect(alphaLabel(shortcut(3, '¡exclamado!'))).toBe('#');
    expect(alphaLabel(shortcut(4, ''))).toBe('#');
  });
});

describe('buildFolderTiles', () => {
  const categories = [TOOLS, BROWSERS, CHAT];

  it('draws children only inside a real folder', () => {
    expect(buildFolderTiles({
      isRealFolder: false, kindFilterActive: false, categories, activeCategory: 'tools', searchQuery: '',
    })).toEqual([]);
    expect(buildFolderTiles({
      isRealFolder: true, kindFilterActive: false, categories, activeCategory: 'tools', searchQuery: '',
    })).toEqual([CHAT]);
  });

  it('draws none while a type filter is active', () => {
    expect(buildFolderTiles({
      isRealFolder: true, kindFilterActive: true, categories, activeCategory: 'tools', searchQuery: '',
    })).toEqual([]);
  });

  it('filters children by the search query', () => {
    expect(buildFolderTiles({
      isRealFolder: true, kindFilterActive: false, categories, activeCategory: 'tools', searchQuery: 'CHA',
    })).toEqual([CHAT]);
    expect(buildFolderTiles({
      isRealFolder: true, kindFilterActive: false, categories, activeCategory: 'tools', searchQuery: 'zzz',
    })).toEqual([]);
  });
});

describe('buildShortcutRows', () => {
  const items = [shortcut(1, 'Alpha'), shortcut(2, 'Amber'), shortcut(3, 'Bolt')];

  it('chunks folders first, then items, by column count', () => {
    const rows = buildShortcutRows({
      filteredShortcuts: items,
      folderTiles: [TOOLS, BROWSERS],
      viewMode: 'grid',
      iconSortOrder: 'recent',
      columnCount: 2,
    });
    expect(rows.map(row => row.kind)).toEqual(['folders', 'items', 'items']);
    if (rows[0].kind === 'folders') expect(rows[0].folders).toHaveLength(2);
    if (rows[1].kind === 'items') expect(rows[1].items.map(i => i.item.id)).toEqual([1, 2]);
    if (rows[2].kind === 'items') expect(rows[2].items.map(i => i.item.id)).toEqual([3]);
  });

  it('splits items across rows when they exceed the column count', () => {
    const rows = buildShortcutRows({
      filteredShortcuts: items, folderTiles: [], viewMode: 'grid', iconSortOrder: 'recent', columnCount: 2,
    });
    expect(rows).toHaveLength(2);
    if (rows[1].kind === 'items') expect(rows[1].items.map(i => i.item.id)).toEqual([3]);
  });

  it('inserts alphabetical headers only in list mode sorted by alpha', () => {
    const list = buildShortcutRows({
      filteredShortcuts: items, folderTiles: [], viewMode: 'list', iconSortOrder: 'alpha', columnCount: 4,
    });
    expect(list.map(row => row.kind)).toEqual(['header', 'items', 'header', 'items']);
    if (list[0].kind === 'header') expect(list[0].letter).toBe('A');
    if (list[2].kind === 'header') expect(list[2].letter).toBe('B');

    const grid = buildShortcutRows({
      filteredShortcuts: items, folderTiles: [], viewMode: 'grid', iconSortOrder: 'alpha', columnCount: 4,
    });
    expect(grid.some(row => row.kind === 'header')).toBe(false);
  });

  it('returns nothing for an empty view', () => {
    expect(buildShortcutRows({
      filteredShortcuts: [], folderTiles: [], viewMode: 'grid', iconSortOrder: 'alpha', columnCount: 4,
    })).toEqual([]);
  });
});

describe('buildRowIndexMap / estimateRowSize', () => {
  const rows = buildShortcutRows({
    filteredShortcuts: [shortcut(7, 'Zed'), shortcut(8, 'Nia')],
    folderTiles: [],
    viewMode: 'grid',
    iconSortOrder: 'recent',
    columnCount: 4,
  });

  it('maps item ids to their row', () => {
    const map = buildRowIndexMap(rows);
    expect(map.get(7)).toBe(0);
    expect(map.get(8)).toBe(0);
    expect(map.size).toBe(2);
  });

  it('estimates each row kind per view mode', () => {
    const header = rows.find(row => row.kind === 'header') ?? { kind: 'header' as const, key: 'k', letter: 'A' };
    expect(estimateRowSize(header, 'grid', 60)).toBe(64);
    expect(estimateRowSize(header, 'list', 60)).toBe(48);
    const folders = { kind: 'folders' as const, key: 'k', folders: [TOOLS] };
    expect(estimateRowSize(folders, 'grid', 60)).toBe(88);
    expect(estimateRowSize(folders, 'list', 60)).toBe(68);
    const items = rows[0];
    expect(estimateRowSize(items, 'grid', 60)).toBe(136);
    expect(estimateRowSize(items, 'list', 60)).toBe(68);
  });
});