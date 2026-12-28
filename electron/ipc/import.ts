/**
 * Windows import and sync channels plus the per-file resolution helpers.
 * The scan planning lives in importPipeline; this file owns the per-sender
 * abort controllers and routes the channels.
 */
import { normalizeImportSources, validateImportPlan } from '../importPipeline';
import type { IpcContext } from './context';
import { createIpcRegistrar } from './senderGuard';

export function registerImportIpc(ctx: IpcContext) {
  const { handleIpc } = createIpcRegistrar(ctx);
  handleIpc('resolve-file-path', async (_, filePath) => {
    return await ctx.resolveFullFileInfo(filePath);
  });

  handleIpc('shortcut:refresh-icon', async (_, targetPath, shortcutName) => {
    return await ctx.refreshShortcutIcon(targetPath, shortcutName);
  });

  const importScans = new Map<number, AbortController>();
  handleIpc('import:scan', async (event, input) => {
    const sources = normalizeImportSources(input);
    if (!sources.length) return { plan: { items: [], scannedSourceIds: [] }, errors: [] };
    importScans.get(event.sender.id)?.abort();
    const controller = new AbortController();
    importScans.set(event.sender.id, controller);
    try {
      return await ctx.importPipeline.scanAndPlanImport(sources, {
        signal: controller.signal,
        onProgress: progress => {
          if (!event.sender.isDestroyed()) event.sender.send('import:progress', progress);
        },
      });
    } finally {
      if (importScans.get(event.sender.id) === controller) importScans.delete(event.sender.id);
    }
  });
  handleIpc('import:cancel', async (event) => {
    importScans.get(event.sender.id)?.abort();
    return { success: true };
  });

  handleIpc('import:apply', async (_, input) => {
    const sources = normalizeImportSources(input?.sources);
    const plan = validateImportPlan(input?.plan);
    if (!plan) {
      return { success: false, error: 'Invalid import plan.' };
    }
    try {
      return ctx.importPipeline.commitImportPlan(plan, sources);
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : String(error) };
    }
  });
  handleIpc('import:backup-status', async () => ({ available: ctx.importPipeline.backupAvailable() }));
  handleIpc('import:undo', async () => ctx.importPipeline.restoreBackup());
}