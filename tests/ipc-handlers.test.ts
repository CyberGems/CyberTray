import { beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const state = vi.hoisted(() => ({
  handlers: new Map<string, (...args: any[]) => any>(),
  dialogs: {
    showOpenDialog: null as ((...args: any[]) => any) | null,
    showSaveDialog: null as ((...args: any[]) => any) | null,
  },
}));

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, handler: (...args: any[]) => any) => state.handlers.set(channel, handler),
    on: () => undefined,
  },
  dialog: {
    showOpenDialog: (...args: any[]) => state.dialogs.showOpenDialog?.(...args),
    showSaveDialog: (...args: any[]) => state.dialogs.showSaveDialog?.(...args),
  },
  app: { getPath: () => os.tmpdir(), getVersion: () => '9.9.9', isPackaged: false },
  shell: { openPath: vi.fn(async () => ''), openExternal: vi.fn(async () => ''), showItemInFolder: vi.fn() },
  clipboard: { readText: vi.fn(() => ''), writeText: vi.fn() },
  screen: { getAllDisplays: () => [], getPrimaryDisplay: () => ({ id: 1, bounds: { x: 0, y: 0, width: 100, height: 100 } }) },
  BrowserWindow: { getAllWindows: () => [] },
}));

const { registerConfigIpc } = await import('../electron/ipc/configIpc');
const { registerBackupIpc } = await import('../electron/ipc/backup');
const { registerWindowIpc } = await import('../electron/ipc/window');
const { registerFilesIpc } = await import('../electron/ipc/files');
const { registerDialogsIpc } = await import('../electron/ipc/dialogs');

const root = path.resolve(__dirname, '..');

const makeWindow = (id: string) => ({
  webContents: { id } as never,
  isDestroyed: () => false,
});

function makeCtx() {
  const shelf = makeWindow('shelf');
  const trayMenu = makeWindow('tray-menu');
  const saveConfig = vi.fn(() => true);
  const ctx: any = {
    backupService: {
      status: vi.fn(() => ({ folder: os.tmpdir() })),
      run: vi.fn(() => ({ ok: true, file: 'backup.json', folder: os.tmpdir() })),
      list: vi.fn(() => []),
      remove: vi.fn(() => ({ ok: true })),
      restore: vi.fn(() => ({ ok: true })),
    },
    importPipeline: {},
    mainDirectory: path.join(root, 'dist-electron'),
    getShelfWindow: () => shelf,
    getTrayMenuWin: () => trayMenu,
    getTrayPinTipWin: () => null,
    getWatcherPromptWin: () => null,
    getConfig: () => ({ language: 'en', autoLaunch: false, hideOnBlur: true, showTaskbarIcon: false, alwaysOnTop: false }),
    setIsDialogOpen: vi.fn(),
    showShelf: vi.fn(),
    saveConfig,
    getConfigRevision: () => 7,
    loadConfig: vi.fn(),
    getConfigFilePath: () => path.join(os.tmpdir(), 'cybertray-userdata', 'cyber-tray-config.json'),
    embedIconsInBackupPayload: (value: string) => value,
    alignWindows: vi.fn(),
    applyAutoLaunchSettings: vi.fn(),
    resolveFullFileInfo: vi.fn(async () => null),
  };
  return { ctx, shelf, trayMenu, saveConfig };
}

async function call(sender: { webContents: never }, channel: string, ...args: unknown[]) {
  const handler = state.handlers.get(channel);
  if (!handler) throw new Error(`Handler not registered: ${channel}`);
  return await handler({ sender: sender.webContents }, ...args);
}

beforeEach(() => {
  state.handlers.clear();
  state.dialogs.showOpenDialog = null;
  state.dialogs.showSaveDialog = null;
  vi.clearAllMocks();
});

describe('config IPC handlers', () => {
  it('persists config and rejects calls from a secondary window', async () => {
    const { ctx, shelf, trayMenu, saveConfig } = makeCtx();
    registerConfigIpc(ctx);

    await expect(call(shelf, 'saveConfig', { theme: 'blue' })).resolves.toEqual({ success: true, revision: 7 });
    expect(saveConfig).toHaveBeenCalledWith({ theme: 'blue' }, undefined);

    await expect(call(trayMenu, 'saveConfig', { theme: 'blue' })).rejects.toThrow(/not an authorized window/);
    expect(saveConfig).toHaveBeenCalledTimes(1);
  });

  it('always releases the dialog flag when the native dialog rejects', async () => {
    const { ctx, shelf } = makeCtx();
    state.dialogs.showSaveDialog = vi.fn().mockRejectedValue(new Error('dialog failed'));
    registerConfigIpc(ctx);

    await expect(call(shelf, 'export-config', '{}')).rejects.toThrow('dialog failed');
    expect(ctx.setIsDialogOpen).toHaveBeenNthCalledWith(1, true);
    expect(ctx.setIsDialogOpen).toHaveBeenLastCalledWith(false);
    expect(ctx.showShelf).toHaveBeenCalledTimes(1);
  });
});

describe('backup IPC handlers', () => {
  it('routes restore to the service and rejects other windows', async () => {
    const { ctx, shelf, trayMenu } = makeCtx();
    registerBackupIpc(ctx);

    await expect(call(shelf, 'backup:restore', 'copy.json')).resolves.toEqual({ ok: true });
    expect(ctx.backupService.restore).toHaveBeenCalledWith('copy.json');

    await expect(call(trayMenu, 'backup:restore', 'copy.json')).rejects.toThrow(/not an authorized window/);
    expect(ctx.backupService.restore).toHaveBeenCalledTimes(1);
  });
});

describe('window and file IPC handlers', () => {
  it('reports a failed config write instead of pretending success', async () => {
    const { ctx, shelf, saveConfig } = makeCtx();
    registerWindowIpc(ctx);
    registerFilesIpc(ctx);
    saveConfig.mockReturnValue(false);

    await expect(call(shelf, 'set-hide-on-blur', true)).resolves.toMatchObject({ success: false });
    await expect(call(shelf, 'set-always-on-top', true)).resolves.toMatchObject({ success: false });
    await expect(call(shelf, 'set-hotspots', ['top-left'], 300)).resolves.toMatchObject({ success: false });
    expect(ctx.alignWindows).not.toHaveBeenCalled();
    expect(ctx.applyAutoLaunchSettings).not.toHaveBeenCalled();
  });
});

describe('dialog IPC handlers', () => {
  it('only serves image data for paths approved by the image picker', async () => {
    const { ctx, shelf } = makeCtx();
    registerDialogsIpc(ctx);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cybertray-dialog-'));
    const imagePath = path.join(dir, 'picked.png');
    fs.writeFileSync(imagePath, Buffer.from([137, 80, 78, 71]));

    try {
      await expect(call(shelf, 'get-image-data', imagePath)).resolves.toBeNull();
      state.dialogs.showOpenDialog = vi.fn().mockResolvedValue({ canceled: false, filePaths: [imagePath] });
      await expect(call(shelf, 'select-image')).resolves.toBe(imagePath);
      const dataUrl = await call(shelf, 'get-image-data', imagePath);
      expect(dataUrl).toBe(`data:image/png;base64,${Buffer.from([137, 80, 78, 71]).toString('base64')}`);
      await expect(call(shelf, 'get-image-data', path.join(dir, 'other.png'))).resolves.toBeNull();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
