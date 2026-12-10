/**
 * Drop ingestion decisions: how files dropped from the system shell become
 * shortcuts (identity by path + arguments, relocate-or-favorite updates,
 * exact duplicates as no-ops), which feedback the outcome deserves, and which
 * category a drop lands in depending on the active view.
 *
 * Pure module: no React, no DOM, no Electron. Unit-tested in
 * src/lib/dropIngest.test.ts. App keeps the IPC resolution and the toasts.
 */

import { UNCATEGORIZED_ID, type LibraryShortcut } from './appUtils';

/** A file resolved by the main process before ingestion. */
export interface ResolvedDrop {
  path: string;
  name: string;
  iconPath?: string;
  arguments?: string;
  cwd?: string;
}

export interface DropIngestInput {
  resolved: ResolvedDrop[];
  existing: LibraryShortcut[];
  targetCategory: string;
  markFavorite?: boolean;
  /** Timestamp for new ids and addedTimestamp; passed in to keep this pure. */
  now: number;
}

export interface DropIngestResult {
  shortcuts: LibraryShortcut[];
  added: number;
  updated: number;
  duplicates: number;
}

/** Identity key: destination path + arguments, both lowercased. */
function dupKey(path: string, args: string): string {
  return JSON.stringify([(path || '').toLowerCase(), (args || '').toLowerCase()]);
}

/**
 * Fold the resolved drops into the shortcut list: new entries are appended,
 * an existing match is only touched when it really changes (relocated to
 * another category or favorited for the first time), and an exact duplicate
 * is a no-op counted as such.
 */
export function ingestDroppedFiles(input: DropIngestInput): DropIngestResult {
  const shortcuts = [...input.existing];
  let added = 0;
  let updated = 0;
  let duplicates = 0;

  input.resolved.forEach((resolved, i) => {
    const finalArgs = resolved.arguments || '';
    const key = dupKey(resolved.path, finalArgs);
    const existingIndex = shortcuts.findIndex(s => dupKey(s.path, s.arguments || '') === key);

    if (existingIndex !== -1) {
      const existing = shortcuts[existingIndex];
      const willChangeCategory = existing.category !== input.targetCategory;
      const willMarkFavorite = !!input.markFavorite && !existing.isFavorite;
      if (willChangeCategory || willMarkFavorite) {
        shortcuts[existingIndex] = {
          ...existing,
          category: input.targetCategory,
          ...(input.markFavorite ? { isFavorite: true } : {}),
        };
        updated++;
      } else {
        duplicates++;
      }
      return;
    }

    shortcuts.push({
      id: input.now + i,
      name: resolved.name,
      path: resolved.path,
      category: input.targetCategory,
      iconPath: resolved.iconPath || '',
      isAdmin: false,
      delay: 0,
      arguments: finalArgs,
      cwd: resolved.cwd || '',
      usageCount: 0,
      addedTimestamp: input.now,
      ...(input.markFavorite ? { isFavorite: true } : {}),
    });
    added++;
  });

  return { shortcuts, added, updated, duplicates };
}

export interface DropOutcomeCounts {
  added: number;
  updated: number;
  duplicates: number;
  resolveFailures: number;
}

/** Which feedback the drop deserves, in priority order; null when nothing happened. */
export function resolveDropOutcome(counts: DropOutcomeCounts): 'added' | 'updated' | 'duplicates' | 'resolve-error' | null {
  if (counts.added > 0) return 'added';
  if (counts.updated > 0) return 'updated';
  if (counts.duplicates > 0) return 'duplicates';
  if (counts.resolveFailures > 0) return 'resolve-error';
  return null;
}

/**
 * The category a drop lands in: "All" and "Favorites" are views, not real
 * folders, so their drops go to the uncategorized tray; a real folder keeps
 * its own id (the "all" pseudo-tab maps to uncategorized as well).
 */
export function dropTargetCategory(activeCategory: string): string {
  return activeCategory === 'all' || activeCategory === 'favorites' ? UNCATEGORIZED_ID : activeCategory;
}