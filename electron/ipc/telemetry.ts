/**
 * System telemetry channels. The logic and caches live in systemTelemetry;
 * this file only routes the IPC and validates the pid before taskkill.
 */
import { ipcMain } from 'electron';
import { execFile } from 'node:child_process';
import {
  getDiskInfo,
  getRunningProcesses,
  getSystemInfo,
  invalidateProcessCache,
} from '../systemTelemetry';
import { sanitizePid } from '../launchGuards';

export function registerTelemetryIpc() {
  // Telemetría del sistema: la lógica y las cachés viven en systemTelemetry.
  ipcMain.handle('get-system-info', async () => getSystemInfo());

  ipcMain.handle('get-disk-info', async () => getDiskInfo());

  ipcMain.handle('get-running-processes', async () => getRunningProcesses());

  ipcMain.handle('kill-process', async (_, pid) => {
    // El pid llega del renderer sin tipos en runtime: se valida antes de
    // spawning y viaja como argv discreto, nunca interpolado en un comando.
    const safePid = sanitizePid(pid);
    if (safePid === null) {
      return { success: false, error: 'Invalid pid' };
    }
    return new Promise((resolve) => {
      execFile('taskkill.exe', ['/F', '/PID', String(safePid)], { windowsHide: true }, (err) => {
        if (err) {
          resolve({ success: false, error: err.message });
        } else {
          invalidateProcessCache(); // Invalidate cache immediately on process kill
          resolve({ success: true });
        }
      });
    });
  });
}