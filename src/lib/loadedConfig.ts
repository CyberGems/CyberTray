import { normalizeAccentTint } from './accentTints';
import { applyLegacyDefaults, createDefaultConfig, FOLDER_SCHEMA_VERSION } from './configDefaults';
import { getDefaultCategories, normalizeCategoriesList, normalizeShortcutsList } from './appUtils';

export interface AppliedLoadedConfig {
  /** Config lista para el renderer, sin `__rev`. */
  effectiveConfig: any;
  sanitizedCategories: any[];
  sanitizedShortcuts: any[];
  needsSchemaUpgrade: boolean;
  needsLegacyDefaults: boolean;
  revision: number;
}

/**
 * Normaliza una config leída de disco. La usan el arranque y las recargas
 * posteriores (importar, deshacer), de modo que ambas resuelven igual los
 * defaults, las migraciones heredadas y las revisiones.
 *
 * Devuelve null si la revisión es más vieja que la ya aplicada, para que una
 * escritura lenta no pise un estado más nuevo.
 */
export function normalizeLoadedConfig(loadedConfig: any, appliedRevision = 0): AppliedLoadedConfig | null {
  if (!loadedConfig) return null;

  const revision = typeof loadedConfig.__rev === 'number' ? loadedConfig.__rev : 0;
  if (revision && revision < appliedRevision) return null;

  const resolvedAutoUpdate = typeof loadedConfig.autoUpdate === 'boolean'
    ? loadedConfig.autoUpdate
    : loadedConfig.autoCheckUpdates !== false;
  const configWithFolderSchema = {
    ...createDefaultConfig(),
    ...loadedConfig,
    folderSchemaVersion: loadedConfig.folderSchemaVersion || FOLDER_SCHEMA_VERSION,
    autoUpdate: resolvedAutoUpdate,
  };
  // Defaults que cambiaron después de publicarse (p. ej. los 10 s del aviso):
  // el config guardado conserva los viejos y hay que migrarlos.
  const legacy = applyLegacyDefaults(configWithFolderSchema);

  const effectiveConfig: any = { ...legacy.config, theme: normalizeAccentTint(legacy.config.theme) };
  delete effectiveConfig.vaultPin;
  delete effectiveConfig.__rev;

  const sanitizedCategories = normalizeCategoriesList(loadedConfig.categoriesList || getDefaultCategories());
  const sanitizedShortcuts = normalizeShortcutsList(loadedConfig.shortcutsList || [], sanitizedCategories);

  return {
    effectiveConfig,
    sanitizedCategories,
    sanitizedShortcuts,
    needsSchemaUpgrade: loadedConfig.folderSchemaVersion !== FOLDER_SCHEMA_VERSION,
    needsLegacyDefaults: legacy.changed,
    revision,
  };
}
