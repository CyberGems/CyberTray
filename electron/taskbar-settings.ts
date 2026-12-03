import { spawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const TASKBAR_SETTINGS_URI = 'ms-settings:taskbar';

export interface OpenTaskbarSettingsOptions {
  platform?: NodeJS.Platform;
  packaged: boolean;
  resourcesPath: string;
  appPath: string;
  mainDirectory: string;
  openExternal: (uri: string) => Promise<void> | void;
  spawnHelper?: (command: string, args: readonly string[], options: SpawnOptions) => ChildProcess;
  exists?: (candidate: string) => boolean;
}

export function resolveOpenTaskbarSettingsExe(
  packaged: boolean,
  resourcesPath: string,
  appPath: string,
  mainDirectory: string,
  exists: (candidate: string) => boolean = fs.existsSync,
): string | null {
  const candidates = packaged
    ? [path.join(resourcesPath, 'open-taskbar-settings.exe')]
    : [
        path.join(mainDirectory, '../electron/open-taskbar-settings.exe'),
        path.join(appPath, 'electron/open-taskbar-settings.exe'),
        path.join(mainDirectory, 'open-taskbar-settings.exe'),
      ];

  for (const candidate of candidates) {
    try {
      if (exists(candidate)) return candidate;
    } catch {
      // Ignore inaccessible candidate paths and continue checking fallbacks.
    }
  }
  return null;
}

export async function openTaskbarIconSettings(
  options: OpenTaskbarSettingsOptions,
): Promise<'native' | 'uri'> {
  const platform = options.platform ?? process.platform;
  if (platform === 'win32') {
    const helperPath = resolveOpenTaskbarSettingsExe(
      options.packaged,
      options.resourcesPath,
      options.appPath,
      options.mainDirectory,
      options.exists,
    );
    if (helperPath) {
      const spawnHelper = options.spawnHelper ?? spawn;
      try {
        const child = spawnHelper(helperPath, [], {
          detached: true,
          stdio: 'ignore',
          windowsHide: true,
        });
        child.once('error', () => {
          void options.openExternal(TASKBAR_SETTINGS_URI);
        });
        child.unref();
        return 'native';
      } catch {
        // Fall back to the settings URI below.
      }
    }
  }

  await options.openExternal(TASKBAR_SETTINGS_URI);
  return 'uri';
}
