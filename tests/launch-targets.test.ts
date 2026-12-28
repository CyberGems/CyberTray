import { describe, expect, it } from 'vitest';
import {
  collectAllowedLaunchTargets,
  collectLibraryTargets,
  filterRecentsToLibrary,
  normalizedLaunchTarget,
} from '../electron/launchTargets';

describe('launch allowlist', () => {
  it('reads the persisted shortcut `path` field (not `target`)', () => {
    const shortcuts = [
      { id: 1, name: 'Editor', path: 'C:\\Program Files\\Editor\\editor.exe' },
      { id: 2, name: 'Docs', path: 'https://example.com/docs' },
      { id: 3, name: 'Broken' },
      { id: 4, name: 'Empty path', path: '   ' },
    ];
    const allowed = collectLibraryTargets(shortcuts);

    expect(allowed.has(normalizedLaunchTarget('C:\\Program Files\\Editor\\editor.exe'))).toBe(true);
    expect(allowed.has(normalizedLaunchTarget('https://EXAMPLE.com/docs'))).toBe(true);
    expect(allowed.size).toBe(2);
  });

  it('accepts a library target that is not among the tray recents and rejects foreign ones', () => {
    const shortcuts = [
      { name: 'Editor', path: 'C:\\Apps\\editor.exe' },
      { name: 'Mail', path: 'mailto:hello@example.com' },
    ];
    const recents = [
      { name: 'Editor', path: 'C:\\Apps\\editor.exe' },
    ];
    const allowed = collectAllowedLaunchTargets(recents, shortcuts);

    expect(allowed.has(normalizedLaunchTarget('C:\\Apps\\editor.exe'))).toBe(true);
    expect(allowed.has(normalizedLaunchTarget('mailto:hello@example.com'))).toBe(true);
    expect(allowed.has(normalizedLaunchTarget('C:\\Windows\\System32\\cmd.exe'))).toBe(false);
  });

  it('filters tray recents against the library and drops tampered entries', () => {
    const shortcuts = [
      { name: 'Editor', path: 'C:\\Apps\\editor.exe' },
      { name: 'Store App', path: 'Contoso.Notes_123!App' },
    ];
    const recents = [
      { name: 'Editor', path: 'c:\\apps\\EDITOR.exe', isAdmin: true },
      { name: 'Evil', path: 'C:\\Windows\\System32\\cmd.exe', isAdmin: true },
      { name: 'Store App', path: 'Contoso.Notes_123!App' },
      { name: 'Empty', path: '' },
    ];
    const filtered = filterRecentsToLibrary(recents, shortcuts);

    expect(filtered.map((item) => item.name)).toEqual(['Editor', 'Store App']);
  });
});
