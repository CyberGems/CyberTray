/**
 * Import pipeline: source normalization, plan validation, backup snapshot and
 * restore validation, plus the scan/commit orchestration that main.ts wires to
 * the IPC handlers.
 *
 * The guards are pure (no Electron, no global config) and unit-tested in
 * tests/import-pipeline.test.ts. The orchestration takes a small context so
 * the same tests can drive commit/restore against a temporary backup file.
 */
import fs from 'node:fs';
import path from 'node:path';
import { scanImportSources } from './importScanner';
import {
  applyImportPlan,
  reconcileImport,
  type ImportPlan,
  type ImportSourceConfig,
  type ShortcutRecord,
} from '../src/lib/shortcutImport';
import { UNCATEGORIZED_ID, type CyberFolder } from '../src/lib/appUtils';
import type { CyberTrayConfig } from '../src/lib/configDefaults';

/** Renderer input is untrusted: keep the list small and the kinds known. */
const MAX_SOURCES = 32;
const MAX_ID_LENGTH = 500;
const MAX_LABEL_LENGTH = 240;
const MAX_TARGET_CATEGORY_LENGTH = 200;
const MAX_PLAN_ITEMS = 30000;
const MAX_BACKUP_SHORTCUTS = 100000;
const MAX_BACKUP_CATEGORIES = 20000;

const SOURCE_KINDS = ['desktop', 'start-menu', 'folder', 'store'];

export function normalizeImportSources(input: unknown): ImportSourceConfig[] {
  if (!Array.isArray(input)) return [];
  return input.slice(0, MAX_SOURCES).flatMap((raw) => {
    if (!raw || typeof raw !== 'object') return [];
    const source = raw as Partial<ImportSourceConfig>;
    if (!SOURCE_KINDS.includes(String(source.kind))) return [];
    const kind = source.kind as ImportSourceConfig['kind'];
    const sourcePath = typeof source.path === 'string' ? source.path.trim() : '';
    if (kind === 'folder' && (!sourcePath || !path.isAbsolute(sourcePath))) return [];
    return [{
      id: String(source.id || `${kind}:${sourcePath || source.scope || 'user'}`).slice(0, MAX_ID_LENGTH),
      kind,
      ...(sourcePath ? { path: path.normalize(sourcePath) } : {}),
      scope: source.scope === 'common' ? 'common' as const : 'user' as const,
      ...(source.label ? { label: String(source.label).slice(0, MAX_LABEL_LENGTH) } : {}),
      targetCategory: String(source.targetCategory || UNCATEGORIZED_ID).slice(0, MAX_TARGET_CATEGORY_LENGTH),
      preserveFolders: source.preserveFolders !== false,
      skipUninstallers: source.skipUninstallers !== false,
      includeFiles: source.includeFiles === true,
    }];
  });
}

/** The plan arrives from the renderer: shape and size are checked here. */
export function validateImportPlan(input: unknown): ImportPlan | null {
  const plan = input as ImportPlan | undefined;
  if (!plan || !Array.isArray(plan.items) || plan.items.length > MAX_PLAN_ITEMS) return null;
  return plan;
}

/**
 * Fidelity copy of the state before an import. A plain `copyFileSync` of the
 * config file is not enough: a fresh install may not have `shortcutsList` in
 * the JSON yet, and the restore would demand it. Normalizing on write covers
 * that.
 */
export function buildImportBackupSnapshot<T extends object>(config: T): string {
  const record = config as Record<string, unknown>;
  return JSON.stringify({
    ...record,
    shortcutsList: record.shortcutsList || [],
    categoriesList: record.categoriesList || [],
  }, null, 2);
}

export interface ImportBackupState {
  shortcutsList: ShortcutRecord[];
  categoriesList: CyberFolder[];
  taskbarIds: number[];
  importSources: ImportSourceConfig[];
}

