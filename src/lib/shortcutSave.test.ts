import { describe, expect, it } from 'vitest';
import { canSaveShortcut, computeSaveMode, saveShortcut, type ShortcutFormValues } from './shortcutSave';
import { UNCATEGORIZED_ID, type LibraryShortcut } from './appUtils';

const VALUES: ShortcutFormValues = {
  name: 'App',
  path: 'C:/Apps/app.exe',
  iconPath: 'local-resource:///icon.png',
  category: 'tools',
  args: '--flag',
  cwd: 'C:/Apps',
  delay: 0,
  isAdmin: false,
  hotkey: 'Ctrl+Alt+A',
  favorite: false,
  pinToTaskbar: false,
};

const existing = (over: Partial<LibraryShortcut> = {}): LibraryShortcut => ({
  id: 7,
  name: 'Old',
  path: 'C:/Apps/old.exe',
  category: UNCATEGORIZED_ID,
  ...over,
});

describe('computeSaveMode / canSaveShortcut', () => {
  it('editing wins and one draft is a single add', () => {
    expect(computeSaveMode(true, 0)).toBe('edit');
    expect(computeSaveMode(true, 3)).toBe('edit');
    expect(computeSaveMode(false, 2)).toBe('batch');
    expect(computeSaveMode(false, 1)).toBe('add');
    expect(computeSaveMode(false, 0)).toBe('add');
  });

  it('a save needs name and path unless it is a batch of drafts', () => {
    expect(canSaveShortcut('add', VALUES, 0)).toBe(true);
    expect(canSaveShortcut('add', { ...VALUES, name: '  ' }, 0)).toBe(false);
    expect(canSaveShortcut('add', { ...VALUES, path: '' }, 0)).toBe(false);
    expect(canSaveShortcut('edit', VALUES, 0)).toBe(true);
    expect(canSaveShortcut('batch', { ...VALUES, name: '' }, 2)).toBe(true);
    expect(canSaveShortcut('batch', VALUES, 0)).toBe(false);
  });
});

describe('saveShortcut (edit)', () => {
  it('updates the edited entry and pins or unpins it on the taskbar', () => {
    const base = existing();
    const result = saveShortcut({ mode: 'edit', values: VALUES, existing: [base], editedId: 7, now: 100 });
    expect(result.shortcuts[0]).toMatchObject({
      id: 7, name: 'App', path: 'C:/Apps/app.exe', category: 'tools',
      arguments: '--flag', cwd: 'C:/Apps', hotkey: 'Ctrl+Alt+A', isFavorite: false,
    });
    expect(result.taskbar).toEqual({ addIds: [], removeIds: [7] });

    const pinned = saveShortcut({
      mode: 'edit', values: { ...VALUES, pinToTaskbar: true }, existing: [base], editedId: 7, now: 100,
    });
    expect(pinned.taskbar).toEqual({ addIds: [7], removeIds: [] });
  });

  it('leaves other entries untouched', () => {
    const other = existing({ id: 8, name: 'Other' });
    const result = saveShortcut({ mode: 'edit', values: VALUES, existing: [other], editedId: 7, now: 1 });
    expect(result.shortcuts[0]).toBe(other);
  });
});

describe('saveShortcut (single add)', () => {
  it('appends with the passed timestamp and the taskbar decision', () => {
    const result = saveShortcut({ mode: 'add', values: VALUES, existing: [], now: 42 });
    expect(result.shortcuts).toHaveLength(1);
    expect(result.shortcuts[0]).toMatchObject({
      id: 42, name: 'App', path: 'C:/Apps/app.exe', category: 'tools',
      arguments: '--flag', cwd: 'C:/Apps', hotkey: 'Ctrl+Alt+A', usageCount: 0, addedTimestamp: 42,
    });
    expect(result.taskbar).toEqual({ addIds: [], removeIds: [] });

    const pinned = saveShortcut({ mode: 'add', values: { ...VALUES, pinToTaskbar: true }, existing: [], now: 42 });
    expect(pinned.taskbar).toEqual({ addIds: [42], removeIds: [] });
  });
});

describe('saveShortcut (batch)', () => {
  const drafts = [
    { name: 'One', path: 'C:/Apps/one.exe' },
    { name: 'Two', path: 'C:/Apps/two.exe' },
  ];

  it('appends the drafts and counts them for the taskbar when pinned', () => {
    const result = saveShortcut({
      mode: 'batch', values: { ...VALUES, pinToTaskbar: true }, existing: [], drafts, now: 10,
    });
    expect(result.shortcuts).toHaveLength(2);
    expect(result.shortcuts[0]).toMatchObject({ id: 10, name: 'One', arguments: '', hotkey: '', addedTimestamp: 10 });
    expect(result.shortcuts[1].id).toBe(11);
    expect(result.taskbar.addIds).toEqual([10, 11]);
  });

  it('reuses an existing match by path identity and relocates it', () => {
    const base = existing({ path: 'C:/Apps/one.exe', category: UNCATEGORIZED_ID });
    const result = saveShortcut({
      mode: 'batch', values: VALUES, existing: [base], drafts: [{ name: 'Ignored', path: 'C:/Apps/one.exe' }], now: 5,
    });
    expect(result.shortcuts).toHaveLength(1);
    expect(result.shortcuts[0]).toMatchObject({ id: 7, category: 'tools' });
    expect(result.taskbar).toEqual({ addIds: [], removeIds: [] });
  });

  it('marks favorites without duplicating and leaves exact duplicates alone', () => {
    const base = existing({ path: 'C:/Apps/one.exe', category: 'tools' });
    const result = saveShortcut({
      mode: 'batch', values: { ...VALUES, favorite: true }, existing: [base],
      drafts: [{ name: 'x', path: 'C:/Apps/one.exe' }], now: 5,
    });
    expect(result.shortcuts).toHaveLength(1);
    expect(result.shortcuts[0].isFavorite).toBe(true);
  });

  it('does not mutate the input list', () => {
    const list = [existing()];
    saveShortcut({ mode: 'batch', values: VALUES, existing: list, drafts, now: 1 });
    expect(list).toHaveLength(1);
  });
});