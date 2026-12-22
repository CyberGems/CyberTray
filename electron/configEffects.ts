/**
 * Pure decisions of the config save path: the backup-settings normalization,
 * the per-shortcut hotkey signature used to detect re-registration-worthy
 * changes, and the side-effect triggers computed from a previous/next config
 * pair. The orchestration (disk write, broadcast, tray, watcher, pin tip)
 * stays in main.ts. Unit-tested in tests/config-effects.test.ts.
 */
import { normalizeBackupFolder, parseBackupHours, parseBackupKeep } from '../src/lib/backup';
import type { CyberTrayConfig } from '../src/lib/configDefaults';
import { isPinTipOnboardingCompleted } from './trayPinTip';

export interface NormalizedBackupSettings {
  autoBackupEnabled: boolean;
  autoBackupHours: number;
  autoBackupKeep: number;
  autoBackupPath: string;
}

/**
 * Los ajustes de respaldo se normalizan al guardar: así el archivo nunca
 * contiene una frecuencia o una cantidad de copias fuera de las permitidas.
 */
export function normalizeBackupSettings(config: CyberTrayConfig): NormalizedBackupSettings {
  return {
    autoBackupEnabled: config.autoBackupEnabled !== false,
    autoBackupHours: parseBackupHours(config.autoBackupHours),
    autoBackupKeep: parseBackupKeep(config.autoBackupKeep),
    autoBackupPath: normalizeBackupFolder(config.autoBackupPath),
  };
}

interface HotkeySignatureItem {
  id?: number;
  hotkey?: string;
  path?: string;
  arguments?: string;
  cwd?: string;
  isAdmin?: boolean;
}

/**
 * Firma de la lista de accesos para detectar cambios que obligan a
 * re-registrar los atajos por acceso (hotkey, destino, argumentos, cwd o
 * admin). Todo lo demás (nombre, icono, categoría) no los afecta.
 */
export function hotkeySignature(list?: HotkeySignatureItem[]): string {
  return JSON.stringify((list || []).map((s) => `${s?.id ?? ''}:${s?.hotkey || ''}:${s?.path || ''}:${s?.arguments || ''}:${s?.cwd || ''}:${s?.isAdmin ? 1 : 0}`));
}

export interface ConfigChangeEffects {
  /** Algún atajo (o su destino) cambió: re-registrar shortcutRegistry. */
  hotkeysChanged: boolean;
    /** Cambió lo que pinta la bandeja: reconstruir el menú de tray. */
    menuChanged: boolean;
  /** Cambió el sondeo de esquinas: reiniciarlo. */
  hotspotsChanged: boolean;
  /** Cambió lo que afecta al vigilante: reconfigurarlo. */
  watcherChanged: boolean;
  /** Cambió el idioma: refrescar los textos de las ventanas ya abiertas. */
  languageChanged: boolean;
  /** Se completó el onboarding sin haber visto el pin tip: programarlo. */
  schedulePinTip: boolean;
}

/**
 * Compara un par previous/next y dice qué efectos secundarios del guardado
 * tocan. Es puro: main.ts decide cuándo ejecutarlos.
 */
export function computeConfigChangeEffects(previous: CyberTrayConfig, next: CyberTrayConfig): ConfigChangeEffects {
  return {
    hotkeysChanged: hotkeySignature(previous.shortcutsList) !== hotkeySignature(next.shortcutsList),
    menuChanged:
      previous.language !== next.language ||
      previous.surfaceTheme !== next.surfaceTheme ||
      previous.theme !== next.theme ||
      previous.shortcut !== next.shortcut ||
      previous.showTaskbarIcon !== next.showTaskbarIcon ||
      previous.alwaysOnTop !== next.alwaysOnTop,
    hotspotsChanged:
      previous.hotspotDelay !== next.hotspotDelay ||
      JSON.stringify(previous.hotspotCorners) !== JSON.stringify(next.hotspotCorners),
    languageChanged: previous.language !== next.language,
    watcherChanged:
      previous.watcherEnabled !== next.watcherEnabled ||
      previous.watcherWatchDesktop !== next.watcherWatchDesktop ||
      previous.watcherWatchStartMenu !== next.watcherWatchStartMenu ||
      previous.watcherWatchStore !== next.watcherWatchStore,
    schedulePinTip:
      !isPinTipOnboardingCompleted(previous) &&
      isPinTipOnboardingCompleted(next) &&
      !next.hasSeenTrayPinTip,
  };
}