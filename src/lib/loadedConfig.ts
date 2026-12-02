import { applyLegacyDefaults, createDefaultConfig, FOLDER_SCHEMA_VERSION } from './configDefaults';
import { getDefaultCategories, normalizeCategoriesList, normalizeShortcutsList } from './appUtils';

export interface AppliedLoadedConfig {
  /** Config lista para el renderer, sin `__rev` ni PIN en claro. */
  effectiveConfig: any;
  sanitizedCategories: any[];
  sanitizedShortcuts: any[];
  /** PIN en claro de una versión antigua; hay que derivarlo antes de descartarlo. */
  legacyPin: string;
  needsPinDerivation: boolean;
  needsSchemaUpgrade: boolean;
  needsLegacyDefaults: boolean;
  revision: number;
}

/**
 * Normaliza una config leída de disco. La usan el arranque y las recargas
 * posteriores (importar, deshacer), de modo que ambas resuelven igual los
 * defaults, las migraciones heredadas, el PIN en claro y las revisiones.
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

  // El PIN de la bóveda solo se guarda hasheado. Si el config viene de una
  // versión antigua (PIN en claro) o no tiene hash pero la bóveda está activa,
  // se deriva fuera de aquí y se descarta el valor en claro.
  const legacyPin = typeof configWithFolderSchema.vaultPin === 'string'
    ? configWithFolderSchema.vaultPin
    : '';
  const needsPinDerivation =
    !configWithFolderSchema.vaultPinHash &&
    (legacyPin.length > 0 || configWithFolderSchema.vaultPinEnabled === true);

  const effectiveConfig: any = { ...legacy.config };
  delete effectiveConfig.vaultPin;
  delete effectiveConfig.__rev;

  const sanitizedCategories = normalizeCategoriesList(loadedConfig.categoriesList || getDefaultCategories());
  const sanitizedShortcuts = normalizeShortcutsList(loadedConfig.shortcutsList || [], sanitizedCategories);

  return {
    effectiveConfig,
    sanitizedCategories,
    sanitizedShortcuts,
    legacyPin,
    needsPinDerivation,
    needsSchemaUpgrade: loadedConfig.folderSchemaVersion !== FOLDER_SCHEMA_VERSION,
    needsLegacyDefaults: legacy.changed,
    revision,
  };
}
