/**
 * Decisions for the desktop watcher prompt: its height and geometry next to
 * the cursor monitor corner, which announced items the prompt shows, and the
 * shape of the `watcher-prompt-state` payload.
 *
 * The BrowserWindow lifecycle, the notification tray and the auto-close timer
 * stay in main.ts; everything here is pure and unit-tested in
 * tests/watcher-prompt.test.ts.
 */

import { normalizeAccentTint } from '../src/lib/accentTints';
import type { WatcherPromptState } from '../src/lib/desktopWatcher';

export const WATCHER_PROMPT_WIDTH = 392;
/** Frame height: header, countdown, folder picker and buttons. */
export const WATCHER_PROMPT_CHROME = 148;
/** Extra row shown when the batch does not fit entirely in the prompt. */
export const WATCHER_PROMPT_MORE_ROW = 28;
/** Height of each listed item. */
export const WATCHER_PROMPT_ROW = 40;
export const WATCHER_PROMPT_MARGIN = 12;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Chrome plus one row per listed item, never zero rows. */
export function watcherPromptHeight(itemCount: number, hasMore = false): number {
  return WATCHER_PROMPT_CHROME
    + (hasMore ? WATCHER_PROMPT_MORE_ROW : 0)
    + Math.max(1, itemCount) * WATCHER_PROMPT_ROW;
}

/** Bottom-right of the work area, above the tray corner the prompt points at. */
export function computeWatcherPromptBounds(workArea: Rect, itemCount: number, hasMore = false): Rect {
  const height = watcherPromptHeight(itemCount, hasMore);
  return {
    x: workArea.x + workArea.width - WATCHER_PROMPT_WIDTH - WATCHER_PROMPT_MARGIN,
    y: workArea.y + workArea.height - height - WATCHER_PROMPT_MARGIN,
    width: WATCHER_PROMPT_WIDTH,
    height,
  };
}

/** Only the items the tray actually stored are announced again. */
export function selectAnnouncedItems<T extends { key: string }>(items: T[], storedKeys: Set<string>): T[] {
  return items.filter((item) => storedKeys.has(item.key));
}

export function hasMoreItems(total: number, shown: number): boolean {
  return total > shown;
}

/**
 * Store apps announce through an AUMID (`Family_8wekyb3d8bbwe!App`), never a
 * file path: the prompt labels those entries differently.
 */
export function isStoreAppPath(pathValue: string): boolean {
  return /^[^\\/]+_[a-z0-9]+!/i.test(pathValue || '');
}

export interface WatcherPromptSourceItem {
  key: string;
  name: string;
  path: string;
  iconPath?: string;
}

export interface WatcherPromptFolderEntry {
  id: string;
  name: string;
  color: string;
}

export interface WatcherPromptStateInput {
  lang: string;
  htmlLang: string;
  /** Auto-dismiss countdown, in seconds. */
  seconds: number;
  total: number;
  items: WatcherPromptSourceItem[];
  folders: WatcherPromptFolderEntry[];
  defaultFolderId: string;
  surfaceTheme: string;
  theme: string;
}

/** The `watcher-prompt-state` payload; matches WatcherPromptState exactly. */
export function buildWatcherPromptStatePayload(input: WatcherPromptStateInput): WatcherPromptState {
  return {
    lang: input.lang,
    htmlLang: input.htmlLang,
    seconds: input.seconds,
    total: input.total,
    items: input.items.map((item) => ({
      key: item.key,
      name: item.name,
      path: item.path,
      iconPath: item.iconPath || '',
      isStore: isStoreAppPath(item.path),
    })),
    folders: input.folders,
    defaultFolderId: input.defaultFolderId,
    surfaceTheme: input.surfaceTheme,
    theme: normalizeAccentTint(input.theme),
  };
}