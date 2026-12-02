import { describe, expect, it } from 'vitest';
import { normalizeLoadedConfig } from './loadedConfig';
import {
  DEFAULT_WATCHER_PROMPT_SECONDS,
  FOLDER_SCHEMA_VERSION,
  LEGACY_WATCHER_PROMPT_SECONDS,
} from './configDefaults';

describe('normalizeLoadedConfig', () => {
  it('rellena los defaults que falten, como el arranque', () => {
    const applied = normalizeLoadedConfig({ theme: 'violet' })!;
    expect(applied.effectiveConfig.theme).toBe('violet');
    expect(applied.effectiveConfig.opacity).toBe(85);
    expect(applied.effectiveConfig.iconSize).toBe(60);
    expect(applied.effectiveConfig.folderSchemaVersion).toBe(FOLDER_SCHEMA_VERSION);
  });

  it('no devuelve nada sin config', () => {
    expect(normalizeLoadedConfig(undefined)).toBeNull();
  });

  it('descarta el PIN en claro y la revisión, y marca que hay que derivar el hash', () => {
    const applied = normalizeLoadedConfig({ vaultPin: '1234', __rev: 7 })!;
    expect('vaultPin' in applied.effectiveConfig).toBe(false);
    expect('__rev' in applied.effectiveConfig).toBe(false);
    expect(applied.legacyPin).toBe('1234');
    expect(applied.needsPinDerivation).toBe(true);
    expect(applied.revision).toBe(7);
  });

  it('no deriva el hash si ya existe', () => {
    const applied = normalizeLoadedConfig({ vaultPin: '1234', vaultPinHash: 'h', vaultPinSalt: 's' })!;
    expect(applied.needsPinDerivation).toBe(false);
  });

  it('migra los defaults heredados una sola vez', () => {
    const applied = normalizeLoadedConfig({ watcherPromptSeconds: LEGACY_WATCHER_PROMPT_SECONDS })!;
    expect(applied.effectiveConfig.watcherPromptSeconds).toBe(DEFAULT_WATCHER_PROMPT_SECONDS);
    expect(applied.needsLegacyDefaults).toBe(true);

    const custom = normalizeLoadedConfig({ watcherPromptSeconds: 20 })!;
    expect(custom.effectiveConfig.watcherPromptSeconds).toBe(20);
    expect(custom.needsLegacyDefaults).toBe(false);
  });

  it('señala el esquema de carpetas viejo para volver a escribirlo', () => {
    const applied = normalizeLoadedConfig({ folderSchemaVersion: 1 })!;
    // Igual que en el arranque: el disco se reescribe con la versión actual,
    // pero la copia en memoria conserva la que trajo el archivo.
    expect(applied.needsSchemaUpgrade).toBe(true);
    expect(normalizeLoadedConfig({})!.needsSchemaUpgrade).toBe(true);
    expect(normalizeLoadedConfig({ folderSchemaVersion: FOLDER_SCHEMA_VERSION })!.needsSchemaUpgrade).toBe(false);
  });

  it('descarta una revisión más vieja que la ya aplicada', () => {
    expect(normalizeLoadedConfig({ __rev: 3 }, 5)).toBeNull();
    expect(normalizeLoadedConfig({ __rev: 5 }, 5)).not.toBeNull();
    // Sin revisión (config de instalaciones antiguas) siempre se aplica.
    expect(normalizeLoadedConfig({}, 5)).not.toBeNull();
  });

  it('normaliza los accesos que trae la importación', () => {
    const applied = normalizeLoadedConfig({
      categoriesList: [{ id: 'dev', name: 'Dev' }],
      shortcutsList: [{ id: 1, name: 'Editor', path: 'C:/Editor.exe', category: 'dev' }],
    })!;
    expect(applied.sanitizedCategories.map(category => category.id)).toContain('dev');
    expect(applied.sanitizedShortcuts).toHaveLength(1);
    expect(applied.sanitizedShortcuts[0].name).toBe('Editor');
    // Sin carpetas guardadas se usan las de fábrica.
    expect(normalizeLoadedConfig({})!.sanitizedCategories.length).toBeGreaterThan(0);
  });
});
