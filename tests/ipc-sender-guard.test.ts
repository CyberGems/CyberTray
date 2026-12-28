import { describe, expect, it } from 'vitest';
import { IPC_SENDER_POLICY, isAllowedIpcSender } from '../electron/ipc/senderGuard';
import type { IpcContext } from '../electron/ipc/context';

const makeWindow = (id: string) => {
  const webContents = { id } as never;
  return {
    webContents,
    isDestroyed: () => false,
  };
};

const makeCtx = () => {
  const shelf = makeWindow('shelf');
  const trayMenu = makeWindow('trayMenu');
  const trayPinTip = makeWindow('trayPinTip');
  const watcherPrompt = makeWindow('watcherPrompt');
  const ctx = {
    getShelfWindow: () => shelf,
    getTrayMenuWin: () => trayMenu,
    getTrayPinTipWin: () => trayPinTip,
    getWatcherPromptWin: () => watcherPrompt,
  } as unknown as IpcContext;
  return {
    ctx,
    senders: {
      shelf: shelf.webContents,
      trayMenu: trayMenu.webContents,
      trayPinTip: trayPinTip.webContents,
      watcherPrompt: watcherPrompt.webContents,
    },
  };
};

describe('IPC sender policy', () => {
  it('allows the shelf on app channels and rejects secondary windows', () => {
    const { ctx, senders } = makeCtx();
    expect(isAllowedIpcSender(ctx, 'saveConfig', senders.shelf)).toBe(true);
    expect(isAllowedIpcSender(ctx, 'kill-process', senders.shelf)).toBe(true);
    expect(isAllowedIpcSender(ctx, 'launch-app', senders.shelf)).toBe(true);

    for (const sender of [senders.trayMenu, senders.trayPinTip, senders.watcherPrompt]) {
      expect(isAllowedIpcSender(ctx, 'saveConfig', sender)).toBe(false);
      expect(isAllowedIpcSender(ctx, 'kill-process', sender)).toBe(false);
      expect(isAllowedIpcSender(ctx, 'launch-app', sender)).toBe(false);
      expect(isAllowedIpcSender(ctx, 'backup:restore', sender)).toBe(false);
      expect(isAllowedIpcSender(ctx, 'open-in-terminal', sender)).toBe(false);
      expect(isAllowedIpcSender(ctx, 'tray:set-recents', sender)).toBe(false);
    }
  });

  it('allows each secondary window only its own channels', () => {
    const { ctx, senders } = makeCtx();

    expect(isAllowedIpcSender(ctx, 'tray-menu-action', senders.trayMenu)).toBe(true);
    expect(isAllowedIpcSender(ctx, 'tray-menu-action', senders.shelf)).toBe(true);
    expect(isAllowedIpcSender(ctx, 'tray-menu-ready', senders.trayMenu)).toBe(true);
    expect(isAllowedIpcSender(ctx, 'tray-menu-hide', senders.trayMenu)).toBe(true);
    expect(isAllowedIpcSender(ctx, 'tray-menu-ready', senders.shelf)).toBe(false);

    expect(isAllowedIpcSender(ctx, 'tray-pin-tip:dismiss', senders.trayPinTip)).toBe(true);
    expect(isAllowedIpcSender(ctx, 'tray-pin-tip:open-settings', senders.trayPinTip)).toBe(true);
    expect(isAllowedIpcSender(ctx, 'tray-pin-tip:resize', senders.trayPinTip)).toBe(true);
    expect(isAllowedIpcSender(ctx, 'tray-pin-tip:dismiss', senders.shelf)).toBe(false);

    expect(isAllowedIpcSender(ctx, 'watcher:add', senders.watcherPrompt)).toBe(true);
    expect(isAllowedIpcSender(ctx, 'watcher:dismiss', senders.watcherPrompt)).toBe(true);
    expect(isAllowedIpcSender(ctx, 'watcher:resize', senders.watcherPrompt)).toBe(true);
    expect(isAllowedIpcSender(ctx, 'watcher:hold', senders.watcherPrompt)).toBe(true);
    expect(isAllowedIpcSender(ctx, 'notifications:open-center', senders.watcherPrompt)).toBe(true);
    expect(isAllowedIpcSender(ctx, 'watcher:add', senders.shelf)).toBe(false);
  });

  it('rejects null senders and windows that are gone', () => {
    const { ctx, senders } = makeCtx();
    expect(isAllowedIpcSender(ctx, 'get-monitors', null)).toBe(false);
    const destroyed = makeCtx();
    const win = destroyed.ctx.getShelfWindow();
    expect(win).not.toBeNull();
    (win as unknown as { isDestroyed: () => boolean }).isDestroyed = () => true;
    expect(isAllowedIpcSender(destroyed.ctx, 'get-monitors', destroyed.senders.shelf)).toBe(false);
  });

  it('documents every secondary-window exception in the policy map', () => {
    expect(Object.keys(IPC_SENDER_POLICY).sort()).toEqual([
      'notifications:open-center',
      'tray-menu-action',
      'tray-menu-hide',
      'tray-menu-ready',
      'tray-pin-tip:dismiss',
      'tray-pin-tip:open-settings',
      'tray-pin-tip:resize',
      'watcher:add',
      'watcher:dismiss',
      'watcher:hold',
      'watcher:resize',
    ]);
  });
});
