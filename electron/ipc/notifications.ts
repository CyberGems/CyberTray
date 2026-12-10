/**
 * Notification-center channels. The store lives in notification-store; this
 * file routes the list/mutation channels and the "add to library" flow that
 * shares addShortcutsToLibrary with the watcher prompt.
 */
import { ipcMain } from 'electron';
import {
  clearNotificationState,
  deleteNotificationItems,
  deleteNotifications,
  findNotificationItems,
  getNotificationState,
  markNotificationsRead,
} from '../notification-store';
import { UNCATEGORIZED_ID } from '../../src/lib/appUtils';
import type { IpcContext } from './context';

export function registerNotificationsIpc(ctx: IpcContext) {
  // --- Centro de notificaciones ---
  ipcMain.handle('notifications:list', () => getNotificationState());

  ipcMain.handle('notifications:mark-seen', (_event, ids: unknown) => {
    const list = Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
    return markNotificationsRead(list);
  });

  ipcMain.handle('notifications:remove', (_event, ids: unknown) => {
    const list = Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
    return deleteNotifications(list);
  });

  ipcMain.handle('notifications:clear', () => clearNotificationState());

  ipcMain.handle('notifications:add-items', (_event, payload: { keys?: unknown; categoryId?: unknown }) => {
    const keys = Array.isArray(payload?.keys) ? payload!.keys.filter((key): key is string => typeof key === 'string') : [];
    const categoryId = typeof payload?.categoryId === 'string' ? payload.categoryId : UNCATEGORIZED_ID;
    const result = ctx.addShortcutsToLibrary(findNotificationItems(keys), categoryId);
    deleteNotificationItems(result.keys);
    return { success: result.added > 0, added: result.added, folderId: result.folderId };
  });

  ipcMain.handle('notifications:open-center', () => {
    // Cerrar el aviso aquí no marca nada como leído: el lote sigue pendiente
    // hasta que se vea en el centro.
    ctx.hideWatcherPrompt();
    ctx.showShelf();
    setTimeout(() => {
      const win = ctx.getShelfWindow();
      if (win && !win.isDestroyed()) {
        win.webContents.send('open-notification-center');
      }
    }, 300);
    return { success: true };
  });
}