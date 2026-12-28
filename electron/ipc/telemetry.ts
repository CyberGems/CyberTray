/**
 * System telemetry channels. The logic and caches live in systemTelemetry;
 * this file only routes the IPC and validates the pid before taskkill.
 */
import { execFile } from 'node:child_process';
import {
  getDiskInfo,
  getRunningProcesses,
  getSystemInfo,
  invalidateProcessCache,
} from '../systemTelemetry';
import { sanitizePid } from '../launchGuards';
import type { IpcContext } from './context';
import { createIpcRegistrar } from './senderGuard';

export function registerTelemetryIpc(ctx: IpcContext) {
  const { handleIpc } = createIpcRegistrar(ctx);
  // Telemetría del sistema: la lógica y las cachés viven en systemTelemetry.
  handleIpc('get-system-info', async () => getSystemInfo());

  handleIpc('get-disk-info', async () => getDiskInfo());

  handleIpc('get-running-processes', async () => getRunningProcesses());

  handleIpc('kill-process', async (_, pid) => {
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