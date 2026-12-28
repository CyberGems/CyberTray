/**
 * Sender authorization for renderer -> main IPC channels.
 *
 * All four windows share the same preload bridge, so knowing the channel is
 * not enough: a compromised tray menu, pin tip or watcher prompt must not be
 * able to save config, kill processes, restore backups or open terminals.
 * Channels default to the shelf window; the few secondary-window channels are
 * listed explicitly here.
 */
import { ipcMain, type BrowserWindow, type IpcMainEvent, type IpcMainInvokeEvent, type WebContents } from 'electron';
import type { IpcContext } from './context';

export type IpcWindowKind = 'shelf' | 'trayMenu' | 'trayPinTip' | 'watcherPrompt';

/**
 * Channels a secondary window may call. Any channel not listed here is
 * shelf-only. `tray-menu-action` also accepts the shelf because its quit and
 * pin-tip shortcuts travel over that channel from the main UI.
 */
export const IPC_SENDER_POLICY: Record<string, IpcWindowKind[]> = {
  'tray-menu-action': ['shelf', 'trayMenu'],
  'tray-menu-hide': ['trayMenu'],
  'tray-menu-ready': ['trayMenu'],
  'tray-pin-tip:dismiss': ['trayPinTip'],
  'tray-pin-tip:open-settings': ['trayPinTip'],
  'tray-pin-tip:resize': ['trayPinTip'],
  'watcher:add': ['watcherPrompt'],
  'watcher:dismiss': ['watcherPrompt'],
  'watcher:resize': ['watcherPrompt'],
  'watcher:hold': ['watcherPrompt'],
  'notifications:open-center': ['shelf', 'watcherPrompt'],
};

function windowForKind(ctx: IpcContext, kind: IpcWindowKind): BrowserWindow | null {
  switch (kind) {
    case 'shelf': return ctx.getShelfWindow();
    case 'trayMenu': return ctx.getTrayMenuWin();
    case 'trayPinTip': return ctx.getTrayPinTipWin();
    case 'watcherPrompt': return ctx.getWatcherPromptWin();
  }
}

export function isAllowedIpcSender(ctx: IpcContext, channel: string, sender: WebContents | null): boolean {
  if (!sender) return false;
  const kinds = IPC_SENDER_POLICY[channel] ?? ['shelf'];
  return kinds.some((kind) => {
    const win = windowForKind(ctx, kind);
    return Boolean(win && !win.isDestroyed() && win.webContents === sender);
  });
}

type InvokeHandler = (event: IpcMainInvokeEvent, ...args: any[]) => unknown;
type EventListener = (event: IpcMainEvent, ...args: any[]) => void;

/**
 * Guards every `handleIpc`/`onIpc` registration against the sender policy.
 * Unauthorized invocations throw (the renderer gets a rejected promise) and
 * unauthorized fire-and-forget messages are dropped with a warning.
 */
export function createIpcRegistrar(ctx: IpcContext) {
  const handleIpc = (channel: string, handler: InvokeHandler): void => {
    ipcMain.handle(channel, (event, ...args) => {
      if (!isAllowedIpcSender(ctx, channel, event.sender)) {
        console.warn(`[IPC] Rejected "${channel}" from an unauthorized window.`);
        throw new Error(`IPC channel "${channel}" rejected: sender is not an authorized window.`);
      }
      return handler(event, ...args);
    });
  };

  const onIpc = (channel: string, listener: EventListener): void => {
    ipcMain.on(channel, (event, ...args) => {
      if (!isAllowedIpcSender(ctx, channel, event.sender)) {
        console.warn(`[IPC] Rejected "${channel}" from an unauthorized window.`);
        return;
      }
      listener(event, ...args);
    });
  };

  return { handleIpc, onIpc };
}
