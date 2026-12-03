import { EventEmitter } from 'node:events';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  TASKBAR_SETTINGS_URI,
  openTaskbarIconSettings,
  resolveOpenTaskbarSettingsExe,
} from '../../electron/taskbar-settings';

describe('resolveOpenTaskbarSettingsExe', () => {
  it('resolves the packaged resource when running packaged', () => {
    const packagedPath = path.join('C:\\Program Files\\CyberTray\\resources', 'open-taskbar-settings.exe');
    expect(
      resolveOpenTaskbarSettingsExe(
        true,
        'C:\\Program Files\\CyberTray\\resources',
        'C:\\app',
        'C:\\app\\dist-electron',
        (candidate) => candidate === packagedPath,
      ),
    ).toBe(packagedPath);
  });

  it('resolves the dev electron helper or returns null when absent', () => {
    const devPath = path.join('C:\\Repo\\dist-electron', '../electron/open-taskbar-settings.exe');
    expect(
      resolveOpenTaskbarSettingsExe(
        false,
        '',
        'C:\\Repo',
        'C:\\Repo\\dist-electron',
        (candidate) => candidate === devPath,
      ),
    ).toBe(devPath);

    expect(
      resolveOpenTaskbarSettingsExe(
        false,
        '',
        'C:\\Repo',
        'C:\\Repo\\dist-electron',
        () => false,
      ),
    ).toBeNull();
  });
});

describe('openTaskbarIconSettings', () => {
  it('spawns the native helper on Windows when present', async () => {
    const devPath = path.join('C:\\Repo\\dist-electron', '../electron/open-taskbar-settings.exe');
    const externalCalls: string[] = [];
    let spawnedCommand = '';
    let unrefCalled = false;

    const mode = await openTaskbarIconSettings({
      platform: 'win32',
      packaged: false,
      resourcesPath: '',
      appPath: 'C:\\Repo',
      mainDirectory: 'C:\\Repo\\dist-electron',
      exists: (candidate) => candidate === devPath,
      openExternal: (uri) => {
        externalCalls.push(uri);
      },
      spawnHelper: (command) => {
        spawnedCommand = command;
        const emitter = new EventEmitter() as EventEmitter & { unref: () => void };
        emitter.unref = () => {
          unrefCalled = true;
        };
        return emitter as never;
      },
    });

    expect(mode).toBe('native');
    expect(spawnedCommand).toBe(devPath);
    expect(unrefCalled).toBe(true);
    expect(externalCalls).toEqual([]);
  });

  it('falls back to ms-settings:taskbar when helper is missing or on non-Windows', async () => {
    const externalCalls: string[] = [];

    const missingMode = await openTaskbarIconSettings({
      platform: 'win32',
      packaged: false,
      resourcesPath: '',
      appPath: 'C:\\Repo',
      mainDirectory: 'C:\\Repo\\dist-electron',
      exists: () => false,
      openExternal: (uri) => {
        externalCalls.push(uri);
      },
    });

    const nonWinMode = await openTaskbarIconSettings({
      platform: 'linux',
      packaged: false,
      resourcesPath: '',
      appPath: 'C:\\Repo',
      mainDirectory: 'C:\\Repo\\dist-electron',
      exists: () => true,
      openExternal: (uri) => {
        externalCalls.push(uri);
      },
    });

    expect(missingMode).toBe('uri');
    expect(nonWinMode).toBe('uri');
    expect(externalCalls).toEqual([TASKBAR_SETTINGS_URI, TASKBAR_SETTINGS_URI]);
  });
});
