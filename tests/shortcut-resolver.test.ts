import { describe, expect, it } from 'vitest';
import { chooseIconLookupSource, cleanShortcutIconSource } from '../electron/shortcutResolver';

describe('cleanShortcutIconSource', () => {
  it('strips surrounding quotes and the ,0 index .lnk icons carry', () => {
    expect(cleanShortcutIconSource('"C:\\Icons\\app.ico"')).toBe('C:\\Icons\\app.ico');
    expect(cleanShortcutIconSource('C:\\Icons\\app.ico,0')).toBe('C:\\Icons\\app.ico');
    expect(cleanShortcutIconSource('C:\\Icons\\app.ico, -3')).toBe('C:\\Icons\\app.ico');
    expect(cleanShortcutIconSource('  C:\\Icons\\app.ico  ')).toBe('C:\\Icons\\app.ico');
  });

  it('leaves plain paths alone', () => {
    expect(cleanShortcutIconSource('C:\\Icons\\plain.png')).toBe('C:\\Icons\\plain.png');
    expect(cleanShortcutIconSource('')).toBe('');
  });
});

describe('chooseIconLookupSource', () => {
  const existsNone = () => false;
  const base = {
    preferTargetIcon: false,
    iconSourcePath: '',
    iconTargetPath: '',
    resolvedPath: 'C:\\Apps\\app.exe',
    normalized: 'C:\\Shortcuts\\app.lnk',
  };

  it('prefers the shortcut icon, then the target, then the original path', () => {
    expect(chooseIconLookupSource({ ...base, iconSourcePath: 'C:\\Icons\\own.ico', exists: existsNone })).toBe('C:\\Icons\\own.ico');
    expect(chooseIconLookupSource({ ...base, iconTargetPath: 'C:\\Apps\\real.exe', exists: existsNone })).toBe('C:\\Apps\\real.exe');
    expect(chooseIconLookupSource({ ...base, exists: () => true })).toBe('C:\\Apps\\app.exe');
    expect(chooseIconLookupSource({ ...base, exists: existsNone })).toBe('C:\\Shortcuts\\app.lnk');
  });

  it('a .lnk target never counts as the preferred file', () => {
    expect(chooseIconLookupSource({
      ...base,
      preferTargetIcon: true,
      iconSourcePath: 'C:\\Steam\\small.ico',
      resolvedPath: 'C:\\Shortcuts\\packaged.lnk',
      exists: () => true,
    })).toBe('C:\\Steam\\small.ico');
  });

  it('preferTargetIcon jumps the queue only for real files', () => {
    expect(chooseIconLookupSource({
      ...base,
      preferTargetIcon: true,
      iconSourcePath: 'C:\\Steam\\small.ico',
      exists: () => true,
    })).toBe('C:\\Apps\\app.exe');
    // Without a resolvable target file the declared icon still wins.
    expect(chooseIconLookupSource({
      ...base,
      preferTargetIcon: true,
      iconSourcePath: 'C:\\Steam\\small.ico',
      exists: (p) => p === 'C:\\Steam\\small.ico',
    })).toBe('C:\\Steam\\small.ico');
  });
});