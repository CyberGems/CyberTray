/**
 * Desktop/Start-menu watcher prompt and the tray pin tip channels. The scan
 * logic lives in desktop-watcher and the prompt/pin-tip geometry in
 * watcherPrompt/trayPinTip; this file routes the channels and owns the
 * prompt timer through the context (main.ts clears it on hide).
 */
import { app, shell } from 'electron';
import { resetDesktopWatcherBaseline, markWatcherItemsHandled } from '../desktop-watcher';
import { readWatcherSettings } from '../../src/lib/desktopWatcher';
import { resolvePinTipHeight, shouldRememberDismissal } from '../trayPinTip';
import { openTaskbarIconSettings } from '../taskbar-settings';
import { deleteNotificationItems, markNotificationsRead } from '../notification-store';
import { UNCATEGORIZED_ID } from '../../src/lib/appUtils';
import type { IpcContext } from './context';
import { createIpcRegistrar } from './senderGuard';

export function registerWatcherIpc(ctx: IpcContext) {
  const { handleIpc } = createIpcRegistrar(ctx);
  // --- Vigilante de escritorio y menú Inicio ---
  handleIpc('watcher:add', (_event, payload: { keys?: unknown; categoryId?: unknown }) => {
    const keys = Array.isArray(payload?.keys) ? payload!.keys.filter((key): key is string => typeof key === 'string') : [];
    const categoryId = typeof payload?.categoryId === 'string' ? payload.categoryId : UNCATEGORIZED_ID;
    const chosen = ctx.getWatcherPromptItems().filter(item => keys.includes(item.key));
    const result = ctx.addShortcutsToLibrary(chosen, categoryId);
    deleteNotificationItems(result.keys);
    ctx.hideWatcherPrompt();
    return { success: result.added > 0, added: result.added, folderId: result.folderId };
  });

  handleIpc('watcher:dismiss', () => {
    // "Ahora no" sí es haberlo visto: se queda en el centro, pero sin marcar
    // como pendiente, porque ya se decidió dejarlo para después.
    const entryId = ctx.getWatcherPromptEntryId();
    if (entryId) markNotificationsRead([entryId]);
    markWatcherItemsHandled(ctx.getWatcherPromptItems().map(item => item.key));
    ctx.hideWatcherPrompt();
    return { success: true };
  });

  /** Fuerza un ciclo del vigilante; usado por el botón "Comprobar ahora". */
  handleIpc('watcher:check-now', () => {
    resetDesktopWatcherBaseline();
    return { success: true };
  });

  handleIpc('watcher:status', () => {
    const settings = readWatcherSettings(ctx.getConfig());
    const win = ctx.getWatcherPromptWin();
    return {
      ...settings,
      promptVisible: Boolean(win && !win.isDestroyed() && win.isVisible()),
    };
  });

  /**
   * Crece o encoge el aviso manteniendo su borde inferior: el desplegable de
   * carpeta necesita sitio hacia arriba y no cabe en el alto original.
   */
  handleIpc('watcher:resize', (_event, delta: unknown) => {
    const win = ctx.getWatcherPromptWin();
    if (!win || win.isDestroyed()) return false;
    const amount = Math.max(-400, Math.min(400, Math.round(Number(delta) || 0)));
    if (!amount) return true;
    const bounds = win.getBounds();
    const height = Math.max(120, bounds.height + amount);
    win.setBounds({ x: bounds.x, y: bounds.y - (height - bounds.height), width: bounds.width, height });
    return true;
  });

  /** Pausa la cuenta regresiva mientras el puntero está sobre el aviso. */
  handleIpc('watcher:hold', (_event, hold: unknown) => {
    const timer = ctx.getWatcherPromptTimer();
    if (timer) { clearTimeout(timer); ctx.setWatcherPromptTimer(null); }
    if (hold === true || ctx.getWatcherPromptItems().length === 0) return true;
    const seconds = readWatcherSettings(ctx.getConfig()).promptSeconds;
    ctx.setWatcherPromptTimer(setTimeout(() => {
      ctx.setWatcherPromptTimer(null);
      ctx.hideWatcherPrompt();
    }, seconds * 1000));
    return true;
  });

  handleIpc('tray-pin-tip:dismiss', (_event, dontShow: unknown) => {
    if (shouldRememberDismissal(ctx.isTrayPinTipAutomatic(), dontShow, ctx.getConfig().hasSeenTrayPinTip)) {
      ctx.saveConfig({ hasSeenTrayPinTip: true });
    }
    ctx.hideTrayPinTip();
    return { success: true };
  });

  handleIpc('tray-pin-tip:open-settings', (_event, dontShow: unknown) => {
    if (shouldRememberDismissal(ctx.isTrayPinTipAutomatic(), dontShow, ctx.getConfig().hasSeenTrayPinTip)) {
      ctx.saveConfig({ hasSeenTrayPinTip: true });
    }
    ctx.hideTrayPinTip();
    void openTaskbarIconSettings({
      packaged: app.isPackaged,
      resourcesPath: process.resourcesPath || '',
      appPath: app.getAppPath(),
      mainDirectory: ctx.mainDirectory,
      openExternal: (uri) => shell.openExternal(uri).catch(console.error),
    });
    return { success: true };
  });

  handleIpc('tray-pin-tip:resize', (_event, height: unknown) => {
    const win = ctx.getTrayPinTipWin();
    if (!win || win.isDestroyed()) return false;
    const targetH = resolvePinTipHeight(height);
    win.setBounds(ctx.trayPinTipBounds(targetH));
    return true;
  });
}