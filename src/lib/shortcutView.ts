/**
 * View decisions for the shortcut grid: which folder tiles open the list, how
 * the rows are chunked (folders first, alphabetical headers in list mode, item
 * rows by column count), the row index map used by selection and focus, and
 * the virtualizer size estimates.
 *
 * Pure module: no React, no DOM, unit-tested in src/lib/shortcutView.test.ts.
 * ShortcutGrid keeps the rendering and the virtualizer wiring.
 */

import { getChildFolders, type CyberFolder, type LibraryShortcut } from './appUtils';

export type ShortcutRow =
  | { kind: 'header'; key: string; letter: string }
  | { kind: 'folders'; key: string; folders: CyberFolder[] }
  | { kind: 'items'; key: string; items: { item: LibraryShortcut; index: number }[] };

/** Alphabetical bucket for list headers; anything non-alphanumeric lands in "#". */
export const alphaLabel = (item: LibraryShortcut): string => {
  const firstLetter = item.name.charAt(0).toUpperCase();
  return firstLetter.match(/[A-Z0-9]/i) ? firstLetter : '#';
};

export interface FolderTilesInput {
  isRealFolder: boolean;
  kindFilterActive: boolean;
  categories: CyberFolder[];
  activeCategory: string;
  searchQuery: string;
}

/**
 * Subfolders drawn before the shortcuts, like the Explorer. Views ("All",
 * favorites) draw none, and an active type filter turns the list into
 * a selection of shortcuts where folders would get in the way.
 */
export function buildFolderTiles(input: FolderTilesInput): CyberFolder[] {
  if (!input.isRealFolder || input.kindFilterActive) return [];
  const children = getChildFolders(input.categories, input.activeCategory);
  const query = input.searchQuery.trim().toLowerCase();
  if (!query) return children;
  return children.filter(folder => folder.name.toLowerCase().includes(query));
}

export interface ShortcutRowsInput {
  filteredShortcuts: LibraryShortcut[];
  folderTiles: CyberFolder[];
  viewMode: 'grid' | 'list';
  iconSortOrder: 'alpha' | 'recent' | 'added';
  columnCount: number;
}

/** Chunk the folders and the shortcuts into render rows, headers included. */
export function buildShortcutRows(input: ShortcutRowsInput): ShortcutRow[] {
  const result: ShortcutRow[] = [];

  // Las subcarpetas abren la lista, en filas del mismo ancho que la rejilla.
  for (let i = 0; i < input.folderTiles.length; i += input.columnCount) {
    result.push({
      kind: 'folders',
      key: `folders-${i}`,
      folders: input.folderTiles.slice(i, i + input.columnCount),
    });
  }

  let pendingItems: { item: LibraryShortcut; index: number }[] = [];

  const flushItems = () => {
    if (pendingItems.length === 0) return;
    result.push({
      kind: 'items',
      key: `items-${pendingItems.map(({ item }) => item.id).join('-')}`,
      items: pendingItems,
    });
    pendingItems = [];
  };

  input.filteredShortcuts.forEach((item, index) => {
    if (input.viewMode === 'list' && input.iconSortOrder === 'alpha') {
      const letter = alphaLabel(item);
      const previous = index > 0 ? input.filteredShortcuts[index - 1] : null;
      if (!previous || letter !== alphaLabel(previous)) {
        flushItems();
        result.push({ kind: 'header', key: `header-list-${letter}`, letter });
      }
    }

    pendingItems.push({ item, index });
    if (pendingItems.length === input.columnCount) flushItems();
  });
  flushItems();
  return result;
}

/** Item id to the row that renders it; selection and focus jump by id. */
export function buildRowIndexMap(rows: ShortcutRow[]): Map<number, number> {
  const indexes = new Map<number, number>();
  rows.forEach((row, rowIndex) => {
    if (row.kind === 'items') {
      row.items.forEach(({ item }) => indexes.set(item.id, rowIndex));
    }
  });
  return indexes;
}

/** Virtualizer estimate per row kind, view mode and icon size. In the
 * icon-only grid the text column is gone, so rows are a tile plus its padding. */
export function estimateRowSize(
  row: ShortcutRow,
  viewMode: 'grid' | 'list',
  iconSize: number,
  iconOnly = false,
): number {
  if (row.kind === 'header') return viewMode === 'list' ? 48 : 64;
  if (iconOnly && viewMode === 'grid') return iconSize + 24;
  // List rows are denser: 10px row gap, tighter card padding and alphabet heads.
  if (iconOnly && viewMode === 'list') return row.kind === 'folders' ? 50 : 54;
  if (row.kind === 'folders') return viewMode === 'list' ? 68 : iconSize + 28;
  return viewMode === 'list' ? 68 : iconSize + 76;
}