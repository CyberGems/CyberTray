import { describe, expect, it } from 'vitest';
import { computeConfigChangeEffects, hotkeySignature, normalizeBackupSettings } from '../electron/configEffects';
import { createDefaultConfig, type CyberTrayConfig } from '../src/lib/configDefaults';

const config = (overrides: Partial<CyberTrayConfig> = {}): CyberTrayConfig =>
  ({ ...createDefaultConfig(), ...overrides });

describe('normalizeBackupSettings', () => {
  it('treats a missing flag as enabled and keeps valid values', () => {
    const result = normalizeBackupSettings(config({
      autoBackupEnabled: undefined,
      autoBackupHours: 12,
      autoBackupKeep: 5,
      autoBackupPath: 'C:\\Backups\\cybertray',
    }));
    expect(result.autoBackupEnabled).toBe(true);
    expect(result.autoBackupHours).toBe(12);
    expect(result.autoBackupKeep).toBe(5);
    expect(result.autoBackupPath).toBe('C:\\Backups\\cybertray');
  });

  it('falls back to the defaults for invalid values', () => {
    const result = normalizeBackupSettings(config({
      autoBackupEnabled: false,
      autoBackupHours: 13,
      autoBackupKeep: 2,
      autoBackupPath: 'not-a-folder',
    }));
    expect(result.autoBackupEnabled).toBe(false);
    expect(result.autoBackupHours).toBe(24);
    expect(result.autoBackupKeep).toBe(3);
    expect(result.autoBackupPath).toBe('');
  });
});

describe('hotkeySignature', () => {
  it('is stable for the same list and empty for none', () => {
    const list = [{ id: 1, hotkey: 'Ctrl+A', path: 'C:/a.exe', arguments: '', cwd: '', isAdmin: false }];
    expect(hotkeySignature()).toBe(hotkeySignature([]));
    expect(hotkeySignature(list)).toBe(hotkeySignature([...list]));
  });

  it('changes with hotkey, path, arguments, cwd, admin or id', () => {
    const base = [{ id: 1, hotkey: 'Ctrl+A', path: 'C:/a.exe', arguments: '--x', cwd: 'C:', isAdmin: false }];
    const variants = [
      [{ id: 2, hotkey: 'Ctrl+A', path: 'C:/a.exe', arguments: '--x', cwd: 'C:', isAdmin: false }],
      [{ id: 1, hotkey: 'Ctrl+B', path: 'C:/a.exe', arguments: '--x', cwd: 'C:', isAdmin: false }],
      [{ id: 1, hotkey: 'Ctrl+A', path: 'C:/b.exe', arguments: '--x', cwd: 'C:', isAdmin: false }],
      [{ id: 1, hotkey: 'Ctrl+A', path: 'C:/a.exe', arguments: '--y', cwd: 'C:', isAdmin: false }],
      [{ id: 1, hotkey: 'Ctrl+A', path: 'C:/a.exe', arguments: '--x', cwd: 'D:', isAdmin: false }],
      [{ id: 1, hotkey: 'Ctrl+A', path: 'C:/a.exe', arguments: '--x', cwd: 'C:', isAdmin: true }],
    ];
    for (const variant of variants) {
      expect(hotkeySignature(variant)).not.toBe(hotkeySignature(base));
    }
  });

  it('ignores fields that do not affect launching', () => {
    const base = [{ id: 1, hotkey: '', path: 'C:/a.exe' }];
    const renamed = [{ id: 1, hotkey: '', path: 'C:/a.exe', name: 'Otro nombre', category: 'tools', iconPath: 'x.png' }];
    expect(hotkeySignature(renamed)).toBe(hotkeySignature(base));
  });
});

describe('computeConfigChangeEffects', () => {
  it('reports nothing when the configs are equal', () => {
    const base = config({ onboardingDone: true });
    const effects = computeConfigChangeEffects(base, config({ onboardingDone: true }));
    expect(effects).toEqual({
      hotkeysChanged: false, menuChanged: false, hotspotsChanged: false, watcherChanged: false,
      languageChanged: false, schedulePinTip: false,
    });
  });

  it('each trigger fires alone', () => {
    const base = config({ onboardingDone: true });

    expect(computeConfigChangeEffects(base, config({
      onboardingDone: true, shortcutsList: [{ id: 1, hotkey: 'Ctrl+A', path: 'C:/a.exe' }],
    })).hotkeysChanged).toBe(true);

    const languageChange = computeConfigChangeEffects(base, config({ onboardingDone: true, language: 'es' }));
    expect(languageChange.menuChanged).toBe(true);
    // Open watcher prompt and pin tip are refreshed from this flag.
    expect(languageChange.languageChanged).toBe(true);
    expect(languageChange.watcherChanged).toBe(false);
    expect(computeConfigChangeEffects(base, config({ onboardingDone: true, shortcut: 'Alt+G' })).menuChanged).toBe(true);
    expect(computeConfigChangeEffects(base, config({ onboardingDone: true, showTaskbarIcon: true })).menuChanged).toBe(true);
    expect(computeConfigChangeEffects(base, config({ onboardingDone: true, alwaysOnTop: true })).menuChanged).toBe(true);
    expect(computeConfigChangeEffects(base, config({ onboardingDone: true, surfaceTheme: 'light' })).menuChanged).toBe(true);
    expect(computeConfigChangeEffects(base, config({ onboardingDone: true, theme: 'purple' })).menuChanged).toBe(true);

    expect(computeConfigChangeEffects(base, config({ onboardingDone: true, hotspotDelay: 500 })).hotspotsChanged).toBe(true);
    expect(computeConfigChangeEffects(base, config({ onboardingDone: true, hotspotCorners: ['top-left'] })).hotspotsChanged).toBe(true);

    expect(computeConfigChangeEffects(base, config({ onboardingDone: true, watcherEnabled: true })).watcherChanged).toBe(true);
    // Las fuentes del vigilante vienen activas por defecto: se prueba al revés.
    expect(computeConfigChangeEffects(base, config({ onboardingDone: true, watcherWatchDesktop: false })).watcherChanged).toBe(true);
    expect(computeConfigChangeEffects(base, config({ onboardingDone: true, watcherWatchStartMenu: false })).watcherChanged).toBe(true);
    expect(computeConfigChangeEffects(base, config({ onboardingDone: true, watcherWatchStore: false })).watcherChanged).toBe(true);
  });

  it('schedules the pin tip only right after onboarding and unseen', () => {
    expect(computeConfigChangeEffects(config({ onboardingDone: false }), config({ onboardingDone: true })).schedulePinTip).toBe(true);
    expect(computeConfigChangeEffects(config({ onboardingDone: false }), config({ onboardingDone: true, hasSeenTrayPinTip: true })).schedulePinTip).toBe(false);
    expect(computeConfigChangeEffects(config({ onboardingDone: true }), config({ onboardingDone: true })).schedulePinTip).toBe(false);
    expect(computeConfigChangeEffects(config({ onboardingDone: false }), config({ onboardingDone: false })).schedulePinTip).toBe(false);
  });
});