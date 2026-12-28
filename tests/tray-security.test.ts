import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// Launching a process is the one IPC channel that must stay on the shelf
// window. These guards keep the sender check and the sandbox flags from
// drifting back: a preload that gains Node access, or a secondary window
// that can request a launch, is a security regression, not a refactor.
const root = path.join(__dirname, '..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');

describe('launch-app IPC', () => {
  it('only accepts requests from the shelf window', () => {
    const source = read('electron/ipc/tray.ts');
    const handler = source.match(/(?:ipcMain\.handle|handleIpc)\('launch-app'[\s\S]*?\n  \}\);/)?.[0];
    expect(handler).toBeTruthy();
    expect(handler).toContain('event.sender !== shelf.webContents');
    expect(handler).toContain("error: 'Launch requests only come from the shelf window.'");
  });

  it('still requires the target to be in the library or recents', () => {
    const source = read('electron/ipc/tray.ts');
    expect(source).toContain('ctx.allowedLaunchTargets().has(ctx.normalizedLaunchTarget(target))');
  });

  it('routes every domain IPC registration through the sender guard', () => {
    const ipcDir = path.join(root, 'electron', 'ipc');
    const domains = fs.readdirSync(ipcDir)
      .filter((name) => name.endsWith('.ts') && !['context.ts', 'senderGuard.ts', 'dialogFlag.ts'].includes(name));
    expect(domains.length).toBeGreaterThan(5);
    for (const name of domains) {
      const source = read(`electron/ipc/${name}`);
      expect(source, name).toContain('createIpcRegistrar(ctx)');
      expect(source, name).not.toMatch(/ipcMain\.(?:handle|on)\(/);
    }
    for (const file of ['electron/main.ts', 'electron/updater.ts']) {
      expect(read(file), file).not.toMatch(/ipcMain\.(?:handle|on)\(/);
    }
  });

  it('keeps security warnings enabled', () => {
    expect(read('electron/main.ts')).not.toContain('ELECTRON_DISABLE_SECURITY_WARNINGS');
  });

  it('sandboxes every window factory explicitly', () => {
    for (const file of [
      'electron/shelfWindow.ts',
      'electron/trayMenuWindow.ts',
      'electron/trayPinTipWindow.ts',
      'electron/watcherPromptWindow.ts',
    ]) {
      const source = read(file);
      expect(source, file).toContain('nodeIntegration: false');
      expect(source, file).toContain('contextIsolation: true');
      expect(source, file).toContain('sandbox: true');
    }
  });
});
