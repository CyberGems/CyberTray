import { describe, expect, it } from 'vitest';
import { buildBackupPayload, parseBackupImport } from './backupTransfer';
import { FOLDER_SCHEMA_VERSION } from './configDefaults';
import type { CyberTrayConfig } from './configDefaults';
import type { CyberFolder, LibraryShortcut } from './appUtils';

const CONFIG = { theme: 'cyan', iconSize: 60 } as CyberTrayConfig;
const SHORTCUTS = [{ id: 1, name: 'App', path: 'C:/app.exe' }] as LibraryShortcut[];
const CATEGORIES = [{ id: 'root', name: 'Root', color: '#fff', parentId: null, order: 0 }] as CyberFolder[];

describe('buildBackupPayload', () => {
  it('serializes the schema version, the lists and the config stamped with it', () => {
    const parsed = JSON.parse(buildBackupPayload({
      config: CONFIG, shortcuts: SHORTCUTS, categories: CATEGORIES, schemaVersion: FOLDER_SCHEMA_VERSION,
    }));
    expect(parsed.schemaVersion).toBe(FOLDER_SCHEMA_VERSION);
    expect(parsed.shortcutsList).toEqual(SHORTCUTS);
    expect(parsed.categoriesList).toEqual(CATEGORIES);
    expect(parsed.config.theme).toBe('cyan');
    expect(parsed.config.folderSchemaVersion).toBe(FOLDER_SCHEMA_VERSION);
  });

  it('falls back to an empty shortcut list when the ref is empty', () => {
    const parsed = JSON.parse(buildBackupPayload({
      config: CONFIG, shortcuts: [] as unknown as LibraryShortcut[], categories: CATEGORIES, schemaVersion: 1,
    }));
    expect(parsed.shortcutsList).toEqual([]);
  });
});

describe('parseBackupImport', () => {
  it('unpacks a valid backup', () => {
    const raw = JSON.stringify({
      schemaVersion: FOLDER_SCHEMA_VERSION,
      shortcutsList: SHORTCUTS,
      categoriesList: CATEGORIES,
      config: { theme: 'violet' },
    });
    const parsed = parseBackupImport(raw);
    expect(parsed).not.toBeNull();
    expect(parsed!.shortcuts).toEqual(SHORTCUTS);
    expect(parsed!.categories).toEqual(CATEGORIES);
    expect(parsed!.config).toEqual({ theme: 'violet' });
  });

  it('accepts the legacy key names', () => {
    const raw = JSON.stringify({ shortcuts: SHORTCUTS, categories: CATEGORIES });
    const parsed = parseBackupImport(raw);
    expect(parsed!.shortcuts).toEqual(SHORTCUTS);
    expect(parsed!.config).toEqual({});
  });

  it('rejects broken JSON and missing or non-array lists', () => {
    expect(parseBackupImport('not json')).toBeNull();
    expect(parseBackupImport(JSON.stringify({ config: {} }))).toBeNull();
    expect(parseBackupImport(JSON.stringify({ shortcutsList: 'x', categoriesList: [] }))).toBeNull();
    expect(parseBackupImport(JSON.stringify(42))).toBeNull();
  });
});