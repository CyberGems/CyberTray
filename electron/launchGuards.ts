/**
 * Pure helpers for the IPC handlers that spawn processes.
 *
 * They live apart from `main.ts` (which imports `electron`) so the guards can
 * be unit-tested directly: see `tests/launch-guards.test.ts`. Nothing here may
 * interpolate caller-controlled text into a shell command string; the handlers
 * consume these results with `execFile`, which passes arguments as discrete
 * argv entries and never goes through a shell.
 */

/**
 * Validates a pid coming from the renderer. Only positive integers survive;
 * anything else (strings with metacharacters, floats, NaN, out-of-range
 * values) is rejected before it ever reaches `taskkill`.
 */
export function sanitizePid(value: unknown): number | null {
  const pid = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(pid) || pid <= 0 || pid > 0x7fffffff) return null;
  return pid;
}

/**
 * Windows Terminal launch arguments. The folder is a single argv entry, so
 * spaces and cmd metacharacters inside the path stay part of the argument
 * instead of becoming command separators.
 */
export function windowsTerminalArgs(folder: string): string[] {
  return ['-d', folder];
}

/**
 * PowerShell script for the "no Windows Terminal" fallback: open a classic
 * console window whose working directory is the target folder. Single quotes
 * are doubled, which is the only escaping PowerShell string literals need;
 * the script then travels as an EncodedCommand (base64 of UTF-16LE), so no
 * quoting layer ever sees the raw folder.
 */
export function cmdFallbackScript(folder: string): string {
  const escaped = String(folder).replace(/'/g, "''");
  return `Start-Process -FilePath 'cmd.exe' -WorkingDirectory '${escaped}'`;
}

/** argv for `powershell.exe` that runs {@link cmdFallbackScript} encoded. */
export function cmdFallbackArgs(folder: string): string[] {
  const encoded = Buffer.from(cmdFallbackScript(folder), 'utf16le').toString('base64');
  return ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded];
}