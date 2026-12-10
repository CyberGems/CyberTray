/**
 * Window, display and system-setting channels: monitor pinning, the global
 * hotkey registration, the shelf visibility/hold/drag state and the config
 * switches that touch the main process (auto-launch, blur, taskbar, top).
 */
import { ipcMain, screen, app, shell } from 'electron';
import { MONITOR_FOLLOW_CURSOR } from '../windowPlacement';
import type { IpcContext } from './context';

export function registerWindowIpc(ctx: IpcContext) {
  ipcMain.handle('get-monitors', async () => {
    const displays = screen.getAllDisplays();
    const primaryId = screen.getPrimaryDisplay().id.toString();
    return displays.map(d => ({
      id: d.id.toString(),
      label: `${d.label || 'Display'} [${d.bounds.width}x${d.bounds.height}]`,
      isPrimary: d.id.toString() === primaryId,
      bounds: d.bounds,
      size: d.size
    }));
  });

  ipcMain.handle('set-monitor', async (_, monitorId) => {
    if (monitorId === MONITOR_FOLLOW_CURSOR) {
      ctx.saveConfig({ monitorId: MONITOR_FOLLOW_CURSOR, monitorBounds: undefined });
      ctx.alignWindows();
      return;
    }
    const displays = screen.getAllDisplays();
    const target = displays.find(d => d.id.toString() === monitorId);
    const monitorBounds = target ? { x: target.bounds.x, y: target.bounds.y, width: target.bounds.width, height: target.bounds.height } : undefined;
    ctx.saveConfig({ monitorId, monitorBounds });
    ctx.alignWindows();
  });

  ipcMain.handle('register-shortcut', async (_, shortcut) => {
    const registered = ctx.registerGlobalShortcutKey(shortcut);
    if (registered) {
      ctx.saveConfig({ shortcut });
      return { success: true, shortcut };
    }
    // El atajo anterior sigue activo: no se guarda un valor que no funciona.
    return { success: false, shortcut, error: 'shortcut_conflict' };
  });

  ipcMain.handle('window-hide-to-tray', async () => {
    ctx.hideShelf();
  });

  ipcMain.handle('get-bundled-asset-url', async (_event, relativePath: string) => {
    return ctx.getBundledAssetUrl(relativePath);
  });

  ipcMain.handle('set-auto-launch', async (_, enabled) => {
    ctx.saveConfig({ autoLaunch: enabled });
    ctx.applyAutoLaunchSettings(enabled);
    return { success: true, enabled };
  });

  ipcMain.handle('set-hide-on-blur', async (_, enabled) => {
    ctx.saveConfig({ hideOnBlur: enabled });
    return { success: true, enabled };
  });

  ipcMain.handle('set-show-taskbar-icon', async (_, enabled) => {
    ctx.saveConfig({ showTaskbarIcon: enabled });
    ctx.alignWindows();
    return { success: true, enabled };
  });

  ipcMain.handle('set-always-on-top', async (_, enabled) => {
    ctx.saveConfig({ alwaysOnTop: enabled });
    ctx.alignWindows();
    return { success: true, enabled };
  });

  // Retención del panel: mientras haya un motivo activo el panel no se oculta
  // al perder el foco. Lo usa la UI para las vistas con estado en memoria que
  // se perdería al desmontarse (el escaneo de importación, por ejemplo). No
  // bloquea el cierre manual: botón, atajo global, bandeja y UAC siguen
  // ocultando el panel con normalidad.
  ipcMain.handle('set-shelf-hold', async (_, reason, active) => {
    const key = String(reason || 'default');
    const reasons = ctx.getShelfHoldReasons();
    if (active) {
      reasons.add(key);
    } else {
      reasons.delete(key);
    }
    const win = ctx.getShelfWindow();
    if (!ctx.isShelfHeld() && win && !win.isDestroyed() && win.isVisible() && !win.isFocused() && ctx.getConfig().hideOnBlur) {
      setTimeout(() => {
        if (ctx.isShelfHeld() || ctx.getIsDragActive() || ctx.getIsDialogOpen()) return;
        const delayed = ctx.getShelfWindow();
        if (delayed && !delayed.isDestroyed() && !delayed.isFocused()) {
          ctx.hideShelf();
        }
      }, 200);
    }
    return { success: true, held: ctx.isShelfHeld() };
  });

  // --- Canales de CyberTray ---
  ipcMain.handle('set-drag-active', async (_, active) => {
    ctx.setIsDragActive(active);
    const win = ctx.getShelfWindow();
    if (!active && win && !win.isDestroyed() && !win.isFocused() && ctx.getConfig().hideOnBlur) {
      setTimeout(() => {
        const delayed = ctx.getShelfWindow();
        if (!ctx.getIsDragActive() && delayed && !delayed.isDestroyed() && !delayed.isFocused()) {
          ctx.hideShelf();
        }
      }, 200);
    }
  });

  ipcMain.handle('open-dev-tools', async () => {
    ctx.getShelfWindow()?.webContents.openDevTools({ mode: 'detach' });
    return { success: true };
  });

  ipcMain.handle('open-data-folder', async () => {
    shell.openPath(app.getPath('userData'));
  });
}