import { afterAll, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildImportBackupSnapshot,
  createImportPipeline,
  normalizeImportSources,
  parseImportBackup,
  validateImportPlan,
} from '../electron/importPipeline';
import { UNCATEGORIZED_ID, type CyberFolder } from '../src/lib/appUtils';
import type { CyberTrayConfig } from '../src/lib/configDefaults';
import type { ImportPlan } from '../src/lib/shortcutImport';

const ROOT_CATEGORY: CyberFolder = { id: 'all', name: 'All', color: '#a1a1a1', parentId: null, order: -1 };

const configFixture = (over: Record<string, unknown> = {}): CyberTrayConfig => ({
  shortcutsList: [],
  categoriesList: [ROOT_CATEGORY],
  taskbarIds: [7],
  importSources: [],
  ...over,
} as unknown as CyberTrayConfig);

const planItem = (over: Record<string, unknown> = {}) => ({
  key: '["c:\\\\apps\\\\alpha.exe","",""]',
  sourceId: 'desktop',
  sourcePath: '',
  name: 'Alpha',
  path: 'C:\\Apps\\Alpha.exe',
  targetCategory: UNCATEGORIZED_ID,
  exists: false,
  action: 'create',
  selected: true,
  ...over,
});

const planFixture = (items: unknown[]): ImportPlan => ({ items, scannedSourceIds: ['desktop'] } as unknown as ImportPlan);

describe('normalizeImportSources', () => {
  it('rejects non-arrays and unknown kinds', () => {
    expect(normalizeImportSources(null)).toEqual([]);
    expect(normalizeImportSources('desktop')).toEqual([]);
    expect(normalizeImportSources([{ kind: 'registry' }])).toEqual([]);
  });

  it('requires an absolute path for folder sources', () => {
    expect(normalizeImportSources([{ kind: 'folder', path: 'relative' }])).toEqual([]);
    expect(normalizeImportSources([{ kind: 'folder' }])).toEqual([]);
    // Absolute on both platforms: CI runs on ubuntu, where 'C:\...' is relative.
    const absolute = path.join(path.sep, 'Tools');
    const [folder] = normalizeImportSources([{ kind: 'folder', path: absolute }]);
    expect(folder.path).toBe(path.normalize(absolute));
  });

  it('applies defaults and truncation limits', () => {
    const [source] = normalizeImportSources([{
      kind: 'desktop',
      id: 'x'.repeat(600),
      label: 'y'.repeat(300),
      targetCategory: 'z'.repeat(250),
    }]);
    expect(source.id).toHaveLength(500);
    expect(source.label).toHaveLength(240);
    expect(source.targetCategory).toHaveLength(200);
    expect(source.scope).toBe('user');
    expect(source.preserveFolders).toBe(true);
    expect(source.skipUninstallers).toBe(true);
    expect(source.includeFiles).toBe(false);
  });

  it('keeps at most 32 sources', () => {
    const many = Array.from({ length: 40 }, () => ({ kind: 'desktop' }));
    expect(normalizeImportSources(many)).toHaveLength(32);
  });
});

describe('validateImportPlan', () => {
  it('rejects missing, malformed or oversized plans', () => {
    expect(validateImportPlan(undefined)).toBeNull();
    expect(validateImportPlan({ items: 'nope' })).toBeNull();
    expect(validateImportPlan(planFixture(Array.from({ length: 30001 }, () => planItem())))).toBeNull();
  });

  it('passes a valid plan through', () => {
    const plan = planFixture([planItem()]);
    expect(validateImportPlan(plan)).toBe(plan);
  });
});

describe('buildImportBackupSnapshot', () => {
  it('fills the lists a fresh install lacks and keeps other keys', () => {
    const snapshot = JSON.parse(buildImportBackupSnapshot({ language: 'es', shortcutsList: undefined }));
    expect(snapshot.language).toBe('es');
    expect(snapshot.shortcutsList).toEqual([]);
    expect(snapshot.categoriesList).toEqual([]);
  });
});

