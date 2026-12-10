/**
 * Automatic-configuration-backup channels. The service lives in backups.ts;
 * this file routes the status/run/list/delete/restore channels and the two
 * folder pickers, sharing the dialog-open flag with the other domains.
 */
import { ipcMain, dialog, shell } from 'electron';
import fs from 'node:fs';
import { translateIn } from '../../src/locales';
import type { IpcContext } from './context';

export function registerBackupIpc(ctx: IpcContext) {
  // --- Respaldo automático de la configuración ---
  ipcMain.handle('backup:status', () => ctx.backupService.status());
  ipcMain.handle('backup:now', () => ctx.backupService.run('manual'));
  ipcMain.handle('backup:list', () => ctx.backupService.list());
  ipcMain.handle('backup:delete', (_event, fileName) => ctx.backupService.remove(String(fileName || '')));
  ipcMain.handle('backup:restore', (_event, fileName) => ctx.backupService.restore(String(fileName || '')));

  ipcMain.handle('backup:open-folder', async () => {
    try {
      const { folder } = ctx.backupService.status();
      fs.mkdirSync(folder, { recursive: true });
      const failure = await shell.openPath(folder);
      return failure ? { success: false, error: failure } : { success: true, folder };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : String(error) };
    }
  });

  ipcMain.handle('backup:select-folder', async () => {
    ctx.setIsDialogOpen(true); // Bypasa el autohide (hideOnBlur) mientras el diálogo tiene el foco
    const res = await dialog.showOpenDialog(ctx.getShelfWindow()!, {
      title: translateIn(ctx.getConfig().language, 'dialog_backup_folder'),
      defaultPath: ctx.backupService.status().folder,
      properties: ['openDirectory', 'createDirectory'],
    });
    ctx.setIsDialogOpen(false);
    ctx.showShelf();
    if (!res.canceled && res.filePaths.length > 0) return res.filePaths[0];
    return null;
  });
}