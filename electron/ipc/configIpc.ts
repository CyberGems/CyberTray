/**
 * Configuration channels: the factory reset (always backed up first), the
 * export/import dialogs, the dynamic save/load pair and the data folder.
 * The config state itself lives in main.ts behind the context accessors.
 */
import { dialog } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { createDefaultConfig, type CyberTrayConfig } from '../../src/lib/configDefaults';
import { resolveLanguage } from '../../src/shared/languages';
import { translateIn } from '../../src/locales';
import type { IpcContext } from './context';
import { createIpcRegistrar } from './senderGuard';

export function registerConfigIpc(ctx: IpcContext) {
  const { handleIpc } = createIpcRegistrar(ctx);
  // Restablecer a fábrica: nunca es irreversible. Se guarda una copia del
  // estado actual en la carpeta de respaldos antes de escribir los valores
  // por defecto, y se conserva el idioma del usuario: un reinicio de ajustes
  // no debe traducir la interfaz.
  handleIpc('config:reset', async () => {
    try {
      const backup = ctx.backupService.run('manual');
      const defaults: CyberTrayConfig = {
        ...createDefaultConfig(),
        language: resolveLanguage(ctx.getConfig().language),
        shortcutsList: [],
        categoriesList: [],
        taskbarIds: [],
        importSources: [],
        monitorBounds: undefined,
        onboardingDone: false,
      };
      if (!ctx.saveConfig(defaults)) throw new Error('Could not write the default configuration.');
      ctx.applyRestoredConfig();
      return {
        success: true,
        backup: backup.ok && backup.file && backup.folder ? path.join(backup.folder, backup.file) : null,
      };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : String(error) };
    }
  });

  handleIpc('export-config', async (_, jsonData) => {
    ctx.setIsDialogOpen(true);
    const res = await dialog.showSaveDialog(ctx.getShelfWindow()!, {
      title: translateIn(ctx.getConfig().language, 'dialog_export_title'),
      defaultPath: 'cyber-tray-backup.json',
      filters: [{ name: 'JSON', extensions: ['json'] }]
    });
    ctx.setIsDialogOpen(false);
    ctx.showShelf();
    if (!res.canceled && res.filePath) {
      fs.writeFileSync(res.filePath, ctx.embedIconsInBackupPayload(jsonData), 'utf-8');
      return res.filePath;
    }
    return null;
  });

  handleIpc('import-config', async () => {
    ctx.setIsDialogOpen(true);
    const res = await dialog.showOpenDialog(ctx.getShelfWindow()!, {
      title: translateIn(ctx.getConfig().language, 'dialog_import_title'),
      filters: [{ name: 'JSON', extensions: ['json'] }],
      properties: ['openFile']
    });
    ctx.setIsDialogOpen(false);
    ctx.showShelf();
    if (!res.canceled && res.filePaths.length > 0) {
      return fs.readFileSync(res.filePaths[0], 'utf-8');
    }
    return null;
  });

  // --- Almacenamiento Dinámico Independiente ---
  handleIpc('saveConfig', async (_, newConfig, options?: { broadcastReload?: boolean }) => {
    const success = ctx.saveConfig(newConfig, options);
    if (success && options?.broadcastReload !== false) {
      ctx.alignWindows();
    }
    return { success, revision: ctx.getConfigRevision() };
  });

  handleIpc('loadConfig', async () => {
    ctx.loadConfig();
    return ctx.getConfig();
  });

  handleIpc('get-config-path', async () => {
    return ctx.getConfigFilePath();
  });
}