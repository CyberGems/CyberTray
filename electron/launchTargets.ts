/**
 * Launch allowlist helpers for the tray, recents and `launch-app` IPC.
 *
 * The persisted shortcut schema stores the launch target in `path`, never in
 * `target`; reading the wrong field rejected almost every library entry.
 * Keeping the computation pure makes the contract unit-testable without
 * Electron: see tests/launch-targets.test.ts.
 */
import path from 'node:path';
import { protocolScheme } from '../src/lib/shortcutPath';
import type { TrayRecentItem } from './trayRecents';

/**
 * Normalizes a launch target for comparisons: URL schemes are lowercased with
 * their original separator, file paths are resolved (Windows paths are
 * case-insensitive).
 */
export function normalizedLaunchTarget(target: string): string {
  const scheme = protocolScheme(target);
  if (scheme && scheme !== 'file') {
    return (scheme + target.slice(target.indexOf(':')).toLowerCase());
  }
  return path.resolve(target).toLowerCase();
}

/** Normalized targets present in the persisted shortcut library. */
export function collectLibraryTargets(shortcuts: unknown): Set<string> {
  const allowed = new Set<string>();
  if (!Array.isArray(shortcuts)) return allowed;
  for (const shortcut of shortcuts) {
    const target = (shortcut as { path?: unknown } | null)?.path;
    if (typeof target === 'string' && target.trim()) {
      allowed.add(normalizedLaunchTarget(target));
    }
  }
  return allowed;
}

/** Normalized targets the launcher accepts right now: library plus recents. */
export function collectAllowedLaunchTargets(recents: TrayRecentItem[], shortcuts: unknown): Set<string> {
  const allowed = collectLibraryTargets(shortcuts);
  for (const recent of recents) {
    if (recent?.path) allowed.add(normalizedLaunchTarget(recent.path));
  }
  return allowed;
}

/**
 * Drops tray-recent entries whose target is not in the shortcut library, so a
 * compromised renderer cannot register an arbitrary executable as a recent.
 */
export function filterRecentsToLibrary(recents: TrayRecentItem[], shortcuts: unknown): TrayRecentItem[] {
  const library = collectLibraryTargets(shortcuts);
  return recents.filter((recent) => {
    if (!recent?.path) return false;
    return library.has(normalizedLaunchTarget(recent.path));
  });
}
