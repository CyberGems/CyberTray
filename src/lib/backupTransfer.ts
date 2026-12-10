/**
 * Backup transfer decisions: how the exported JSON payload is built and how
 * an imported backup file is validated and unpacked. Pure module: no React,
 * no Electron, unit-tested in src/lib/backupTransfer.test.ts. App keeps the
 * dialogs, the state writes and the IPC calls.
 */

import type { CyberTrayConfig } from './configDefaults';
import type { CyberFolder, LibraryShortcut } from './appUtils';

export interface BackupPayloadInput {
  config: CyberTrayConfig;
  shortcuts: LibraryShortcut[];
  categories: CyberFolder[];
  schemaVersion: number;
}

/** The export payload: schema version, shortcuts, categories and config. */
export function buildBackupPayload(input: BackupPayloadInput): string {
  const backupConfig: CyberTrayConfig = { ...input.config, folderSchemaVersion: input.schemaVersion };
  return JSON.stringify({
    schemaVersion: input.schemaVersion,
    shortcutsList: input.shortcuts || [],
    categoriesList: input.categories,
    config: backupConfig,
  }, null, 2);
}

/** What a valid backup file holds, before normalization. */
export interface ParsedBackup {
  shortcuts: unknown[];
  categories: unknown[];
  config: Record<string, unknown>;
}

/**
 * Parse an imported backup file. Accepts both the current key names
 * (shortcutsList/categoriesList) and the legacy ones (shortcuts/categories).
 * Returns null when the file is not JSON or lacks the two arrays, which the
 * caller reports as an invalid backup.
 */
export function parseBackupImport(raw: string): ParsedBackup | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  const record = data as Record<string, unknown>;
  const rawShortcuts = Array.isArray(record.shortcutsList) ? record.shortcutsList : record.shortcuts;
  const rawCategories = Array.isArray(record.categoriesList) ? record.categoriesList : record.categories;
  if (!Array.isArray(rawShortcuts) || !Array.isArray(rawCategories)) return null;
  const config = record.config && typeof record.config === 'object'
    ? record.config as Record<string, unknown>
    : {};
  return { shortcuts: rawShortcuts, categories: rawCategories, config };
}