export function parseImportBackup(raw: string): ImportBackupState {
  const backup = JSON.parse(raw) as Record<string, unknown>;
  // A fresh install saves the JSON without `shortcutsList`: absence is not
  // corruption, it means "there were no shortcuts". A broken array (not an
  // array, or an impossible size) is rejected.
  const shortcutsList = Array.isArray(backup.shortcutsList) ? backup.shortcutsList as ShortcutRecord[] : [];
  const categoriesList = Array.isArray(backup.categoriesList) ? backup.categoriesList as CyberFolder[] : [];
  if (shortcutsList.length > MAX_BACKUP_SHORTCUTS || categoriesList.length > MAX_BACKUP_CATEGORIES) {
    throw new Error('The import backup is invalid.');
  }
  return {
    shortcutsList,
    categoriesList,
    taskbarIds: Array.isArray(backup.taskbarIds) ? backup.taskbarIds as number[] : [],
    importSources: normalizeImportSources(backup.importSources),
  };
}

function currentImportCategories<T extends object>(config: T): CyberFolder[] {
  const list = (config as Record<string, unknown>).categoriesList;
  if (Array.isArray(list) && list.length) return list as CyberFolder[];
  // Without saved folders only the root view exists: imported shortcuts land
  // in the uncategorized tray, which is not a folder.
  return [{ id: 'all', name: 'All', color: '#a1a1a1', parentId: null, order: -1 }];
}

export interface ImportPipelineContext {
  getConfig: () => CyberTrayConfig;
  saveConfig: (patch: Record<string, unknown>) => boolean;
  backupFile: string;
  resolveFileInfo: (targetPath: string) => Promise<any>;
  prefetchIcons: (filePaths: string[]) => Promise<void>;
}

export function createImportPipeline(ctx: ImportPipelineContext) {
  async function scanAndPlanImport(
    sources: ImportSourceConfig[],
    options: { signal?: AbortSignal; onProgress?: (progress: { completed: number; total: number; sourceId: string }) => void } = {},
  ) {
    const scan = await scanImportSources(sources, ctx.resolveFileInfo, {
      ...options,
      prefetch: ctx.prefetchIcons,
    });
    const config = ctx.getConfig();
    const plan = reconcileImport(
      (config.shortcutsList || []) as ShortcutRecord[],
      currentImportCategories(config),
      scan.items,
      scan.scannedSourceIds,
    );
    return { plan, errors: scan.errors };
  }

  function commitImportPlan(plan: ImportPlan, sources: ImportSourceConfig[]) {
    const config = ctx.getConfig();
    const result = applyImportPlan(
      (config.shortcutsList || []) as ShortcutRecord[],
      currentImportCategories(config),
      plan,
    );
    const removedIds = new Set(plan.items.filter(item => item.action === 'missing' && item.selected).map(item => item.existingId));
    const taskbarIds = (config.taskbarIds || []).filter(id => !removedIds.has(id) && result.shortcuts.some(item => item.id === id));
    fs.writeFileSync(ctx.backupFile, buildImportBackupSnapshot(config), 'utf-8');
    const success = ctx.saveConfig({
      shortcutsList: result.shortcuts,
      categoriesList: result.categories,
      taskbarIds,
      importSources: sources,
    });
    if (!success) throw new Error('Could not save the imported shortcuts.');
    return { success: true, created: result.created, updated: result.updated, removed: result.removed, missing: result.missing };
  }

  function backupAvailable(): boolean {
    return fs.existsSync(ctx.backupFile);
  }

  async function restoreBackup(): Promise<{ success: boolean; shortcuts?: number; error?: string }> {
    try {
      if (!backupAvailable()) return { success: false, error: 'No import backup is available.' };
      const state = parseImportBackup(await fs.promises.readFile(ctx.backupFile, 'utf-8'));
      const success = ctx.saveConfig({
        shortcutsList: state.shortcutsList,
        categoriesList: state.categoriesList,
        taskbarIds: state.taskbarIds,
        importSources: state.importSources,
      });
      if (!success) throw new Error('Could not restore the import backup.');
      await fs.promises.unlink(ctx.backupFile).catch(() => undefined);
      return { success: true, shortcuts: state.shortcutsList.length };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  return { scanAndPlanImport, commitImportPlan, backupAvailable, restoreBackup };
}