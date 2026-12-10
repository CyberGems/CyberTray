import { describe, expect, it } from 'vitest';
import path from 'node:path';
import {
  isDataIcon,
  isDiskIconCandidate,
  pushRecentItem,
  recentsKey,
  resolveLocalResourceIcon,
  sanitizeTrayRecents,
  TRAY_RECENTS_LIMIT,
  type TrayRecentItem,
} from '../electron/trayRecents';

describe('sanitizeTrayRecents', () => {
  it('rejects non-arrays and keeps only well-formed entries', () => {
    expect(sanitizeTrayRecents(null)).toEqual([]);
    expect(sanitizeTrayRecents('nope')).toEqual([]);
    expect(sanitizeTrayRecents([null, 3, {}, { name: 'x' }, { path: 'C:\\a.exe' }])).toEqual([]);
  });

  it('trims strings, drops empty path or name and omits empty optionals', () => {
    const [item] = sanitizeTrayRecents([{
      name: '  Alpha  ',
      path: ' C:\\Apps\\Alpha.exe ',
      iconPath: '   ',
      arguments: '',
      cwd: '',
      isAdmin: 1,
    }]);
    expect(item).toEqual({ name: 'Alpha', path: 'C:\\Apps\\Alpha.exe', isAdmin: true });
  });

  it('truncates names and caps the list', () => {
    const many = Array.from({ length: 15 }, (_, i) => ({
      name: `n${i}`,
      path: `C:\\Apps\\${i}.exe`,
    }));
    const cleaned = sanitizeTrayRecents(many);
    expect(cleaned).toHaveLength(TRAY_RECENTS_LIMIT);

    const [long] = sanitizeTrayRecents([{ name: 'x'.repeat(120), path: 'C:\\a.exe' }]);
    expect(long.name).toHaveLength(80);
  });
});

describe('pushRecentItem', () => {
  const item = (p: string): TrayRecentItem => ({ name: p, path: p });

  it('puts the new launch first, deduped by path and capped', () => {
    const base = Array.from({ length: 10 }, (_, i) => item(`c:\\${i}.exe`));
    const next = pushRecentItem(base, item('c:\\new.exe'));
    expect(next[0].path).toBe('c:\\new.exe');
    expect(next).toHaveLength(10);
    expect(next.some((entry) => entry.path === 'c:\\9.exe')).toBe(false);
  });

  it('replaces an existing entry instead of duplicating it', () => {
    const base = [item('c:\\a.exe'), item('c:\\b.exe')];
    const next = pushRecentItem(base, item('c:\\a.exe'));
    expect(next).toHaveLength(2);
    expect(next[0].path).toBe('c:\\a.exe');
  });
});

describe('recentsKey', () => {
  it('is stable for equal lists and distinct otherwise', () => {
    const a: TrayRecentItem[] = [{ name: 'x', path: 'c:\\x.exe' }];
    expect(recentsKey(a)).toBe(recentsKey([{ name: 'x', path: 'c:\\x.exe' }]));
    expect(recentsKey(a)).not.toBe(recentsKey([]));
  });
});

describe('icon source shapes', () => {
  it('classifies data URLs', () => {
    expect(isDataIcon('data:image/png;base64,aaaa')).toBe(true);
    expect(isDataIcon('data:text/plain,aa')).toBe(false);
    expect(isDataIcon('C:\\icons\\a.png')).toBe(false);
  });

  it('requires an absolute path for disk icons', () => {
    // Absolute on both platforms; CI runs on ubuntu.
    expect(isDiskIconCandidate(path.join(path.sep, 'icons', 'a.png'))).toBe(true);
    expect(isDiskIconCandidate('icons/a.png')).toBe(false);
  });

  it('resolves local-resource URLs to host separators', () => {
    const resolved = resolveLocalResourceIcon('local-resource:///C:/icons/a.png');
    expect(resolved?.filePath).toBe(path.join('C:', 'icons', 'a.png'));
    expect(resolved?.cacheKey).toBe(resolved?.filePath);
  });

  it('percent-decodes the path and keeps the query for cache busting', () => {
    const resolved = resolveLocalResourceIcon('local-resource:///C:/My%20Icons/a.png?v=2');
    expect(resolved?.filePath).toBe(path.join('C:', 'My Icons', 'a.png'));
    expect(resolved?.cacheKey).toBe(`${resolved?.filePath}?v=2`);
  });

  it('rejects broken percent-encoding instead of guessing a path', () => {
    expect(resolveLocalResourceIcon('local-resource:///C:/%E0%A4%A')).toBeNull();
  });
});