/**
 * Window, display and system-setting channels: monitor pinning, the global
 * hotkey registration, the shelf visibility/hold/drag state and the config
 * switches that touch the main process (auto-launch, blur, taskbar, top).
 */
import { screen, app, shell } from 'electron';
import { MONITOR_FOLLOW_CURSOR } from '../windowPlacement';
import type { IpcContext } from './context';
import { createIpcRegistrar } from './senderGuard';

export function registerWindowIpc(ctx: IpcContext) {
  const { handleIpc } = createIpcRegistrar(ctx);
  handleIpc('get-monitors', async () => {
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

  handleIpc('set-monitor', async (_, monitorId) => {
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

  handleIpc('register-shortcut', async (_, shortcut) => {
    const registered = ctx.registerGlobalShortcutKey(shortcut);
    if (registered) {
      ctx.saveConfig({ shortcut });
      return { success: true, shortcut };
    }
    // El atajo anterior sigue activo: no se guarda un valor que no funciona.
    return { success: false, shortcut, error: 'shortcut_conflict' };
  });

  handleIpc('window-hide-to-tray', async () => {
    ctx.hideShelf();
  });

  handleIpc('get-bundled-asset-url', async (_event, relativePath: string) => {
    return ctx.getBundledAssetUrl(relativePath);
  });

  handleIpc('set-auto-launch', async (_, enabled) => {
    if (!ctx.saveConfig({ autoLaunch: enabled })) {
      return { success: false, enabled: ctx.getConfig().autoLaunch, error: 'Could not save the configuration.' };
    }
    ctx.applyAutoLaunchSettings(enabled);
    return { success: true, enabled };
  });

  handleIpc('set-hide-on-blur', async (_, enabled) => {
    if (!ctx.saveConfig({ hideOnBlur: enabled })) {
      return { success: false, enabled: ctx.getConfig().hideOnBlur, error: 'Could not save the configuration.' };
    }
    return { success: true, enabled };
  });

  handleIpc('set-show-taskbar-icon', async (_, enabled) => {
    if (!ctx.saveConfig({ showTaskbarIcon: enabled })) {
      return { success: false, enabled: ctx.getConfig().showTaskbarIcon, error: 'Could not save the configuration.' };
    }
    ctx.alignWindows();
    return { success: true, enabled };
  });

  handleIpc('set-always-on-top', async (_, enabled) => {
    if (!ctx.saveConfig({ alwaysOnTop: enabled })) {
      return { success: false, enabled: ctx.getConfig().alwaysOnTop, error: 'Could not save the configuration.' };
    }
    ctx.alignWindows();
    return { success: true, enabled };
  });

  // Retención del panel: mientras haya un motivo activo el panel no se oculta
  // al perder el foco. Lo usa la UI para las vistas con estado en memoria que
  // se perdería al desmontarse (el escaneo de importación, por ejemplo). No
  // bloquea el cierre manual: botón, atajo global, bandeja y UAC siguen
  // ocultando el panel con normalidad.
  handleIpc('set-shelf-hold', async (_, reason, active) => {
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
  handleIpc('set-drag-active', async (_, active) => {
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

  handleIpc('open-dev-tools', async () => {
    ctx.getShelfWindow()?.webContents.openDevTools({ mode: 'detach' });
    return { success: true };
  });

  handleIpc('open-data-folder', async () => {
    shell.openPath(app.getPath('userData'));
  });
}