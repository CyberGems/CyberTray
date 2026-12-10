/**
 * Tray "recent launches" list: sanitizing the renderer payload, ordering and
 * capping the list, and resolving the three icon source shapes (data URL,
 * `local-resource://`, plain disk path).
 *
 * The Electron side (nativeImage loading, the cache, tray rebuild) stays in
 * main.ts; everything here is pure string/array logic, unit-tested in
 * tests/tray-recents.test.ts.
 */

import path from 'node:path';

export interface TrayRecentItem {
  name: string;
  path: string;
  isAdmin?: boolean;
  iconPath?: string;
  arguments?: string;
  cwd?: string;
}

/** How many recents the tray menu keeps, and the name truncation. */
export const TRAY_RECENTS_LIMIT = 10;
export const TRAY_RECENT_NAME_LIMIT = 80;

/** Tray icon size in DIPs; the cache stores the resized image. */
export const TRAY_RECENT_ICON_SIZE = 16;

/**
 * The renderer sends untrusted objects: keep only well-formed entries, trim
 * the strings, drop empty paths or names and cap the list.
 */
export function sanitizeTrayRecents(items: unknown): TrayRecentItem[] {
  const next: TrayRecentItem[] = [];
  if (!Array.isArray(items)) return next;
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const itemPath = typeof item.path === 'string' ? item.path.trim() : '';
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    const iconPath = typeof item.iconPath === 'string' ? item.iconPath.trim() : '';
    const args = typeof item.arguments === 'string' ? item.arguments : '';
    const cwd = typeof item.cwd === 'string' ? item.cwd : '';
    if (!itemPath || !name) continue;
    next.push({
      name: name.slice(0, TRAY_RECENT_NAME_LIMIT),
      path: itemPath,
      isAdmin: !!item.isAdmin,
      ...(iconPath ? { iconPath } : {}),
      ...(args ? { arguments: args } : {}),
      ...(cwd ? { cwd } : {}),
    });
    if (next.length >= TRAY_RECENTS_LIMIT) break;
  }
  return next;
}

/** Most recent first, deduped by path, capped. */
export function pushRecentItem(recents: TrayRecentItem[], item: TrayRecentItem): TrayRecentItem[] {
  return [item, ...recents.filter((recent) => recent.path !== item.path)].slice(0, TRAY_RECENTS_LIMIT);
}

/** Change-detection key: identical lists must not rebuild the tray menu. */
export function recentsKey(recents: TrayRecentItem[]): string {
  return JSON.stringify(recents);
}

export function isDataIcon(iconPath: string): boolean {
  return /^data:image\//i.test(iconPath);
}

/** A disk icon must be an absolute path; existence is checked by the caller. */
export function isDiskIconCandidate(iconPath: string): boolean {
  return path.isAbsolute(iconPath);
}

export interface ResolvedLocalResourceIcon {
  /** Filesystem path with separators normalized for the host OS. */
  filePath: string;
  /** Cache key: path plus any query/fragment that busts the icon. */
  cacheKey: string;
}

/**
 * Resolves a `local-resource://` icon URL. Returns null when the payload is
 * percent-decoding failure: a broken key must not become a filesystem path.
 */
export function resolveLocalResourceIcon(iconPath: string): ResolvedLocalResourceIcon | null {
  let filePath = iconPath
    .replace(/^local-resource:\/\//i, '')
    .split(/[?#]/, 1)[0];
  try {
    filePath = decodeURIComponent(filePath);
  } catch {
    return null;
  }
  if (/^\/[A-Za-z]:[\\/]/.test(filePath)) filePath = filePath.slice(1);
  filePath = filePath.replace(/\//g, path.sep);
  const cacheVersion = iconPath.match(/[?#].*$/)?.[0] || '';
  return { filePath, cacheKey: `${filePath}${cacheVersion}` };
}