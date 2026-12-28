/**
 * Automatic-configuration-backup channels. The service lives in backups.ts;
 * this file routes the status/run/list/delete/restore channels and the two
 * folder pickers, sharing the dialog-open flag with the other domains.
 */
import { dialog, shell } from 'electron';
import fs from 'node:fs';
import { translateIn } from '../../src/locales';
import type { IpcContext } from './context';
import { createIpcRegistrar } from './senderGuard';
import { withDialogOpen } from './dialogFlag';

export function registerBackupIpc(ctx: IpcContext) {
  const { handleIpc } = createIpcRegistrar(ctx);
  // --- Respaldo automático de la configuración ---
  handleIpc('backup:status', () => ctx.backupService.status());
  handleIpc('backup:now', () => ctx.backupService.run('manual'));
  handleIpc('backup:list', () => ctx.backupService.list());
  handleIpc('backup:delete', (_event, fileName) => ctx.backupService.remove(String(fileName || '')));
  handleIpc('backup:restore', (_event, fileName) => ctx.backupService.restore(String(fileName || '')));

  handleIpc('backup:open-folder', async () => {
    try {
      const { folder } = ctx.backupService.status();
      fs.mkdirSync(folder, { recursive: true });
      const failure = await shell.openPath(folder);
      return failure ? { success: false, error: failure } : { success: true, folder };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : String(error) };
    }
  });

  handleIpc('backup:select-folder', async () => {
    const res = await withDialogOpen(ctx, () => dialog.showOpenDialog(ctx.getShelfWindow()!, {
      title: translateIn(ctx.getConfig().language, 'dialog_backup_folder'),
      defaultPath: ctx.backupService.status().folder,
      properties: ['openDirectory', 'createDirectory'],
    }));
    if (!res.canceled && res.filePaths.length > 0) return res.filePaths[0];
    return null;
  });
}