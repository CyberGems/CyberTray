import { describe, expect, it } from 'vitest';
import {
  buildWatcherPromptStatePayload,
  computeWatcherPromptBounds,
  hasMoreItems,
  isStoreAppPath,
  selectAnnouncedItems,
  watcherPromptHeight,
  WATCHER_PROMPT_CHROME,
  WATCHER_PROMPT_MORE_ROW,
  WATCHER_PROMPT_ROW,
  WATCHER_PROMPT_WIDTH,
} from '../electron/watcherPrompt';

describe('watcherPromptHeight', () => {
  it('adds one row per item, never zero rows, plus the extra row when truncated', () => {
    expect(watcherPromptHeight(0)).toBe(WATCHER_PROMPT_CHROME + WATCHER_PROMPT_ROW);
    expect(watcherPromptHeight(3)).toBe(WATCHER_PROMPT_CHROME + 3 * WATCHER_PROMPT_ROW);
    expect(watcherPromptHeight(3, true)).toBe(WATCHER_PROMPT_CHROME + WATCHER_PROMPT_MORE_ROW + 3 * WATCHER_PROMPT_ROW);
  });
});

describe('computeWatcherPromptBounds', () => {
  const work = { x: 0, y: 0, width: 1920, height: 1040 };

  it('sits bottom-right of the work area', () => {
    const bounds = computeWatcherPromptBounds(work, 2);
    expect(bounds.width).toBe(WATCHER_PROMPT_WIDTH);
    expect(bounds.height).toBe(watcherPromptHeight(2));
    expect(bounds.x).toBe(1920 - WATCHER_PROMPT_WIDTH - 12);
    expect(bounds.y).toBe(1040 - bounds.height - 12);
  });

  it('follows the work area offset and the extra row', () => {
    const bounds = computeWatcherPromptBounds({ x: 100, y: 50, width: 1280, height: 720 }, 1, true);
    expect(bounds.x).toBe(100 + 1280 - WATCHER_PROMPT_WIDTH - 12);
    expect(bounds.y).toBe(50 + 720 - watcherPromptHeight(1, true) - 12);
  });
});

describe('selectAnnouncedItems / hasMoreItems', () => {
  it('keeps only stored keys, in order', () => {
    const items = [{ key: 'a' }, { key: 'b' }, { key: 'c' }];
    // Filter keeps the item order, not the set order.
    expect(selectAnnouncedItems(items, new Set(['c', 'a']))).toEqual([{ key: 'a' }, { key: 'c' }]);
    expect(selectAnnouncedItems(items, new Set())).toEqual([]);
  });

  it('reports truncation', () => {
    expect(hasMoreItems(5, 3)).toBe(true);
    expect(hasMoreItems(3, 3)).toBe(false);
  });
});

describe('isStoreAppPath', () => {
  it('recognizes AUMIDs and rejects file paths', () => {
    expect(isStoreAppPath('Microsoft.WindowsCalculator_8wekyb3d8bbwe!App')).toBe(true);
    expect(isStoreAppPath('C:\\Apps\\a.exe')).toBe(false);
    expect(isStoreAppPath('/usr/bin/app')).toBe(false);
    expect(isStoreAppPath('')).toBe(false);
  });
});

describe('buildWatcherPromptStatePayload', () => {
  it('maps items with icon fallback and store labels', () => {
    const state = buildWatcherPromptStatePayload({
      lang: 'es',
      htmlLang: 'es-ES',
      seconds: 10,
      total: 2,
      items: [
        { key: 'k1', name: 'Notepad', path: 'C:\\Windows\\notepad.exe', iconPath: 'C:\\icons\\n.png' },
        { key: 'k2', name: 'Calc', path: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App' },
      ],
      folders: [{ id: 'f1', name: 'Tools', color: '#fff' }],
      defaultFolderId: 'uncategorized',
      surfaceTheme: 'gray',
      theme: 'emerald',
    });
    expect(state).toEqual({
      lang: 'es',
      htmlLang: 'es-ES',
      seconds: 10,
      total: 2,
      items: [
        { key: 'k1', name: 'Notepad', path: 'C:\\Windows\\notepad.exe', iconPath: 'C:\\icons\\n.png', isStore: false },
        { key: 'k2', name: 'Calc', path: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App', iconPath: '', isStore: true },
      ],
      folders: [{ id: 'f1', name: 'Tools', color: '#fff' }],
      defaultFolderId: 'uncategorized',
      surfaceTheme: 'gray',
      theme: 'emerald',
    });
  });
});