import { createGitHubStarAction } from './github-star';
import { app, BrowserWindow, shell, Tray, globalShortcut, screen, nativeImage, dialog, protocol, powerMonitor } from 'electron';

import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { initUpdater } from './updater';
import { createDefaultConfig, normalizeSurfaceTheme, sanitizeConfig, type CyberTrayConfig } from '../src/lib/configDefaults';
import { accentTintColor, brandPaletteForSurface, normalizeAccentTint } from '../src/lib/accentTints';
import { createImportPipeline, normalizeImportSources } from './importPipeline';
import { createShortcutRegistry } from './shortcutRegistry';
import {
  pushRecentItem,
  recentsKey,
  sanitizeTrayRecents,
  type TrayRecentItem,
} from './trayRecents';
import { activateStoreApp, isStoreAppUserModelId, resolveStoreAppLauncher } from './store-app-launch';
import { formatTrayTooltip } from './tray-tooltip';
import { collectAllowedLaunchTargets, filterRecentsToLibrary, normalizedLaunchTarget } from './launchTargets';
import {
  fetchVramInfoInBackground,
} from './systemTelemetry';
import { UNCATEGORIZED_ID, type CyberFolder } from '../src/lib/appUtils';
import { protocolScheme } from '../src/lib/shortcutPath';
import { createBackupService } from './backups';
import { createTrayMenuWindow } from './trayMenuWindow';
import { createShortcutResolver } from './shortcutResolver';
import { createWatcherPromptWindow } from './watcherPromptWindow';
import { createTrayPinTipWindow } from './trayPinTipWindow';
import { createShelfPlacement } from './shelfPlacement';
import { createShelfInteraction } from './shelfInteraction';
import { createShelfWindow } from './shelfWindow';
import { computeConfigChangeEffects, normalizeBackupSettings } from './configEffects';
import {
  createIconPipeline,
  type StoredShortcut,
} from './iconPipeline';
import type { IpcContext, LibraryCandidate } from './ipc/context';
import { createIpcRegistrar } from './ipc/senderGuard';
import { registerBackupIpc } from './ipc/backup';
import { registerDialogsIpc } from './ipc/dialogs';
import { registerFilesIpc } from './ipc/files';
import { registerImportIpc } from './ipc/import';
import { registerNotificationsIpc } from './ipc/notifications';
import { registerTelemetryIpc } from './ipc/telemetry';
import { registerWatcherIpc } from './ipc/watcher';
import { registerTrayIpc } from './ipc/tray';
import { registerWindowIpc } from './ipc/window';
import { registerConfigIpc } from './ipc/configIpc';
import { normalizeBackupFolder, parseBackupHours, parseBackupKeep } from '../src/lib/backup';
import { refreshDesktopWatcher, markWatcherItemsHandled, stopDesktopWatcher } from './desktop-watcher';
import {
  initNotificationStore,
  pushNotificationMessage,
} from './notification-store';
import type { NotificationTextPart } from '../src/lib/notificationCenter';

// Versiones asíncronas: nunca usar execSync en el proceso main, bloquea el
// tray, la ventana y todo el IPC mientras el hijo de PowerShell corre.
const starRepository = createGitHubStarAction(() => shell.openExternal('https://github.com/CyberGems/CyberTray'));

// Registrar el protocolo antes de que la app esté lista
protocol.registerSchemesAsPrivileged([
  { scheme: 'local-resource', privileges: { secure: true, supportFetchAPI: true } }
]);

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Security warnings stay enabled in every build: hiding them would mask
// renderer misconfiguration (CSP, navigation, sandbox) in production too.

// Forzar nombre único para userData
app.setName('CyberTray');

// Aislar perfil de datos para capturas/demos automatizadas con Playwright
const PORTABLE_EXECUTABLE_FILE = process.env.PORTABLE_EXECUTABLE_FILE || '';
if (process.env.CYBERTRAY_USER_DATA_DIR) {
  const mediaUserDataPath = path.resolve(process.env.CYBERTRAY_USER_DATA_DIR);
  try {
    fs.mkdirSync(mediaUserDataPath, { recursive: true });
  } catch (err) {
    console.error('[MEDIA] Failed to create media data directory:', err);
  }
  app.setPath('userData', mediaUserDataPath);
  app.setName('CyberTray Media');
} else if (process.env.PORTABLE_EXECUTABLE_DIR) {
  const portableUserDataPath = path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'data');
  try {
    fs.mkdirSync(portableUserDataPath, { recursive: true });
  } catch (err) {
    console.error('[PORTABLE] Failed to create portable data directory:', err);
  }
  app.setPath('userData', portableUserDataPath);
}

const START_MINIMIZED_ARG = '--start-minimized';

function applyAutoLaunchSettings(enabled: boolean) {
  app.setLoginItemSettings({
    openAtLogin: enabled,
    // In portable mode getPath('exe') points at the copy extracted into %TEMP%;
    // the real executable the user launched is PORTABLE_EXECUTABLE_FILE.
    path: PORTABLE_EXECUTABLE_FILE || app.getPath('exe'),
    args: enabled ? [START_MINIMIZED_ARG] : [],
  });
}

function shouldStartHiddenThisSession(): boolean {
  if (process.argv.includes(START_MINIMIZED_ARG)) return true;
  try {
    if (app.getLoginItemSettings().wasOpenedAtLogin) return true;
  } catch { /* ignore */ }
  return false;
}

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (shelfWindow) {
      showShelf();
    }
  });
}

let shelfWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let isDragActive = false;
// Alt is tracked from the input events because Alt+F4 (the quit gesture) and the
// X (which only hides the shelf) both arrive as the same native close.
let isDialogOpen = false;
// Atajo global registrado actualmente (en formato de Electron).
let currentGlobalShortcut: string | null = null;

// Motivos por los que el renderer pide no ocultar el panel al perder el foco.
// Se guardan por nombre (no un booleano) para que dos operaciones simultáneas
// no se pisen al liberar la retención la primera de ellas.
const shelfHoldReasons = new Set<string>();

function isShelfHeld(): boolean {
  return shelfHoldReasons.size > 0;
}

// ── CONFIGURACIÓN PREDETERMINADA ──
// Los valores por defecto viven en src/lib/configDefaults.ts, compartidos con
// el renderer para que main y UI nunca discrepen.

let config: CyberTrayConfig = createDefaultConfig();
// Contador monótono de cambios de configuración: permite al renderer ignorar
// recargas obsoletas en lugar de volver a un estado anterior.
let configRevision = 0;
const CONFIG_FILE = path.join(app.getPath('userData'), 'cyber-tray-config.json');
const IMPORT_BACKUP_FILE = `${CONFIG_FILE}.before-import-backup`;
const BACKUPS_DIR = path.join(app.getPath('userData'), 'backups');

