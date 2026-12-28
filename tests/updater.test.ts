import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  handlers: new Map<string, (...args: any[]) => any>(),
  events: new Map<string, (...args: any[]) => void>(),
  broadcasts: [] as unknown[],
  updater: {
    autoDownload: false,
    autoInstallOnAppQuit: false,
    httpExecutor: { createRequest: (_options: unknown, onResponse: (response: unknown) => void) => ({ onResponse }) },
    on: null as null | ((event: string, callback: (...args: any[]) => void) => void),
    checkForUpdates: null as null | (() => Promise<unknown>),
    downloadUpdate: null as null | ((token: unknown) => Promise<void>),
    quitAndInstall: null as null | ((silent: boolean, relaunch: boolean) => void),
  },
  windows: [{ isDestroyed: () => false, webContents: { send: (_channel: string, status: unknown) => state.broadcasts.push(status) } }],
}));

vi.mock('electron', () => ({
  app: { getVersion: () => '1.0.0' },
  BrowserWindow: { getAllWindows: () => state.windows },
  shell: { openExternal: vi.fn(async () => '') },
  ipcMain: { handle: vi.fn(), on: vi.fn() },
}));

vi.mock('electron-updater', () => ({
  default: { autoUpdater: state.updater },
}));

vi.mock('builder-util-runtime', () => ({
  CancellationToken: class {
    cancelled = false;
    cancel() { this.cancelled = true; }
    dispose() {}
  },
}));

let initUpdater: typeof import('../electron/updater').initUpdater;
let handleIpc: (channel: string, handler: (...args: any[]) => any) => void;
let saveAutoUpdate: ReturnType<typeof vi.fn>;

async function call(channel: string, ...args: unknown[]) {
  const handler = state.handlers.get(channel);
  if (!handler) throw new Error(`Handler not registered: ${channel}`);
  return await handler({ sender: {} }, ...args);
}

async function settle(turns = 20) {
  for (let i = 0; i < turns; i += 1) await Promise.resolve();
}

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers();
  state.handlers.clear();
  state.events.clear();
  state.broadcasts.length = 0;
  state.updater.checkForUpdates = vi.fn(async () => ({ isUpdateAvailable: false }));
  state.updater.downloadUpdate = vi.fn(async () => undefined);
  state.updater.quitAndInstall = vi.fn();
  state.updater.on = ((event: string, callback: (...args: any[]) => void) => {
    state.events.set(event, callback);
  }) as typeof state.updater.on;
  handleIpc = (channel, handler) => { state.handlers.set(channel, handler); };
  saveAutoUpdate = vi.fn(() => true);
  const mod = await import('../electron/updater');
  initUpdater = mod.initUpdater;
  initUpdater({ autoUpdate: false, handleIpc, saveAutoUpdate: saveAutoUpdate as (enabled: boolean) => boolean });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('updater IPC', () => {
  it('persists the auto-update toggle and checks immediately when enabled', async () => {
    const result = await call('set-auto-update', true);
    expect(result).toEqual({ success: true, enabled: true });
    expect(saveAutoUpdate).toHaveBeenCalledWith(true);
    expect(state.updater.checkForUpdates).toHaveBeenCalledTimes(1);

    saveAutoUpdate.mockReturnValueOnce(false);
    const failed = await call('set-auto-update', false);
    expect(failed).toEqual({ success: false, enabled: true, error: 'Could not save the auto-update setting.' });
  });

  it('returns the check error instead of throwing', async () => {
    state.updater.checkForUpdates = vi.fn(async () => { throw new Error('network down'); });
    const result = await call('update:check');
    expect(result).toEqual({ ok: false, error: 'network down' });
  });

  it('rejects a concurrent download instead of overwriting activeDownload', async () => {
    state.updater.checkForUpdates = vi.fn(async () => ({
      isUpdateAvailable: true,
      updateInfo: { version: '2.0.0', releaseNotes: 'notes' },
    }));
    await expect(call('update:check')).resolves.toEqual({ ok: true, available: true, version: '2.0.0' });

    let resolveDownload: (() => void) | null = null;
    const downloadPromise = new Promise<void>((resolve) => { resolveDownload = resolve; });
    state.updater.downloadUpdate = vi.fn(() => downloadPromise);

    const first = call('update:download', '2.0.0');
    await settle();
    const second = await call('update:download', '2.0.0');
    expect(second).toEqual({ success: false, error: 'A download is already in progress.' });
    expect(state.updater.downloadUpdate).toHaveBeenCalledTimes(1);

    resolveDownload?.();
    await first;
    expect(state.broadcasts.at(-1)).toMatchObject({ state: 'downloaded' });
  });

  it('maps updater errors during a download to a broadcast status', async () => {
    state.updater.checkForUpdates = vi.fn(async () => ({
      isUpdateAvailable: true,
      updateInfo: { version: '2.0.0', releaseNotes: 'notes' },
    }));
    await call('update:check');

    let rejectDownload: ((error: Error) => void) | null = null;
    state.updater.downloadUpdate = vi.fn(() => new Promise<void>((_resolve, reject) => { rejectDownload = reject; }));
    const download = call('update:download', '2.0.0');
    await settle();
    state.events.get('error')?.(new Error('connection reset'));
    expect(state.broadcasts.some((status: any) => status?.state === 'available' && status?.downloadFailed === true)).toBe(true);
    rejectDownload?.(new Error('connection reset'));
    await download;
  });
});
