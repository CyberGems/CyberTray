import { describe, expect, it } from 'vitest';
import { dropTargetCategory, ingestDroppedFiles, resolveDropOutcome, type ResolvedDrop } from './dropIngest';
import { UNCATEGORIZED_ID, type LibraryShortcut } from './appUtils';

const drop = (over: Partial<ResolvedDrop> = {}): ResolvedDrop => ({
  path: 'C:/Apps/app.exe',
  name: 'App',
  ...over,
});

const existing = (over: Partial<LibraryShortcut> = {}): LibraryShortcut => ({
  id: 1,
  name: 'Old',
  path: 'C:/Apps/old.exe',
  category: UNCATEGORIZED_ID,
  ...over,
});

describe('ingestDroppedFiles', () => {
  it('appends new shortcuts with the drop timestamp and defaults', () => {
    const result = ingestDroppedFiles({
      resolved: [drop(), drop({ path: 'C:/Apps/two.exe', name: 'Two' })],
      existing: [],
      targetCategory: 'tools',
      now: 1000,
    });
    expect(result.added).toBe(2);
    expect(result.updated).toBe(0);
    expect(result.duplicates).toBe(0);
    expect(result.shortcuts).toHaveLength(2);
    expect(result.shortcuts[0]).toMatchObject({
      id: 1000, name: 'App', path: 'C:/Apps/app.exe', category: 'tools',
      iconPath: '', isAdmin: false, delay: 0, arguments: '', cwd: '', usageCount: 0, addedTimestamp: 1000,
    });
    expect(result.shortcuts[1].id).toBe(1001);
    expect(result.shortcuts[0]).not.toHaveProperty('isFavorite');
  });

  it('marks favorites when the drop asks for it', () => {
    const result = ingestDroppedFiles({
      resolved: [drop()],
      existing: [],
      targetCategory: UNCATEGORIZED_ID,
      markFavorite: true,
      now: 5,
    });
    expect(result.shortcuts[0].isFavorite).toBe(true);
  });

  it('treats an exact duplicate as a no-op', () => {
    const base = existing({ path: 'C:/Apps/app.exe', name: 'App', category: 'tools' });
    const result = ingestDroppedFiles({
      resolved: [drop({ name: 'Different label' })],
      existing: [base],
      targetCategory: 'tools',
      now: 9,
    });
    expect(result.duplicates).toBe(1);
    expect(result.added).toBe(0);
    expect(result.shortcuts).toEqual([base]);
  });

  it('keeps two arguments of the same executable distinct', () => {
    const base = existing({ path: 'C:/Apps/app.exe', arguments: '--mod' });
    const result = ingestDroppedFiles({
      resolved: [drop({ arguments: '' })],
      existing: [base],
      targetCategory: UNCATEGORIZED_ID,
      now: 9,
    });
    expect(result.added).toBe(1);
    expect(result.shortcuts).toHaveLength(2);
  });

  it('matches identity case-insensitively', () => {
    const base = existing({ path: 'C:/Apps/App.EXE', category: 'tools' });
    const result = ingestDroppedFiles({
      resolved: [drop({ path: 'c:/apps/app.exe' })],
      existing: [base],
      targetCategory: 'tools',
      now: 9,
    });
    expect(result.duplicates).toBe(1);
  });

  it('relocates an existing match to the target category', () => {
    const base = existing({ path: 'C:/Apps/app.exe', category: UNCATEGORIZED_ID });
    const result = ingestDroppedFiles({
      resolved: [drop()],
      existing: [base],
      targetCategory: 'games',
      now: 9,
    });
    expect(result.updated).toBe(1);
    expect(result.shortcuts[0]).toMatchObject({ category: 'games', id: 1, name: 'Old' });
  });

  it('favorites an existing match without duplicating it', () => {
    const base = existing({ path: 'C:/Apps/app.exe', category: 'tools' });
    const result = ingestDroppedFiles({
      resolved: [drop()],
      existing: [base],
      targetCategory: 'tools',
      markFavorite: true,
      now: 9,
    });
    expect(result.updated).toBe(1);
    expect(result.shortcuts[0].isFavorite).toBe(true);
    expect(result.shortcuts).toHaveLength(1);
  });

  it('does not touch the input list', () => {
    const list = [existing()];
    ingestDroppedFiles({ resolved: [drop()], existing: list, targetCategory: 'tools', now: 1 });
    expect(list).toHaveLength(1);
  });
});

describe('resolveDropOutcome', () => {
  it('prioritizes added, then updated, duplicates and resolve failures', () => {
    expect(resolveDropOutcome({ added: 1, updated: 1, duplicates: 1, resolveFailures: 1 })).toBe('added');
    expect(resolveDropOutcome({ added: 0, updated: 2, duplicates: 1, resolveFailures: 1 })).toBe('updated');
    expect(resolveDropOutcome({ added: 0, updated: 0, duplicates: 3, resolveFailures: 1 })).toBe('duplicates');
    expect(resolveDropOutcome({ added: 0, updated: 0, duplicates: 0, resolveFailures: 2 })).toBe('resolve-error');
    expect(resolveDropOutcome({ added: 0, updated: 0, duplicates: 0, resolveFailures: 0 })).toBeNull();
  });
});

describe('dropTargetCategory', () => {
  it('sends the views to the uncategorized tray and keeps real folders', () => {
    expect(dropTargetCategory('all')).toBe(UNCATEGORIZED_ID);
    expect(dropTargetCategory('favorites')).toBe(UNCATEGORIZED_ID);
    expect(dropTargetCategory('tools')).toBe('tools');
  });
});