// La resolución de iconos vive en iconPipeline (Electron inyectado por contexto).
const iconPipeline = createIconPipeline({
  getPath: (name) => app.getPath(name),
  getFileIcon: (targetPath, options) => app.getFileIcon(targetPath, options),
  readShortcutLink: (linkPath) => shell.readShortcutLink(linkPath),
  createImageFromBuffer: (buffer) => nativeImage.createFromBuffer(buffer),
  createImageFromDataURL: (dataUrl) => nativeImage.createFromDataURL(dataUrl),
  createImageFromPath: (filePath) => nativeImage.createFromPath(filePath),
  getConfig: () => config,
  saveConfig,
  configFile: CONFIG_FILE,
});

const {
  loadRecentIcon,
  persistShortcutIconsInPlace,
  embedIconsInBackupPayload,
  iconKeyForPath,
  persistPngBuffer,

  resolvePackagedAppLogos,
  packagedIdentityFromLnk,
  prefetchImportIcons,
  getGenericShortcutIconHashes,
  getIconsDir,
  migrateConfigIconsToDisk,
  migrateGenericUrlIcons,
} = iconPipeline;

// La resolución de accesos vive en shortcutResolver (Electron inyectado).
const shortcutResolver = createShortcutResolver({
  readShortcutLink: (linkPath) => shell.readShortcutLink(linkPath),
  getFileIcon: (targetPath, options) => app.getFileIcon(targetPath, options),
  createImageFromBuffer: (buffer) => nativeImage.createFromBuffer(buffer),
  createImageFromPath: (filePath) => nativeImage.createFromPath(filePath),
  icons: iconPipeline,
});
const { resolveFullFileInfo, refreshShortcutIcon } = shortcutResolver;

// La colocación del estante vive en shelfPlacement (consultas a `screen` y
// caché de displays; la ventana y la config entran por contexto).
const shelfPlacement = createShelfPlacement({
  getShelfWindow: () => shelfWindow,
  getConfig: () => config,
});
const { getTargetDisplay, applyOverlayBounds, alignWindows, updateCachedDisplays } = shelfPlacement;

// La interacción del estante (visibilidad, click-through y hotspots) vive en
// shelfInteraction; la ventana, los flags de poder y el hold siguen en main.ts.
const shelfInteraction = createShelfInteraction({
  getShelfWindow: () => shelfWindow,
  getConfig: () => config,
  getTargetDisplay,
  applyOverlayBounds,
  createWindows: () => createWindows(),
  isDragActive: () => isDragActive,
  isDialogOpen: () => isDialogOpen,
  isShelfHeld,
  getScreenLocked: () => screenLocked,
  isSystemSuspended: () => systemSuspended,
  getCachedDisplays: shelfPlacement.getCachedDisplays,
});
const {
  showShelf,
  hideShelf,
  toggleShelf,
  startHotspotPolling,
  stopHotspotPolling,
  resetHotspotGesture,
  isShelfCurrentlyOpen,
  getShelfOpen,
  onShelfBlur,
} = shelfInteraction;

// La ventana del estante la construye shelfWindow; su comportamiento vive en
// shelfInteraction y el estado de salida en main.ts.
const shelfWindowManager = createShelfWindow({
  setShelfWindow: (win) => { shelfWindow = win; },
  getConfig: () => config,
  getTargetDisplay,
  applyOverlayBounds,
  getAppIcon,
  shouldStartHiddenThisSession,
  showShelf,
  hideShelf,
  getShelfOpen,
  onShelfBlur,
  isQuitting: () => isQuitting,
  markQuitting: () => { isQuitting = true; },
  requestQuit: () => { isQuitting = true; app.quit(); },
});
const { createWindows } = shelfWindowManager;

// El menú de bandeja vive en trayMenuWindow (estado y ciclo de vida propios).
const trayMenuWindow = createTrayMenuWindow({
  getTray: () => tray,
  isQuitting: () => isQuitting,
  getRecents: () => trayRecents,
  isShelfOpen: isShelfCurrentlyOpen,
  getLanguage: () => config.language,
  getSurfaceTheme: () => config.surfaceTheme,
  getTheme: () => config.theme,
  getShortcut: () => config.shortcut,
  getAppVersion: () => app.getVersion(),
  loadRecentIcon,
  getShowSuiteRecommendations: () => config.showSuiteRecommendations !== false,
});

// El aviso del vigilante y el pin tip de la bandeja viven en sus propios
// módulos de ventana; solo comparten la config viva de main.ts.
const watcherPromptWindow = createWatcherPromptWindow({ getConfig: () => config });
const trayPinTipWindow = createTrayPinTipWindow({
  getConfig: () => config,
  getTrayBounds: () => (tray && !tray.isDestroyed() ? tray.getBounds() : null),
});

const showWatcherPrompt = watcherPromptWindow.show;
const hideWatcherPrompt = watcherPromptWindow.hide;
const scheduleTrayPinTip = trayPinTipWindow.schedule;

// Test-only hook (website captures and desktop e2e): the custom tray menu opens
// on a tray right-click, which Playwright cannot drive from outside the app.
// Under an explicit env flag this exposes the same show paths, so captures and
// assertions exercise pixels and computed styles the running app produced
// instead of a staged mock.
if (process.env.CYBERTRAY_SHOTS_HOOK === '1') {
  let watcherSampleSeq = 0;
  (globalThis as unknown as {
    __cybertrayShots?: {
      showTrayMenu: () => void;
      revealTrayMenu: () => void;
      showShelf: () => void;
      showTrayPinTip: () => void;
      hideTrayPinTip: () => void;
      showWatcherPrompt: () => void;
      hideWatcherPrompt: () => void;
      expectedAuxiliaryTheme: () => {
        surfaceTheme: string;
        theme: string;
        accent: string;
        brandPalette: ReturnType<typeof brandPaletteForSurface>;
      };
    };
  }).__cybertrayShots = {
    showTrayMenu: () => { trayMenuWindow.showCustomTrayMenu(undefined); },
    // Same call the ready handshake makes: a second push rescues captures
    // whose tray-menu-show event raced the renderer load.
    revealTrayMenu: () => { trayMenuWindow.revealTrayMenuWin(); },
    showShelf: () => { showShelf(); },
    showTrayPinTip: () => { trayPinTipWindow.show(); },
    hideTrayPinTip: () => { trayPinTipWindow.hide(); },
    showWatcherPrompt: () => {
      watcherSampleSeq += 1;
      const stamp = `${Date.now()}-${watcherSampleSeq}`;
      watcherPromptWindow.show([
        {
          key: `shots-watcher-${stamp}-a`,
          sourceId: 'watch:desktop:user',
          sourcePath: 'C:\\Users\\Public\\Desktop',
          name: 'Desktop note',
          path: 'C:\\Users\\Public\\Desktop\\note.txt',
          targetCategory: 'uncategorized',
          exists: true,
        },
        {
          key: `shots-watcher-${stamp}-b`,
          sourceId: 'watch:store',
          sourcePath: '',
          name: 'Store app',
          path: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App',
          targetCategory: 'uncategorized',
          exists: true,
        },
      ]);
    },
    hideWatcherPrompt: () => { hideWatcherPrompt(); },
    expectedAuxiliaryTheme: () => {
      const surfaceTheme = normalizeSurfaceTheme(config.surfaceTheme);
      const theme = normalizeAccentTint(config.theme);
      return {
        surfaceTheme,
        theme,
        accent: accentTintColor(theme, surfaceTheme),
        brandPalette: brandPaletteForSurface(theme, surfaceTheme),
      };
    },
  };
}