describe('parseImportBackup', () => {
  it('treats missing lists as empty, not corruption', () => {
    const state = parseImportBackup('{}');
    expect(state.shortcutsList).toEqual([]);
    expect(state.categoriesList).toEqual([]);
    expect(state.taskbarIds).toEqual([]);
    expect(state.importSources).toEqual([]);
  });

  it('treats broken lists as empty', () => {
    const state = parseImportBackup('{"shortcutsList": {"0": "x"}, "taskbarIds": "7"}');
    expect(state.shortcutsList).toEqual([]);
    expect(state.taskbarIds).toEqual([]);
  });

  it('rejects impossible sizes', () => {
    const huge = JSON.stringify({ shortcutsList: new Array(100001).fill({}) });
    expect(() => parseImportBackup(huge)).toThrow('The import backup is invalid.');
  });

  it('normalizes the sources it restores', () => {
    const state = parseImportBackup('{"importSources": [{"kind": "desktop"}, {"kind": "nope"}]}');
    expect(state.importSources).toHaveLength(1);
    expect(state.importSources[0].kind).toBe('desktop');
  });
});

describe('createImportPipeline', () => {
  const backupFile = path.join(os.tmpdir(), `cybertray-import-pipeline-test-${process.pid}.json`);

  afterAll(() => {
    fs.rmSync(backupFile, { force: true });
  });

  it('commits a plan: writes the backup, saves the result, reports counts', () => {
    fs.rmSync(backupFile, { force: true });
    const saveConfig = vi.fn(() => true);
    const pipeline = createImportPipeline({
      getConfig: () => configFixture(),
      saveConfig,
      backupFile,
      resolveFileInfo: async (p: string) => ({ name: p, path: p, ext: '', exists: true, iconPath: '' }),
      prefetchIcons: async () => undefined,
    });

    const result = pipeline.commitImportPlan(planFixture([planItem()]), normalizeImportSources([{ kind: 'desktop' }]));
    expect(result).toMatchObject({ success: true, created: 1, updated: 0, removed: 0, missing: 0 });
    expect(pipeline.backupAvailable()).toBe(true);
    expect(saveConfig).toHaveBeenCalledTimes(1);
    const patch = saveConfig.mock.calls[0][0];
    expect(patch.shortcutsList).toHaveLength(1);
    expect(patch.importSources).toHaveLength(1);
  });

  it('restores the backup and deletes it', async () => {
    // A known backup: one shortcut, so the restore has something to return.
    fs.writeFileSync(
      backupFile,
      buildImportBackupSnapshot(configFixture({
        shortcutsList: [{ id: 1, name: 'Alpha', path: 'C:\\Apps\\Alpha.exe' }],
      })),
    );
    const saved: Array<Record<string, unknown>> = [];
    const saveConfig = vi.fn((patch: Record<string, unknown>) => {
      saved.push(patch);
      return true;
    });
    const pipeline = createImportPipeline({
      getConfig: () => configFixture(),
      saveConfig,
      backupFile,
      resolveFileInfo: async (p: string) => ({ name: p, path: p, ext: '', exists: true, iconPath: '' }),
      prefetchIcons: async () => undefined,
    });

    const restore = await pipeline.restoreBackup();
    expect(restore).toEqual({ success: true, shortcuts: 1 });
    expect(pipeline.backupAvailable()).toBe(false);
    expect(saved[0].shortcutsList).toHaveLength(1);
  });

  it('reports a missing backup without touching the config', async () => {
    fs.rmSync(backupFile, { force: true });
    const saveConfig = vi.fn(() => true);
    const pipeline = createImportPipeline({
      getConfig: () => configFixture(),
      saveConfig,
      backupFile,
      resolveFileInfo: async (p: string) => ({ name: p, path: p, ext: '', exists: true, iconPath: '' }),
      prefetchIcons: async () => undefined,
    });
    expect(await pipeline.restoreBackup()).toEqual({ success: false, error: 'No import backup is available.' });
    expect(saveConfig).not.toHaveBeenCalled();
  });

  it('fails the commit when the config save fails', () => {
    fs.rmSync(backupFile, { force: true });
    const pipeline = createImportPipeline({
      getConfig: () => configFixture(),
      saveConfig: () => false,
      backupFile,
      resolveFileInfo: async (p: string) => ({ name: p, path: p, ext: '', exists: true, iconPath: '' }),
      prefetchIcons: async () => undefined,
    });
    expect(() => pipeline.commitImportPlan(planFixture([planItem()]), [])).toThrow('Could not save the imported shortcuts.');
  });
});