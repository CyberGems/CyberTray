import os from 'node:os';
import { app } from 'electron';
import { formatDiagnosticInfo } from '../src/lib/diagnostics';

/** The same diagnostic block the renderer copies from About and More Help. */
export function trayDiagnosticInfo(options: { locale?: string; configPath?: string } = {}): string {
  return formatDiagnosticInfo({
    app: app.getVersion(),
    electron: process.versions.electron || '',
    chrome: process.versions.chrome || '',
    node: process.versions.node || '',
    platform: process.platform,
    arch: process.arch,
    osRelease: os.release(),
    portable: Boolean(process.env.PORTABLE_EXECUTABLE_DIR),
  }, options);
}