let trayRecents: TrayRecentItem[] = [];
let lastTrayRecentsKey = '';
function setTrayRecents(items: unknown[]): void {
  // The payload is sanitized (pure) and then filtered against the library:
  // a compromised renderer cannot register an arbitrary executable as recent.
  const sanitized = sanitizeTrayRecents(items);
  const next = filterRecentsToLibrary(sanitized, config.shortcutsList);
  const key = recentsKey(next);
  if (key === lastTrayRecentsKey) return;
  lastTrayRecentsKey = key;
  trayRecents = next;
  rebuildTrayMenu();
}

function runPowerShellEncoded(command: string): Promise<void> {
  const encoded = Buffer.from(command, 'utf16le').toString('base64');
  return new Promise((resolve, reject) => {
    execFile('powershell.exe', ['-NoProfile', '-EncodedCommand', encoded], { windowsHide: true }, (error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

async function launchAppInternal(
  appPath: string,
  isAdmin?: boolean,
  args?: string,
  cwd?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const target = String(appPath || '').trim();
    if (!target) {
      return { success: false, error: 'Empty target' };
    }

    // Las URL se entregan al manejador del sistema: `openPath` espera una ruta
    // de archivo y falla con `steam://`, `mailto:` o `ms-settings:`. El
    // protocolo `file:` sí es una ruta, así que sigue su curso normal.
    const scheme = protocolScheme(target);
    if (scheme && scheme !== 'file') {
      await shell.openExternal(target);
      return { success: true };
    }

    const hasArgs = typeof args === 'string' && args.trim().length > 0;
    if (process.platform === 'win32' && isStoreAppUserModelId(target)) {
      if (isAdmin) return { success: false, error: 'Microsoft Store apps cannot be elevated through this launcher.' };
      if (cwd?.trim()) return { success: false, error: 'Microsoft Store apps do not support a custom working directory.' };
      const helperPath = resolveStoreAppLauncher(app.isPackaged, process.resourcesPath, app.getAppPath(), __dirname);
      await activateStoreApp(target, helperPath, hasArgs ? args : undefined);
      return { success: true };
    }
    if (process.platform === 'win32' && (isAdmin || hasArgs || (cwd && cwd.trim()))) {
      const esc = (s: string) => String(s).replace(/'/g, "''");
      let command = `Start-Process -FilePath '${esc(target)}'`;
      if (hasArgs) command += ` -ArgumentList '${esc(args)}'`;
      if (cwd && cwd.trim()) command += ` -WorkingDirectory '${esc(cwd)}'`;
      if (isAdmin) command += ` -Verb RunAs`;
      // EncodedCommand avoids building the command line with quotes: a target
      // containing `"` broke the quoting and could smuggle arguments. Await the
      // child so a failed Start-Process (bad path, UAC denied) is reported.
      await runPowerShellEncoded(command);
    } else {
      // shell.openPath resuelve con un mensaje de error (o cadena vacía si fue bien).
      const failure = await shell.openPath(target);
      if (failure) {
        return { success: false, error: failure };
      }
    }
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}

function launchShortcutFromTray(item: TrayRecentItem): void {
  void (async () => {
    try {
      const res = await launchAppInternal(item.path, item.isAdmin, item.arguments, item.cwd);
      if (!res || res.success === false) {
        return;
      }
      trayRecents = pushRecentItem(trayRecents, item);
      lastTrayRecentsKey = JSON.stringify(trayRecents);
      rebuildTrayMenu();
      if (shelfWindow && !shelfWindow.isDestroyed()) {
        shelfWindow.webContents.send('shortcut-launched', { path: item.path, name: item.name });
      }
    } catch (err) {
      console.warn('[TRAY] Recent launch failed:', err);
    }
  })();
}


// ── AVISO DEL VIGILANTE DE ESCRITORIO ──
//
// Ventana propia, no reutiliza la bandeja: la bandeja se oculta al perder el
// foco y el aviso debe poder quedarse mientras el usuario decide. Aparece sin
// activarse (`showInactive`) para no robar el foco a lo que estés haciendo.

/**
 * Añade a la librería los elementos elegidos.
 *
 * Devuelve las claves procesadas, incluidas las que ya estaban en la librería:
 * unas y otras deben salir de la bandeja, o se quedarían ahí para siempre.
 */
function addShortcutsToLibrary(
  items: LibraryCandidate[],
  requestedFolderId: string,
): { added: number; folderId: string; keys: string[] } {
  const validIds = new Set((config.categoriesList || []).map((folder: CyberFolder) => String(folder?.id || '')));
  const folderId = validIds.has(requestedFolderId) && requestedFolderId !== 'all'
    ? requestedFolderId
    : UNCATEGORIZED_ID;

  if (items.length === 0) return { added: 0, folderId, keys: [] };

  const list: StoredShortcut[] = Array.isArray(config.shortcutsList) ? [...config.shortcutsList] : [];
  const knownPaths = new Set(list.map(entry => String(entry?.path || '').toLowerCase()));
  const processed: string[] = [];
  let added = 0;

  items.forEach((item, index) => {
    const pathKey = String(item.path || '').toLowerCase();
    if (!pathKey) return;
    processed.push(item.key);
    // Ya está en la librería: no se duplica, pero tampoco se vuelve a ofrecer.
    if (knownPaths.has(pathKey)) return;
    knownPaths.add(pathKey);
    list.push({
      id: Date.now() + index,
      name: item.name,
      path: item.path,
      category: folderId,
      iconPath: item.iconPath || '',
      isAdmin: false,
      delay: 0,
      arguments: item.args || '',
      cwd: item.cwd || '',
      usageCount: 0,
      addedTimestamp: Date.now(),
    });
    added += 1;
  });

  if (added > 0) saveConfig({ shortcutsList: list });
  markWatcherItemsHandled(processed);
  return { added, folderId, keys: processed };
}

function rebuildTrayMenu(): void {
  if (!tray) return;
  tray.setToolTip(formatTrayTooltip(config.shortcut));
  trayMenuWindow.updateState();
}

// On Windows, pass the ICO as-is so Electron can pick the DPI-matching layer
// (16 at 100%, 20 at 125%, 24 at 150%, 32 at 200%). Resizing to 16x16 first
// throws those layers away and looks soft in the tray.
function getTrayIcon(): Electron.NativeImage {
  let iconPath = getAppIconPath();
  if (!app.isPackaged) {
    const devPath = path.join(
      getAssetsDir(),
      path.basename(iconPath) === 'icon.png' ? 'icon-dev.png' : 'icon-dev.ico'
    );
    if (fs.existsSync(devPath)) iconPath = devPath;
  }
  if (fs.existsSync(iconPath)) {
    const img = nativeImage.createFromPath(iconPath);
    if (!img.isEmpty()) return img;
  }
  return nativeImage.createEmpty();
}

// ── SYSTEM TRAY (Bandeja del sistema) ──
function createTray() {
  const trayIcon = getTrayIcon();

  if (!tray) {
    tray = new Tray(trayIcon);
    tray.setToolTip(formatTrayTooltip(config.shortcut));
    try { tray.setContextMenu(null); } catch { /* ignore */ }
    tray.on('click', () => {
      trayMenuWindow.hideCustomTrayMenu();
      toggleShelf();
    });
    tray.on('right-click', (_event, bounds) => {
      if (trayMenuWindow.isMenuVisible()) trayMenuWindow.hideCustomTrayMenu();
      else trayMenuWindow.showCustomTrayMenu(bounds);
    });
    try {
      trayMenuWindow.ensureTrayMenuWin();
    } catch (err) {
      console.warn('[TRAY] Failed to prewarm tray menu:', err instanceof Error ? err.message : String(err));
    }
  } else {
    tray.setImage(trayIcon);
  }

  rebuildTrayMenu();
}

// --- Carga y Guardado de Configuración ---
function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const data = fs.readFileSync(CONFIG_FILE, 'utf-8');
      config = { ...createDefaultConfig(), ...sanitizeConfig(JSON.parse(data)) };
      delete (config as { dockPosition?: unknown }).dockPosition;
    }
  } catch (err) {
    console.error('Error loading config:', err);
  }
}

function saveConfig(
  newConfig: Partial<CyberTrayConfig>,
  options?: { broadcastReload?: boolean }
): boolean {
  try {
    if (newConfig.shortcutsList) {
      newConfig = {
        ...newConfig,
        shortcutsList: persistShortcutIconsInPlace(newConfig.shortcutsList),
      };
    }
    const previous = config;
    config = sanitizeConfig({ ...config, ...newConfig }) as CyberTrayConfig;
    Object.assign(config, normalizeBackupSettings(config));
    configRevision += 1;
    // Las decisiones de qué hay que rehacer viven en configEffects (puras y
    // testeables); aquí solo se ejecutan.
    const effects = computeConfigChangeEffects(previous, config);
    if (effects.hotkeysChanged) {
      shortcutRegistry.registerAll(config.shortcutsList || [], (item) => {
        void launchShortcutByHotkey(item as LaunchableShortcut);
      });
    }
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf-8');

    // Quiet saves (e.g. usageCount ticks) skip reload IPC
    if (options?.broadcastReload === false) {
      return true;
    }

    if (shelfWindow && !shelfWindow.isDestroyed()) {
      // Se envía la config ya normalizada: el renderer no necesita releer el disco.
      shelfWindow.webContents.send('reload-config', { ...config, __rev: configRevision });
    }

    // Reconstruir el menú y reiniciar el polling solo cuando cambia lo que
    // depende de ellos: antes se hacía en cada guardado.
    if (effects.menuChanged) {
      createTray();
    }
    if (effects.languageChanged) {
      // These windows are persistent and read their language only on show.
      watcherPromptWindow.refresh();
    }
    if (effects.languageChanged || effects.menuChanged) {
      trayPinTipWindow.refresh();
    }
    if (effects.hotspotsChanged) {
      startHotspotPolling();
    }
    // El vigilante se reconfigura solo si cambió algo que le afecte: encenderlo,
    // apagarlo o mover sus fuentes. Cambiar la duración del aviso no re-escanea.
    if (effects.watcherChanged) {
      startDesktopWatcherIfEnabled();
      if (!config.watcherEnabled) hideWatcherPrompt();
    }
    if (effects.schedulePinTip) {
      scheduleTrayPinTip(1500);
    }
    return true;
  } catch (err) {
    console.error('Error saving config:', err);
    return false;
  }
}

// ── RESPALDO AUTOMÁTICO ──
// El servicio vive aparte (electron/backups.ts) para poder probarlo contra
// carpetas temporales sin levantar Electron. Aquí solo se le da acceso a la
// configuración y a las acciones que dependen de la ventana.
function broadcastConfig(): void {
  if (shelfWindow && !shelfWindow.isDestroyed()) {
    shelfWindow.webContents.send('reload-config', { ...config, __rev: configRevision });
  }
}

/** Tras restaurar una copia hay que reaplicar todo lo que dependía de la config. */
function applyRestoredConfig(): void {
  loadConfig();
  configRevision += 1;
  registerGlobalShortcutKey(config.shortcut);
  shortcutRegistry.registerAll(config.shortcutsList || [], (item) => {
    void launchShortcutByHotkey(item as LaunchableShortcut);
  });
  startHotspotPolling();
  createTray();
  broadcastConfig();
}

const backupService = createBackupService({
  configFile: CONFIG_FILE,
  defaultFolder: BACKUPS_DIR,
  readSettings: () => ({
    enabled: config.autoBackupEnabled !== false,
    hours: parseBackupHours(config.autoBackupHours),
    keep: parseBackupKeep(config.autoBackupKeep),
    last: typeof config.autoBackupLast === 'string' ? config.autoBackupLast : null,
    folder: normalizeBackupFolder(config.autoBackupPath),
  }),
  patchConfig: (patch) => { saveConfig(patch as Partial<CyberTrayConfig>, { broadcastReload: false }); },
  onCompleted: (payload) => {
    if (shelfWindow && !shelfWindow.isDestroyed()) {
      shelfWindow.webContents.send('backup:completed', payload);
    }
  },
  // Un respaldo que falla cada hora sin decir nada es un respaldo que no
  // existe. El aviso va al centro, que agrupa los intentos fallidos.
  // El respaldo manual no entra aquí: quien lo lanzó ya ve el error en el
  // panel en ese mismo momento.
  onFailed: (payload) => {
    if (payload.reason === 'manual') return;
    pushNotificationMessage({
      titleText: { key: 'notif_backup_failed_title' },
      detailText: [{ key: 'notif_reason_label', suffix: payload.error }],
      level: 'error',
      dedupeKey: 'backup-failed',
    });
  },
  onRestored: () => applyRestoredConfig(),
});

// ── HOTSPOTS & INPUT DESKTOP ──
let screenLocked = false;
let systemSuspended = false;
// --- Monitores e Identificación ---
/** Special monitorId: open the shelf on the display under the cursor (hotkey / hotspot / tray). */


// --- Iconos de la Aplicación ---
/**
 * Carpeta con los recursos empaquetados (imágenes, sonidos).
 * En desarrollo Vite los sirve desde `public/`, en producción quedan en `dist/`.
 */
function getAssetsDir(): string {
  return VITE_DEV_SERVER_URL
    ? path.join(__dirname, '../public')
    : path.join(__dirname, '../dist');
}

/**
 * Devuelve una URL `local-resource://` para un recurso empaquetado.
 *
 * Chromium no decodifica audio servido directamente por `file://` (la
 * respuesta no lleva Content-Type), así que los sonidos tienen que pasar por
 * el protocolo propio, que sí los tipa correctamente.
 */
function getBundledAssetUrl(relativePath: string): string | null {
  const safeRelative = String(relativePath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');
  if (!safeRelative || safeRelative.includes('..')) return null;

  const assetsDir = path.resolve(getAssetsDir());
  const absolute = path.resolve(assetsDir, safeRelative);
  if (absolute !== assetsDir && !absolute.startsWith(assetsDir + path.sep)) return null;
  if (!fs.existsSync(absolute)) return null;

  return `local-resource:///${absolute.replace(/\\/g, '/')}`;
}

function getAppIconPath(): string {
  const iconDir = getAssetsDir();
  const ico = path.join(iconDir, 'icon.ico');
  if (fs.existsSync(ico)) return ico;
  return path.join(iconDir, 'icon.png');
}

function getAppIcon() {
  const iconPath = getAppIconPath();
  if (fs.existsSync(iconPath)) {
    return nativeImage.createFromPath(iconPath);
  }
  return nativeImage.createEmpty();
}

// ── CREACIÓN DE VENTANAS ──
const VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL;

// ── CONTROL DE VISIBILIDAD DE SHELF ──
function triggerOpenAbout(checkUpdates = false) {
  showShelf();
  setTimeout(() => {
    if (shelfWindow && !shelfWindow.isDestroyed()) {
      shelfWindow.webContents.send('open-about', { checkUpdates });
    }
  }, 300);
}

// ── REGISTRO DE ATAJO GLOBAL ──
/**
 * Registra el atajo global que muestra/oculta el shelf.
 *
 * No se llama a `unregisterAll()` antes: si el nuevo atajo no se puede
 * registrar (ya ocupado por otra app o formato inválido) se conserva el que
 * ya funcionaba. Devuelve `true` solo si el registro se completó.
 */
function registerGlobalShortcutKey(shortcut: string): boolean {
  const trimmed = String(shortcut || '').trim();

  // Un atajo vacío significa "sin atajo global": se libera el actual en lugar
  // de intentar registrar un acelerador inválido.
  if (!trimmed) {
    if (currentGlobalShortcut) {
      globalShortcut.unregister(currentGlobalShortcut);
      currentGlobalShortcut = null;
    }
    if (tray && !tray.isDestroyed()) {
      tray.setToolTip(formatTrayTooltip(''));
    }
    return true;
  }

  const electronShortcut = trimmed.replace(/Meta/g, 'Super').replace(/Ctrl/g, 'CommandOrControl');

  // Re-registering the chord we already hold would fail: globalShortcut still
  // reports the key as occupied by our own registration.
  if (currentGlobalShortcut === electronShortcut) {
    if (tray && !tray.isDestroyed()) tray.setToolTip(formatTrayTooltip(trimmed));
    return true;
  }

  try {
    if (!globalShortcut.register(electronShortcut, () => {
      toggleShelf();
    })) {
      console.warn(`Failed to register global shortcut: ${electronShortcut}`);
      return false;
    }
  } catch (err) {
    console.error('Error registering global shortcut:', err);
    return false;
  }

  // Solo se libera el atajo anterior cuando el nuevo se ha registrado bien.
  if (currentGlobalShortcut) {
    globalShortcut.unregister(currentGlobalShortcut);
  }
  currentGlobalShortcut = electronShortcut;
  if (tray && !tray.isDestroyed()) {
    tray.setToolTip(formatTrayTooltip(trimmed));
  }
  return true;
}

// ── ATAJOS POR ACCESO DIRECTO ──
// La orquestación de los atajos globales por acceso vive en shortcutRegistry
// (pura y testeable); aquí solo se cablean las llamadas de Windows y el aviso
// al renderer cuando un atajo está ocupado.
const shortcutRegistry = createShortcutRegistry({
  register: (accelerator, callback) => globalShortcut.register(accelerator, callback),
  unregister: (accelerator) => globalShortcut.unregister(accelerator),
  onConflict: (item, hotkey) => notifyHotkeyConflict(item, hotkey),
  onRegisterError: (accelerator, error) => {
    console.warn(`No se pudo registrar el atajo ${accelerator}:`, error);
  },
});

/** Library entry as the launch and hotkey paths see it. */
interface LaunchableShortcut {
  path: string;
  isAdmin?: boolean;
  arguments?: string;
  cwd?: string;
  name?: string;
}

// Conflicts found before the renderer is listening are kept until it is ready;
// re-running registerAll to re-send them would unregister every working hotkey.
let pendingHotkeyConflicts: Array<{ name: string; hotkey: string }> = [];
let hotkeyConflictFlushTimer: NodeJS.Timeout | null = null;

function flushHotkeyConflicts(): void {
  if (hotkeyConflictFlushTimer) {
    clearTimeout(hotkeyConflictFlushTimer);
    hotkeyConflictFlushTimer = null;
  }
  if (pendingHotkeyConflicts.length === 0) return;
  if (!shelfWindow || shelfWindow.isDestroyed() || shelfWindow.webContents.isLoading()) {
    hotkeyConflictFlushTimer = setTimeout(flushHotkeyConflicts, 500);
    return;
  }
  const conflicts = pendingHotkeyConflicts;
  pendingHotkeyConflicts = [];
  for (const conflict of conflicts) {
    shelfWindow.webContents.send('hotkey-conflict', conflict);
  }
}

function notifyHotkeyConflict(item: { name?: string }, hotkey: string): void {
  console.warn(`Atajo ocupado: ${hotkey} (${item?.name || 'acceso'})`);
  const payload = { name: item?.name || '', hotkey: String(hotkey || '') };
  if (!shelfWindow || shelfWindow.isDestroyed() || shelfWindow.webContents.isLoading()) {
    pendingHotkeyConflicts.push(payload);
    if (!hotkeyConflictFlushTimer) hotkeyConflictFlushTimer = setTimeout(flushHotkeyConflicts, 2500);
    return;
  }
  shelfWindow.webContents.send('hotkey-conflict', payload);
}

async function launchShortcutByHotkey(item: LaunchableShortcut): Promise<void> {
  const res = await launchAppInternal(item.path, item.isAdmin, item.arguments, item.cwd);
  if (!res || res.success === false) return;

  // El renderer lleva la cuenta de usos, igual que con el menú del tray.
  if (shelfWindow && !shelfWindow.isDestroyed()) {
    shelfWindow.webContents.send('shortcut-launched', { path: item.path, name: item.name });
  }
}

// La lógica pura y la orquestación del pipeline viven en importPipeline; aquí
// solo se cablean las dependencias del proceso main.
const importPipeline = createImportPipeline({
  getConfig: () => config,
  saveConfig,
  backupFile: IMPORT_BACKUP_FILE,
  resolveFileInfo: resolveFullFileInfo,
  prefetchIcons: prefetchImportIcons,
});

/**
 * Deja constancia de la sincronización de arranque en el centro. Corre sola y
 * sin ventana, así que sin esto no hay forma de saber qué hizo.
 */
function notifyStartupSync(
  created: number,
  updated: number,
  errors: Array<{ sourceId: string; message: string }>,
): void {
  const changed = created + updated;
  if (changed === 0 && errors.length === 0) return;

  const detailText: NotificationTextPart[] = [];
  if (created > 0) detailText.push({ key: 'notif_sync_added', values: { count: String(created) } });
  if (updated > 0) detailText.push({ key: 'notif_sync_updated', values: { count: String(updated) } });
  if (errors.length > 0) detailText.push({ key: 'notif_sources_with_errors', suffix: String(errors.length) });

  pushNotificationMessage({
    titleText: {
      key: errors.length ? 'notif_startup_sync_problems_title' : 'notif_startup_sync_title',
    },
    detailText,
    level: errors.length > 0 ? 'warning' : 'info',
    dedupeKey: 'startup-sync',
  });
}

/**
 * Accesos de Microsoft Store importados desde el escritorio.
 *
 * El `.lnk` de una app del Store apunta a `C:\Program Files\WindowsApps\...`,
 * una carpeta que el proceso no puede leer: el shell no devuelve ni destino ni
 * AUMID, la resolución se queda con el propio `.lnk` y la app acaba tratada
 * como un programa normal. La identidad del paquete sí está escrita dentro del
 * archivo, así que esta pasada la lee y reescribe el destino al AUMID.
 *
 * Dos consecuencias: la app pasa a clasificarse y lanzarse como app de Store, y
 * deja de depender del acceso del escritorio, que se puede borrar sin romper
 * nada. Cuando ya no queda ningún acceso apuntando a un `.lnk`, la pasada no
 * hace nada.
 */
async function upgradePackagedShortcuts(): Promise<void> {
  const shortcuts = (config.shortcutsList || []) as StoredShortcut[];
  const pending = shortcuts.filter(item => String(item?.path || '').toLowerCase().endsWith('.lnk'));
  if (pending.length === 0) return;

  const upgrades: Array<{ id: unknown; name: string; aumid: string; family: string }> = [];
  for (const item of pending) {
    const lnkPath = String(item.path);
    try {
      const link = shell.readShortcutLink(lnkPath);
      // Un destino legible es un programa normal que ya se resolvió (o que se
      // resuelve solo): aquí solo interesan los `.lnk` sin destino utilizable.
      if (link.target && fs.existsSync(link.target)) continue;
    } catch { /* acceso ilegible: se intenta por el texto */ }
    const identity = await packagedIdentityFromLnk(lnkPath);
    if (!identity) continue;
    upgrades.push({ id: item.id, name: String(item.name || ''), aumid: identity.aumid, family: identity.family });
  }
  if (upgrades.length === 0) return;

  // Un solo proceso para todos los logos: los accesos importados del escritorio
  // suelen traer el icono del `.lnk` (32 px y con la flecha de acceso).
  await resolvePackagedAppLogos(upgrades.map(entry => ({ name: entry.name, family: entry.family })))
    .catch(() => undefined);

  const byId = new Map(upgrades.map(entry => [entry.id, entry]));
  let changed = 0;
  const next = shortcuts.map(item => {
    const upgrade = byId.get(item.id);
    if (!upgrade) return item;
    // El icono solo se reemplaza si lo gestiona la app: si el usuario puso uno
    // propio, se respeta.
    const iconManaged = !item.sourceIconPath || (item.iconPath || '') === item.sourceIconPath;
    const logo = iconPipeline.getPackagedLogo(String(item.name || ''));
    const iconPath = iconManaged && logo && logo.length > 100
      ? persistPngBuffer(logo, iconKeyForPath(upgrade.aumid))
      : (item.iconPath || '');
    changed += 1;
    return {
      ...item,
      path: upgrade.aumid,
      // Una app de Store no admite directorio de trabajo propio: conservarlo
      // haría que el lanzamiento fallara.
      cwd: '',
      iconPath,
      ...(iconManaged ? { sourceIconPath: iconPath } : {}),
      syncState: 'active',
    };
  });
  if (changed === 0) return;

  saveConfig({ shortcutsList: next });
  console.log(`[STORE] ${changed} desktop shortcuts now point at their Microsoft Store app id`);

  pushNotificationMessage({
    titleText: { key: 'notif_store_apps_title' },
    detailText: [{ key: 'notif_store_apps_detail', values: { count: String(changed) } }],
    level: 'info',
    dedupeKey: 'store-lnk-upgrade',
  });
}


async function runStartupImportSync() {
  if (!config.autoSyncOnStartup || !config.importSources?.length) return;
  const sources = normalizeImportSources(config.importSources);
  if (!sources.length) return;
  const { plan, errors } = await importPipeline.scanAndPlanImport(sources);
  if (errors.length) console.warn('[IMPORT] Startup scan completed with source errors:', errors);
  const result = importPipeline.commitImportPlan(plan, sources);
  console.log(`[IMPORT] Startup sync: ${result.created} added, ${result.updated} updated, ${result.missing} missing`);
  notifyStartupSync(result.created, result.updated, errors);
}

/** Targets the library and recents allow launching right now. */
function allowedLaunchTargets(): Set<string> {
  return collectAllowedLaunchTargets(trayRecents, config.shortcutsList);
}

// ── IPC INTERACTIVE COMMS BINDERS ──
function registerIpcHandlers() {
  // Estado compartido y funciones de main.ts que los dominios extraídos
  // consumen; la fuente única de verdad sigue siendo este archivo.
  const ipcCtx: IpcContext = {
    backupService,
    importPipeline,
    mainDirectory: __dirname,
    getShelfWindow: () => shelfWindow,
    getConfig: () => config,
    getIsDialogOpen: () => isDialogOpen,
    setIsDialogOpen: (open) => { isDialogOpen = open; },
    getWatcherPromptWin: () => watcherPromptWindow.getWin(),
    getWatcherPromptItems: () => watcherPromptWindow.getItems(),
    getWatcherPromptEntryId: () => watcherPromptWindow.getEntryId(),
    getWatcherPromptTimer: () => watcherPromptWindow.getTimer(),
    setWatcherPromptTimer: (timer) => watcherPromptWindow.setTimer(timer),
    getTrayPinTipWin: () => trayPinTipWindow.getWin(),
    isTrayPinTipAutomatic: () => trayPinTipWindow.isAutomatic(),
    showShelf,
    saveConfig,
    hideWatcherPrompt: () => watcherPromptWindow.hide(),
    hideTrayPinTip: () => trayPinTipWindow.hide(),
    trayPinTipBounds: trayPinTipWindow.bounds,
    addShortcutsToLibrary,
    resolveFullFileInfo,
    refreshShortcutIcon,
    getTrayMenuWin: () => trayMenuWindow.getWin(),
    getTrayRecents: () => trayRecents,
    getTrayMenuAnchor: () => trayMenuWindow.getAnchor(),
    getTrayMenuShowPending: () => trayMenuWindow.getShowPending(),
    getTrayMenuPendingGeo: () => trayMenuWindow.getPendingGeo(),
    setTrayMenuPendingGeo: (geo) => trayMenuWindow.setPendingGeo(geo),
    getMainViewHeight: () => trayMenuWindow.getMainViewHeight(),
    setMainViewHeight: (height) => trayMenuWindow.setMainViewHeight(height),
    setLastTrayMenuHeight: (height) => trayMenuWindow.setLastTrayMenuHeight(height),
    setIsQuitting: (quitting) => { isQuitting = quitting; },
    getIsDragActive: () => isDragActive,
    setIsDragActive: (active) => { isDragActive = active; },
    getConfigRevision: () => configRevision,
    getShelfHoldReasons: () => shelfHoldReasons,
    getConfigFilePath: () => CONFIG_FILE,
    toggleShelf,
    hideShelf,
    hideCustomTrayMenu: () => trayMenuWindow.hideCustomTrayMenu(),
    revealTrayMenuWin: () => trayMenuWindow.revealTrayMenuWin(),
    applyTrayBounds: trayMenuWindow.applyTrayBounds,
    trayMenuGeometry: trayMenuWindow.trayMenuGeometry,
    launchAppInternal,
    launchShortcutFromTray,
    setTrayRecents,
    allowedLaunchTargets,
    normalizedLaunchTarget,
    starRepository,
    triggerOpenAbout,
    showTrayPinTip: trayPinTipWindow.show,
    registerGlobalShortcutKey,
    applyAutoLaunchSettings,
    alignWindows: shelfPlacement.alignWindows,
    applyRestoredConfig,
    loadConfig,
    getBundledAssetUrl,
    embedIconsInBackupPayload,
    isShelfHeld,
  };

  const ipcRegistrar = createIpcRegistrar(ipcCtx);
  ipcRegistrar.handleIpc('github:star', () => starRepository());

  // Dominios extraídos: diálogos, telemetría, importación, notificaciones,
  // vigilante y pin tip, respaldo y operaciones de archivo.
  registerDialogsIpc(ipcCtx);
  registerTelemetryIpc(ipcCtx);
  registerImportIpc(ipcCtx);
  registerNotificationsIpc(ipcCtx);
  registerWatcherIpc(ipcCtx);
  registerBackupIpc(ipcCtx);
  registerFilesIpc(ipcCtx);
  registerTrayIpc(ipcCtx);
  registerWindowIpc(ipcCtx);
  registerConfigIpc(ipcCtx);
  return ipcRegistrar;
}

// ── PROTOCOLO DE RECURSO LOCAL ──
/**
 * El protocolo `local-resource://` sirve los recursos locales que la UI
 * necesita (iconos extraídos, fondos y sonidos personalizados).
 *
 * No sirve el disco entero: solo se permiten rutas dentro de las carpetas de
 * recursos de la app, la carpeta de iconos del perfil de usuario y los
 * archivos que el usuario haya configurado explícitamente. Es una barrera de
 * defensa por capas junto con el CSP del renderer.
 */
const LOCAL_RESOURCE_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.aac': 'audio/aac',
  '.m4a': 'audio/mp4',
};

const MAX_LOCAL_RESOURCE_BYTES = 20 * 1024 * 1024;

function isLocalResourceAllowed(targetPath: string): boolean {
  let resolved: string;
  try {
    resolved = path.resolve(targetPath);
  } catch {
    return false;
  }

  // Only packaged assets, the app-owned icons directory and files the user
  // picked as background or sound. A crafted shortcut iconPath cannot widen
  // this set: its icons are persisted inside the icons directory.
  const allowedRoots: string[] = [
    getIconsDir(),
    getAssetsDir(),
  ];

  const explicitFiles = [config.bgCustomPath, config.soundPath];
  for (const file of explicitFiles) {
    if (file && file.trim()) {
      try {
        allowedRoots.push(path.resolve(file.trim()));
      } catch {
        // Ruta inválida: se ignora.
      }
    }
  }

  if (!(path.extname(resolved).toLowerCase() in LOCAL_RESOURCE_MIME)) return false;
  return allowedRoots.some((root) => {
    const normalizedRoot = path.resolve(root);
    return resolved === normalizedRoot || resolved.startsWith(normalizedRoot + path.sep);
  });
}

function registerLocalResourceProtocol() {
  protocol.handle('local-resource', async (request) => {
    const decodedUrl = decodeURIComponent(request.url);
    const filePath = decodedUrl.replace(/^local-resource:\/\/\/?/i, '');
    
    // Validar y normalizar la ruta
    let normalizedPath = path.normalize(filePath);
    
    // En Windows quitar barra inicial redundante
    if (process.platform === 'win32' && normalizedPath.startsWith('\\')) {
      normalizedPath = normalizedPath.substring(1);
    }
    
    try {
      if (!isLocalResourceAllowed(normalizedPath)) {
        console.warn('[local-resource] Ruta no permitida:', normalizedPath);
        return new Response('Forbidden', { status: 403 });
      }
      const stat = await fs.promises.stat(normalizedPath).catch(() => null);
      if (!stat || !stat.isFile()) {
        return new Response('File not found', { status: 404 });
      }
      if (stat.size > MAX_LOCAL_RESOURCE_BYTES) {
        return new Response('Too large', { status: 413 });
      }
      const data = await fs.promises.readFile(normalizedPath);
      const ext = path.extname(normalizedPath).toLowerCase();
      return new Response(data, {
        headers: { 'Content-Type': LOCAL_RESOURCE_MIME[ext] || 'application/octet-stream' }
      });
    } catch (err) {
      console.error('Failed to read local resource:', normalizedPath, err);
      return new Response('File not found', { status: 404 });
    }
  });
}


// ── INICIALIZACIÓN ──
/**
 * Arranca (o reinicia) el vigilante con la configuración actual. El vigilante
 * solo lee: si está apagado no se registra ningún `fs.watch` ni ningún sondeo.
 */
function startDesktopWatcherIfEnabled(): void {
  refreshDesktopWatcher({
    resolveFile: resolveFullFileInfo,
    getConfig: () => config as unknown as Record<string, unknown>,
    onDetected: items => showWatcherPrompt(items),
    onError: message => console.warn('[WATCHER]', message),
  });
}

app.whenReady().then(async () => {
  if (!gotTheLock) return;
  loadConfig();
  if (app.isPackaged) applyAutoLaunchSettings(!!config.autoLaunch);
  migrateConfigIconsToDisk();
  migrateGenericUrlIcons();
  initNotificationStore({
    filePath: path.join(app.getPath('userData'), 'cyber-tray-notifications.json'),
    onChange: (next) => {
      if (shelfWindow && !shelfWindow.isDestroyed() && !shelfWindow.webContents.isLoading()) {
        shelfWindow.webContents.send('notifications:changed', next);
      }
    },
  });
  registerLocalResourceProtocol();
  const ipcRegistrar = registerIpcHandlers();
  fetchVramInfoInBackground(); // Carga de VRAM asíncrona en segundo plano al iniciar
  createWindows();
  createTray();
  scheduleTrayPinTip();
  // Pasada única sobre los accesos que siguen apuntando a un `.lnk` porque su
  // destino vive en la carpeta protegida de las apps de Store. Se difiere para
  // no competir con el arranque de la ventana.
  setTimeout(() => {
    void upgradePackagedShortcuts().catch(error => console.warn('[STORE] Shortcut upgrade failed:', error));
  }, 2500);
  // La referencia de iconos genéricos se calcula mientras la app está ociosa:
  // si se dejara para la primera importación, bloquearía a todos los workers.
  setTimeout(() => { void getGenericShortcutIconHashes(); }, 1500);
  registerGlobalShortcutKey(config.shortcut);
  shortcutRegistry.registerAll(config.shortcutsList || [], (item) => {
    void launchShortcutByHotkey(item as LaunchableShortcut);
  });
  updateCachedDisplays();
  startHotspotPolling();
  startDesktopWatcherIfEnabled();
  // Respaldo automático: comprueba al arrancar (diferido) y luego cada minuto.
  backupService.start();

  // La sincronización opcional no debe retrasar la ventana ni la bandeja.
  if (config.autoSyncOnStartup) {
    setTimeout(() => {
      void runStartupImportSync().catch(error => console.error('[IMPORT] Startup sync failed:', error));
    }, 2000);
  }

  let bootAutoUpdate = true;
  if (typeof config.autoUpdate === 'boolean') {
    bootAutoUpdate = config.autoUpdate;
  } else if (typeof config.autoCheckUpdates === 'boolean') {
    bootAutoUpdate = config.autoCheckUpdates;
  }
  initUpdater({
    autoUpdate: bootAutoUpdate,
    handleIpc: ipcRegistrar.handleIpc,
    saveAutoUpdate: (enabled) => saveConfig({ autoUpdate: enabled }, { broadcastReload: false }),
  });

  // Re-alinear ventanas cuando cambian los monitores (conexión / desconexión / cambio de resolución).
  // Soluciona que, tras reiniciar Windows, el monitor objetivo aún no esté disponible al arrancar
  // y la app caiga al primario sin volver a colocarse cuando el monitor real aparece.
  let displayChangeTimer: NodeJS.Timeout | null = null;
  const scheduleRealign = () => {
    if (displayChangeTimer) clearTimeout(displayChangeTimer);
    displayChangeTimer = setTimeout(() => {
      updateCachedDisplays();
      alignWindows();
    }, 400);
  };
  screen.on('display-added', scheduleRealign);
  screen.on('display-removed', scheduleRealign);
  screen.on('display-metrics-changed', scheduleRealign);

  powerMonitor.on('lock-screen', () => {
    screenLocked = true;
    resetHotspotGesture();
    if (shelfWindow && !shelfWindow.isDestroyed() && shelfWindow.isVisible()) {
      hideShelf();
    }
  });
  powerMonitor.on('unlock-screen', () => {
    screenLocked = false;
    resetHotspotGesture();
  });
  powerMonitor.on('suspend', () => {
    systemSuspended = true;
    resetHotspotGesture();
  });
  powerMonitor.on('resume', () => {
    systemSuspended = false;
    resetHotspotGesture();
  });

  // Reintentos diferidos al inicio: un monitor secundario puede conectarse unos segundos
  // después del login de Windows, cuando la app ya arrancó.
  setTimeout(() => alignWindows(), 1500);
  setTimeout(() => alignWindows(), 4000);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindows();
    }
  });
}).catch((error) => {
  // Un arranque que falla era un unhandled rejection: sin bandeja, sin
  // ventana y sin mensaje. La causa se muestra al usuario.
  const text = error instanceof Error ? error.stack || error.message : String(error);
  console.error('[MAIN] startup failed:', text);
  dialog.showErrorBox('CyberTray', `CyberTray no pudo iniciarse / CyberTray could not start:\n\n${text.slice(0, 600)}`);
  app.exit(1);
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    // Mantener corriendo en tray
  }
});

app.on('before-quit', () => {
  if (process.env.CYBERTRAY_USER_DATA_DIR) {
    isQuitting = true;
  }
});

app.on('will-quit', () => {
  isQuitting = true;
  trayMenuWindow.clearPrewarmTimer();
  trayPinTipWindow.dispose();
  globalShortcut.unregisterAll();
  shortcutRegistry.unregisterAll();
  stopHotspotPolling();
  stopDesktopWatcher();
  backupService.stop();
});
