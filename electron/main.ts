import { createGitHubStarAction } from './github-star';
import { app, BrowserWindow, clipboard, ipcMain, shell, Tray, Menu, globalShortcut, screen, nativeImage, dialog, protocol, powerMonitor } from 'electron';

import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { exec, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import os from 'node:os';
import crypto from 'node:crypto';
import { HotspotGesture, type HotspotPosition } from './hotspot-gesture';
import { createWindowsHotspotCursor } from './windows-hotspot-cursor';
import { initUpdater } from './updater';
import { openTaskbarIconSettings } from './taskbar-settings';
import { createDefaultConfig, sanitizeConfig, type CyberTrayConfig } from '../src/lib/configDefaults';
import { scanImportSources } from './importScanner';
import { activateStoreApp, isStoreAppUserModelId, resolveStoreAppLauncher } from './store-app-launch';
import { listStartAppIds } from './store-apps';
import { resolveSteamGameExecutable, steamAppIdFromUrl } from './steam-library';
import { formatTrayTooltip } from './tray-tooltip';
import { cmdFallbackArgs, sanitizePid, windowsTerminalArgs } from './launchGuards';
import { htmlLang, resolveLanguage } from '../src/shared/languages';
import { translateIn } from '../src/locales';
import { applyImportPlan, reconcileImport, type ImportPlan, type ImportSourceConfig, type ScannedShortcut, type ShortcutRecord } from '../src/lib/shortcutImport';
import type { CyberFolder } from '../src/lib/appUtils';
import { UNCATEGORIZED_ID } from '../src/lib/appUtils';
import { isUrlPath } from '../src/lib/shortcutPath';
import {
  aumidForFamily,
  packageFamilyFromLnkText,
  packageIdentityFromLnkText,
} from '../src/lib/packagedApp';
import { createBackupService } from './backups';
import { normalizeBackupFolder, parseBackupHours, parseBackupKeep } from '../src/lib/backup';
import { refreshDesktopWatcher, markWatcherItemsHandled, stopDesktopWatcher, resetDesktopWatcherBaseline } from './desktop-watcher';
import { readWatcherSettings, limitWatcherItems, watcherSourceFromId } from '../src/lib/desktopWatcher';
import {
  clearNotificationState,
  deleteNotificationItems,
  deleteNotifications,
  findNotificationItems,
  getNotificationState,
  initNotificationStore,
  markNotificationsRead,
  pushNotificationItems,
  pushNotificationMessage,
} from './notification-store';
import type { NotificationItem } from '../src/lib/notificationCenter';

// Versiones asíncronas: nunca usar execSync en el proceso main, bloquea el
// tray, la ventana y todo el IPC mientras el hijo de PowerShell corre.
const starRepository = createGitHubStarAction(() => shell.openExternal('https://github.com/CyberGems/CyberTray'));
ipcMain.handle('github:star', () => starRepository());

const execFileAsync = promisify(execFile);

// Registrar el protocolo antes de que la app esté lista
protocol.registerSchemesAsPrivileged([
  { scheme: 'local-resource', privileges: { bypassCSP: true, secure: true, supportFetchAPI: true, allowServiceWorkers: true } }
]);

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Ocultar advertencias de seguridad para desarrollo
process.env.ELECTRON_DISABLE_SECURITY_WARNINGS = 'true';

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
let altHeld = false;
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

function getIconsDir(): string {
  const dir = path.join(app.getPath('userData'), 'icons');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function toLocalResourceUrl(absPath: string): string {
  return `local-resource:///${absPath.replace(/\\/g, '/')}`;
}

function iconKeyForPath(filePath: string): string {
  return crypto.createHash('sha1').update(String(filePath)).digest('hex').slice(0, 16);
}

function persistPngBuffer(buffer: Buffer, key: string): string {
  const safe = String(key).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || 'icon';
  // El nombre incluye un resumen del contenido: si el icono cambia (por ejemplo
  // al pasar de genérico a real) la URL también cambia, así que la interfaz
  // vuelve a pedir la imagen en vez de seguir mostrando la anterior en caché.
  const digest = crypto.createHash('sha1').update(buffer).digest('hex').slice(0, 8);
  const dest = path.join(getIconsDir(), `${safe}-${digest}.png`);
  fs.writeFileSync(dest, buffer);
  return toLocalResourceUrl(dest);
}

function persistNativeIcon(icon: Electron.NativeImage, key: string): string {
  return persistPngBuffer(icon.toPNG(), key);
}

/**
 * Extracción de iconos a tamaño completo con `PrivateExtractIcons` (user32).
 *
 * Es la única vía que devuelve el icono real del ejecutable a 256 px y con el
 * canal alfa intacto: `app.getFileIcon` se queda en 32 px (y por eso la rejilla
 * los veía borrosos al mostrarlos en una caja de 40 px), mientras que el icono
 * que el shell da para un `.lnk` además lleva pegada la flecha de acceso.
 *
 * El proceso de PowerShell compila el tipo una vez y resuelve una lista entera
 * de archivos, porque el coste dominante es el arranque + `Add-Type`, no cada
 * icono. Las peticiones se agrupan en una ventana corta para no lanzar un
 * proceso por acceso.
 */
const ICON_EXTRACT_TYPES = String.raw`
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

public class CybertrayIcon {
  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  static extern int PrivateExtractIcons(string file, int index, int cx, int cy, IntPtr[] icons, int[] ids, int count, int flags);
  [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr hIcon);

  public static void Save(string path, int size, string outPath) {
    var icons = new IntPtr[1];
    var ids = new int[1];
    if (PrivateExtractIcons(path, 0, size, size, icons, ids, 1, 0) == 0) { return; }
    if (icons[0] == IntPtr.Zero) { return; }
    try {
      using (var ico = Icon.FromHandle(icons[0]))
      using (var bmp = ico.ToBitmap()) { bmp.Save(outPath, ImageFormat.Png); }
    } finally { DestroyIcon(icons[0]); }
  }
}
`;

const ICON_EXTRACT_SIZE = 256;
const ICON_BATCH_WINDOW_MS = 120;
// Por debajo de este tamaño un icono se ve blando en el estante (el hueco mide
// entre 28 y 40 px y la pantalla puede estar al 150 %).
const SMALL_ICON_PX = 128;

const pendingIconRequests = new Map<string, Array<(buffer: Buffer | null) => void>>();
let iconBatchTimer: NodeJS.Timeout | null = null;
let iconBatchSeq = 0;

// Los PNG ya extraídos se guardan en memoria: un mismo ejecutable puede ser el
// destino de varios accesos y el escaneo se repite cada vez que se abre el
// diálogo de importación.
const iconPngCache = new Map<string, Buffer | null>();

/** Extrae en un solo proceso de PowerShell el icono de todos esos archivos. */
async function runIconBatch(targets: string[]): Promise<void> {
  const todo = targets.filter((target) => !iconPngCache.has(target));
  if (todo.length === 0) return;

  const stamp = `${process.pid}-${Date.now()}-${++iconBatchSeq}`;
  const tempDir = app.getPath('temp');
  const listPath = path.join(tempDir, `cybertray-icon-batch-${stamp}.txt`);
  const outputs = new Map<string, string>();
  const lines: string[] = [];
  let index = 0;
  for (const target of todo) {
    const out = path.join(tempDir, `cybertray-icon-${stamp}-${index++}.png`);
    outputs.set(target, out);
    lines.push(`${target}|${out}`);
  }

  try {
    fs.writeFileSync(listPath, lines.join('\r\n'), 'utf8');
    const escapedList = listPath.replace(/'/g, "''");
    const script = [
      `Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'`,
      ICON_EXTRACT_TYPES.trim(),
      `'@`,
      `foreach ($line in Get-Content -LiteralPath '${escapedList}' -Encoding UTF8) {`,
      `  if (-not $line) { continue }`,
      `  $parts = $line -split '\\|'`,
      `  if ($parts.Length -lt 2) { continue }`,
      `  try { [CybertrayIcon]::Save($parts[0], ${ICON_EXTRACT_SIZE}, $parts[1]) } catch { }`,
      `}`,
    ].join('\n');
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    await execFileAsync('powershell', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded,
    ], { windowsHide: true, timeout: 60_000 });

    for (const target of todo) {
      const out = outputs.get(target) || '';
      let buffer: Buffer | null = null;
      try {
        if (out && fs.existsSync(out)) {
          const data = fs.readFileSync(out);
          if (data.length > 100) buffer = data;
          fs.unlinkSync(out);
        }
      } catch { /* icono ilegible: se resuelve como nulo */ }
      iconPngCache.set(target, buffer);
    }
  } catch (error) {
    console.warn('[icons] high resolution extraction failed:', error);
    // Un fallo no se cachea: la siguiente resolución lo vuelve a intentar.
  } finally {
    try { fs.unlinkSync(listPath); } catch { /* ignore */ }
  }
}

/** Pide el PNG a 256 px de un archivo, agrupando la petición con las demás. */
function requestIconPng(targetPath: string): Promise<Buffer | null> {
  if (iconPngCache.has(targetPath)) {
    return Promise.resolve(iconPngCache.get(targetPath) ?? null);
  }
  return new Promise((resolve) => {
    const waiters = pendingIconRequests.get(targetPath);
    if (waiters) {
      waiters.push(resolve);
    } else {
      pendingIconRequests.set(targetPath, [resolve]);
    }
    if (!iconBatchTimer) {
      iconBatchTimer = setTimeout(() => { void flushIconRequests(); }, ICON_BATCH_WINDOW_MS);
    }
  });
}

async function flushIconRequests(): Promise<void> {
  iconBatchTimer = null;
  if (pendingIconRequests.size === 0) return;

  const batch = new Map(pendingIconRequests);
  pendingIconRequests.clear();
  await runIconBatch([...batch.keys()]);
  for (const [target, resolvers] of batch) {
    const buffer = iconPngCache.get(target) ?? null;
    for (const resolve of resolvers) resolve(buffer);
  }
}

// Logos de apps empaquetadas ya resueltos en esta sesión, por nombre en
// minúsculas del acceso.
const packagedIconCache = new Map<string, Buffer>();
// Nombres que ya se buscaron sin éxito: sin esto, cada resolución de un acceso
// empaquetado volvería a lanzar PowerShell para el mismo logo.
const packagedIconMisses = new Set<string>();

/**
 * Lee el texto UTF-16 de un `.lnk`. Los accesos de las apps MSIX no exponen
 * destino ni AUMID a través del shell, pero el archivo sí guarda la ruta del
 * paquete (y a veces el AUMID entero).
 */
function readLnkText(filePath: string): string {
  try {
    return fs.readFileSync(filePath).toString('utf16le');
  } catch {
    return '';
  }
}

function readPackageFamilyFromLnk(filePath: string): string {
  return packageFamilyFromLnkText(readLnkText(filePath));
}

/**
 * Lista de apps del sistema (`Get-StartApps`), compartida por toda la sesión.
 *
 * Se usa para completar el AUMID cuando el `.lnk` solo lleva el nombre del
 * paquete. Se cachea porque el escáner resuelve seis archivos en paralelo y
 * cada consulta cuesta un proceso de PowerShell.
 */
let startAppsListingPromise: Promise<Array<{ aumid: string; name: string }>> | null = null;

function getStartAppsListing(): Promise<Array<{ aumid: string; name: string }>> {
  if (!startAppsListingPromise) {
    startAppsListingPromise = listStartAppIds().then((listing) => {
      // Un fallo puntual no se memoriza: la próxima resolución lo reintenta.
      if (listing.length === 0) startAppsListingPromise = null;
      return listing;
    });
  }
  return startAppsListingPromise;
}

/**
 * Identidad de paquete que se puede leer del propio `.lnk`. Devuelve el AUMID
 * cuando el archivo ya lo trae y, si solo trae la familia, lo completa con la
 * lista de apps del sistema.
 */
async function packagedIdentityFromLnk(filePath: string): Promise<{ family: string; aumid: string } | null> {
  const identity = packageIdentityFromLnkText(readLnkText(filePath));
  if (!identity) return null;
  if (identity.aumid) return identity;
  const listing = await getStartAppsListing();
  const aumid = aumidForFamily(identity.family, listing, path.basename(filePath, path.extname(filePath)));
  return aumid ? { family: identity.family, aumid } : null;
}


/**
 * Nombre utilizable para buscar el paquete: los accesos añaden sufijos como
 * " - Acceso directo" o " - Shortcut" que no forman parte del nombre real.
 */
function packagedLookupNeedle(shortcutName: string): string {
  return String(shortcutName).split(/\s+-\s+/)[0].replace(/\.(lnk|url)$/i, '').trim();
}

/**
 * Resuelve el logo del paquete para los accesos que no tienen destino. Es la
 * única forma de tener el icono a resolución completa y sin la flecha de acceso
 * que Windows pega al icono de un `.lnk`.
 *
 * El emparejamiento es deliberadamente estricto: por nombre de familia cuando
 * el `.lnk` lo trae, y si no por nombre solo cuando hay un único paquete que
 * encaja. Más vale el icono con flecha que el logo de otra aplicación.
 */
async function resolvePackagedAppLogos(requests: Array<{ name: string; family: string }>): Promise<void> {
  const pending = requests.filter((item) => item.name && !packagedIconCache.has(item.name.toLowerCase()));
  if (pending.length === 0) return;

  const stamp = `${process.pid}-${Date.now()}`;
  const tempDir = app.getPath('temp');
  const listPath = path.join(tempDir, `cybertray-pkg-${stamp}.txt`);
  const outPath = path.join(tempDir, `cybertray-pkg-${stamp}.json`);
  try {
    fs.writeFileSync(listPath, pending
      .map((item) => `${item.name}\t${item.family}\t${packagedLookupNeedle(item.name)}`)
      .join('\r\n'), 'utf8');
    const script = [
      `$ErrorActionPreference = 'SilentlyContinue'`,
      `Add-Type -AssemblyName System.Drawing`,
      `$rows = New-Object System.Collections.Generic.List[object]`,
      `foreach ($line in Get-Content -LiteralPath '${listPath.replace(/'/g, "''")}' -Encoding UTF8) {`,
      `  if (-not $line) { continue }`,
      `  $parts = $line -split "\`t"`,
      `  $name = $parts[0]`,
      `  $family = if ($parts.Length -gt 1) { $parts[1] } else { '' }`,
      `  $needle = if ($parts.Length -gt 2) { $parts[2] } else { $name }`,
      `  $pkg = $null`,
      `  if ($family) {`,
      // `Get-AppxPackage -PackageFamilyName` no existe en todas las versiones
      // del módulo Appx: se filtra a mano sobre el nombre del paquete, que sí
      // está soportado en todas.
      `    $packageName = $family.Split('_')[0]`,
      `    $pkg = @(Get-AppxPackage -Name $packageName) | Where-Object { $_.PackageFamilyName -eq $family } | Select-Object -First 1`,
      `  }`,
      `  if (-not $pkg) {`,
      `    $candidates = @(Get-AppxPackage -Name "*$needle*")`,
      `    if ($candidates.Count -eq 1) { $pkg = $candidates[0] }`,
      `  }`,
      `  if (-not $pkg) { continue }`,
      `  $iconBase64 = ''`,
      `  try {`,
      `    $manifestPath = Join-Path $pkg.InstallLocation 'AppxManifest.xml'`,
      `    if (Test-Path -LiteralPath $manifestPath) {`,
      `      [xml]$manifest = [System.IO.File]::ReadAllText($manifestPath)`,
      `      $application = @($manifest.Package.Applications.Application)[0]`,
      `      $visual = $null`,
      `      if ($application) { $visual = @($application.ChildNodes | Where-Object { $_.LocalName -eq 'VisualElements' })[0] }`,
      `      foreach ($attribute in @('Square44x44Logo', 'Square150x150Logo', 'Logo', 'SmallLogo')) {`,
      `        if ($iconBase64) { break }`,
      `        $logo = [string]$visual.$attribute`,
      `        if (-not $logo) { continue }`,
      `        $logoPath = Join-Path $pkg.InstallLocation $logo`,
      `        $parentDir = Split-Path -Parent $logoPath`,
      `        $baseName = [System.IO.Path]::GetFileNameWithoutExtension($logoPath)`,
      `        $ext = [System.IO.Path]::GetExtension($logoPath)`,
      `        if (-not (Test-Path -LiteralPath $parentDir)) { continue }`,
      `        $files = @(Get-ChildItem -LiteralPath $parentDir -Filter "$baseName*$ext" -File)`,
      `        $best = $files | Where-Object { $_.Name -like '*targetsize-256*' } | Select-Object -First 1`,
      `        if (-not $best) { $best = $files | Where-Object { $_.Name -like '*scale-200*' } | Select-Object -First 1 }`,
      `        if (-not $best) { $best = $files | Where-Object { $_.Name -like '*scale-100*' } | Select-Object -First 1 }`,
      `        if (-not $best) { $best = $files | Select-Object -First 1 }`,
      `        if ($best) { $iconBase64 = [System.Convert]::ToBase64String([System.IO.File]::ReadAllBytes($best.FullName)) }`,
      `      }`,
      `    }`,
      `  } catch { $iconBase64 = '' }`,
      `  $rows.Add([PSCustomObject]@{ name = $name; icon = $iconBase64 })`,
      `}`,
      `ConvertTo-Json -InputObject @($rows.ToArray()) -Depth 3 -Compress | Set-Content -LiteralPath '${outPath.replace(/\\/g, '\\\\')}' -Encoding UTF8`,
    ].join('\n');
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    await execFileAsync('powershell', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded,
    ], { windowsHide: true, timeout: 60_000 });

    if (!fs.existsSync(outPath)) return;
    const raw = JSON.parse(fs.readFileSync(outPath, 'utf8').replace(/^\uFEFF/, '') || '[]');
    const rows = Array.isArray(raw) ? raw : [raw];
    for (const row of rows) {
      const name = String((row as any)?.name || '').toLowerCase();
      const icon = String((row as any)?.icon || '');
      if (!name || !icon) continue;
      const buffer = Buffer.from(icon, 'base64');
      if (buffer.length > 100) packagedIconCache.set(name, buffer);
    }
  } catch (error) {
    console.warn('[icons] packaged app logo lookup failed:', error);
  } finally {
    for (const file of [listPath, outPath]) {
      try { fs.unlinkSync(file); } catch { /* ignore */ }
    }
  }
}

/**
 * Precalienta los iconos de toda una importación en una sola llamada. Sin esto
 * cada worker pide su icono por separado y el lote nunca pasa de seis archivos,
 * así que se pagaba el arranque de PowerShell más de una docena de veces.
 */
async function prefetchImportIcons(filePaths: string[]): Promise<void> {
  const startedAt = Date.now();
  const targets = new Set<string>();
  const packaged: Array<{ name: string; family: string }> = [];
  for (const filePath of filePaths) {
    const ext = path.extname(filePath).toLowerCase();
    if (ext === '.lnk') {
      try {
        const shortcut = shell.readShortcutLink(filePath);
        if (shortcut.target && fs.existsSync(shortcut.target)) {
          targets.add(path.resolve(shortcut.target));
        } else {
          // Sin destino: puede ser una app empaquetada. Su logo hay que leerlo
          // del paquete, y el `.lnk` a veces lleva el nombre de familia dentro.
          packaged.push({
            name: path.basename(filePath, ext),
            family: readPackageFamilyFromLnk(filePath),
          });
        }
      } catch { /* acceso ilegible: lo resolverá el flujo normal */ }
    } else if (ext === '.exe' || ext === '.ico') {
      targets.add(filePath);
    }
  }
  // Las dos consultas son procesos independientes: se lanzan a la vez.
  await Promise.all([
    targets.size > 0 ? runIconBatch([...targets]) : Promise.resolve(),
    packaged.length > 0 ? resolvePackagedAppLogos(packaged) : Promise.resolve(),
  ]);
  if (process.env.CYBERTRAY_ICON_DEBUG) {
    console.log(`[icons] prefetch targets=${targets.size} packaged=${packaged.length} ms=${Date.now() - startedAt}`);
  }
}

/**
 * Iconos genéricos de Windows. Hay dos y ninguno identifica a la app, además de
 * tapar el glifo vectorial que dibuja la interfaz:
 *
 * - la página blanca con la flecha de acceso (un `.lnk` sin destino resoluble);
 * - la ventana genérica de aplicación (un `.exe` sin recursos de icono).
 *
 * La referencia se calcula una sola vez por sesión creando un `.lnk` de prueba
 * hacia un ejecutable inexistente y un `.exe` vacío: así el icono comparado es
 * exactamente el que devolvería Windows en esta máquina y en este tema.
 */
// La línea base se comparte como promesa, no como resultado ya calculado: el
// escáner de importación resuelve los archivos con seis workers en paralelo, y
// con un simple `Set` cada worker entraba antes de que el primero terminara,
// creaba y borraba su propio `.lnk` de prueba y los demás se quedaban sin icono
// que leer (línea base vacía → no se descartaba ningún genérico).
let genericShortcutIconHashesPromise: Promise<Set<string>> | null = null;

function hashNativeImageBitmap(icon: Electron.NativeImage): string {
  return crypto.createHash('sha1').update(icon.toBitmap()).digest('hex');
}

/**
 * Extrae el icono asociado a un archivo con System.Drawing. Es la única vía que
 * devuelve el logo real de ejecutables cuyo icono `app.getFileIcon` no sabe
 * leer (varias apps Electron y Tauri de esta máquina caen aquí).
 */
async function extractIconPngWithPowerShell(targetPath: string): Promise<Buffer | null> {
  const escapedPath = String(targetPath).replace(/'/g, "''");
  const psScript = `Add-Type -AssemblyName System.Drawing; $icon=[System.Drawing.Icon]::ExtractAssociatedIcon('${escapedPath}'); if ($icon) { $bmp=$icon.ToBitmap(); $tmp=[System.IO.Path]::GetTempFileName()+'.png'; $bmp.Save($tmp,[System.Drawing.Imaging.ImageFormat]::Png); Write-Output $tmp; $icon.Dispose(); $bmp.Dispose() }`;
  const { stdout } = await execFileAsync('powershell', ['-NoProfile', '-Command', psScript], {
    windowsHide: true,
    timeout: 8000,
    encoding: 'utf-8',
  });
  const outPath = String(stdout || '').trim();
  if (!outPath || !fs.existsSync(outPath)) return null;
  const buffer = fs.readFileSync(outPath);
  try { fs.unlinkSync(outPath); } catch { /* ignore */ }
  return buffer.length > 100 ? buffer : null;
}

async function computeGenericShortcutIconHashes(): Promise<Set<string>> {
  const startedAt = Date.now();
  const hashes = new Set<string>();
  const stamp = `${process.pid}-${Date.now()}`;
  const tempDir = app.getPath('temp');
  const probeLnk = path.join(tempDir, `cybertray-icon-probe-${stamp}.lnk`);
  const probeExe = path.join(tempDir, `cybertray-icon-probe-${stamp}.exe`);
  const pngLnk32 = path.join(tempDir, `cybertray-icon-probe-${stamp}-lnk32.png`);
  const pngExe32 = path.join(tempDir, `cybertray-icon-probe-${stamp}-exe32.png`);
  const pngLnk256 = path.join(tempDir, `cybertray-icon-probe-${stamp}-lnk256.png`);
  const pngExe256 = path.join(tempDir, `cybertray-icon-probe-${stamp}-exe256.png`);
  const outputs = [pngLnk32, pngExe32, pngLnk256, pngExe256];
  try {
    // Un único proceso: crea las dos sondas y extrae las cuatro variantes. Antes
    // se lanzaba uno por sonda y por vía, y ese arranque bloqueaba a los seis
    // workers del escáner durante varios segundos.
    const escapedLnk = probeLnk.replace(/'/g, "''");
    const script = [
      `$lnk = '${escapedLnk}'`,
      `$exe = '${probeExe.replace(/'/g, "''")}'`,
      `$s = New-Object -ComObject WScript.Shell`,
      `$l = $s.CreateShortcut($lnk)`,
      `$l.TargetPath = 'C:\\__cybertray_missing_target__.exe'`,
      `$l.Save()`,
      `[System.IO.File]::WriteAllBytes($exe, [byte[]]@())`,
      `Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'`,
      ICON_EXTRACT_TYPES.trim(),
      `'@`,
      `Add-Type -AssemblyName System.Drawing`,
      `try { [CybertrayIcon]::Save($lnk, ${ICON_EXTRACT_SIZE}, '${pngLnk256.replace(/\\/g, '\\\\')}') } catch { }`,
      `try { [CybertrayIcon]::Save($exe, ${ICON_EXTRACT_SIZE}, '${pngExe256.replace(/\\/g, '\\\\')}') } catch { }`,
      `foreach ($pair in @(@($lnk, '${pngLnk32.replace(/\\/g, '\\\\')}'), @($exe, '${pngExe32.replace(/\\/g, '\\\\')}'))) {`,
      `  try {`,
      `    $icon = [System.Drawing.Icon]::ExtractAssociatedIcon($pair[0])`,
      `    if ($icon) { $bmp = $icon.ToBitmap(); $bmp.Save($pair[1], [System.Drawing.Imaging.ImageFormat]::Png); $icon.Dispose(); $bmp.Dispose() }`,
      `  } catch { }`,
      `}`,
    ].join('\n');
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    await execFileAsync('powershell', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded,
    ], { windowsHide: true, timeout: 20_000 });

    // Rasterización de Chromium, que no coincide con la de System.Drawing.
    for (const probe of [probeLnk, probeExe]) {
      if (!fs.existsSync(probe)) continue;
      for (const size of ['large', 'normal'] as const) {
        const icon = await app.getFileIcon(probe, { size });
        if (icon && !icon.isEmpty()) hashes.add(hashNativeImageBitmap(icon));
      }
    }

    // Rasterización de System.Drawing, en 32 px y en 256 px.
    for (const output of outputs) {
      try {
        if (!fs.existsSync(output)) continue;
        const png = fs.readFileSync(output);
        if (png.length <= 100) continue;
        const icon = nativeImage.createFromBuffer(png);
        if (!icon.isEmpty()) hashes.add(hashNativeImageBitmap(icon));
      } catch { /* sin referencia para esta vía */ }
    }
  } catch {
    // Sin línea base no se descarta nada: mejor un icono genérico que ninguno.
  } finally {
    for (const probe of [probeLnk, probeExe, ...outputs]) {
      try { fs.unlinkSync(probe); } catch { /* ignore */ }
    }
  }
  if (hashes.size === 0) {
    // Un fallo no se memoriza: la siguiente resolución lo vuelve a intentar.
    genericShortcutIconHashesPromise = null;
  }
  if (process.env.CYBERTRAY_ICON_DEBUG) {
    console.log(`[icons] baseline hashes=${hashes.size} ms=${Date.now() - startedAt} ${[...hashes].join(',')}`);
  }
  return hashes;
}

function getGenericShortcutIconHashes(): Promise<Set<string>> {
  if (!genericShortcutIconHashesPromise) {
    genericShortcutIconHashesPromise = computeGenericShortcutIconHashes();
  }
  return genericShortcutIconHashesPromise;
}

async function isGenericShortcutIcon(icon: Electron.NativeImage): Promise<boolean> {
  if (!icon || icon.isEmpty()) return true;
  const baseline = await getGenericShortcutIconHashes();
  if (baseline.size === 0) return false;
  return baseline.has(hashNativeImageBitmap(icon));
}

function persistDataUrlIfNeeded(iconPath: string, key: string): string {
  if (!iconPath || typeof iconPath !== 'string') return iconPath || '';
  if (!iconPath.startsWith('data:')) return iconPath;
  const match = iconPath.match(/^data:image\/[\w+.-]+;base64,(.+)$/);
  if (!match) return iconPath;
  try {
    return persistPngBuffer(Buffer.from(match[1], 'base64'), key);
  } catch (err) {
    console.warn('Failed to persist data-URL icon:', err);
    return iconPath;
  }
}

function persistShortcutIconsInPlace(shortcuts?: any[]): any[] | undefined {
  if (!Array.isArray(shortcuts)) return shortcuts;
  return shortcuts.map((s: any) => {
    if (s?.iconPath && String(s.iconPath).startsWith('data:')) {
      return { ...s, iconPath: persistDataUrlIfNeeded(s.iconPath, String(s.id || iconKeyForPath(s.path || 'icon'))) };
    }
    return s;
  });
}

function localResourceToFsPath(iconPath: string): string | null {
  if (!iconPath || typeof iconPath !== 'string') return null;
  if (iconPath.startsWith('data:')) return null;
  if (iconPath.startsWith('http://') || iconPath.startsWith('https://')) return null;

  let filePath = iconPath;
  if (iconPath.startsWith('local-resource:')) {
    filePath = decodeURIComponent(iconPath.replace(/^local-resource:\/\/\/?/i, ''));
  }
  filePath = path.normalize(filePath);
  if (process.platform === 'win32' && filePath.startsWith('\\')) {
    filePath = filePath.substring(1);
  }
  return fs.existsSync(filePath) ? filePath : null;
}

function embedIconsInShortcuts(shortcuts: any[]): any[] {
  return shortcuts.map((s: any) => {
    const fsPath = localResourceToFsPath(s?.iconPath);
    if (!fsPath) return s;
    try {
      const buf = fs.readFileSync(fsPath);
      if (buf.length < 32) return s;
      const ext = path.extname(fsPath).toLowerCase();
      const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.webp' ? 'image/webp' : 'image/png';
      return { ...s, iconPath: `data:${mime};base64,${buf.toString('base64')}` };
    } catch {
      return s;
    }
  });
}

function embedIconsInBackupPayload(jsonData: string): string {
  try {
    const parsed = JSON.parse(jsonData);
    if (Array.isArray(parsed.shortcuts)) {
      parsed.shortcuts = embedIconsInShortcuts(parsed.shortcuts);
    }
    if (Array.isArray(parsed.shortcutsList)) {
      parsed.shortcutsList = embedIconsInShortcuts(parsed.shortcutsList);
    }
    if (parsed.config && Array.isArray(parsed.config.shortcutsList)) {
      parsed.config.shortcutsList = embedIconsInShortcuts(parsed.config.shortcutsList);
    }
    // Salvaguarda: el PIN de la bóveda nunca debe acabar en un archivo de backup.
    if (parsed.config && typeof parsed.config === 'object') {
      delete parsed.config.vaultPin;
      delete parsed.config.vaultPinHash;
      delete parsed.config.vaultPinSalt;
    }
    return JSON.stringify(parsed, null, 2);
  } catch {
    return jsonData;
  }
}

function migrateConfigIconsToDisk() {
  const migrated = persistShortcutIconsInPlace(config.shortcutsList);
  if (!migrated || migrated === config.shortcutsList) return;
  const changed = migrated.some((s: any, i: number) => s.iconPath !== config.shortcutsList?.[i]?.iconPath);
  if (!changed) return;
  config.shortcutsList = migrated;
  try {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf-8');
    console.log(`[CyberTray] Migrated ${migrated.filter((s: any) => String(s.iconPath || '').startsWith('local-resource:')).length} shortcut icons to disk`);
  } catch (err) {
    console.error('Error migrating shortcut icons to disk:', err);
  }
}

/**
 * Los `.url` sin icono propio comparten el globo genérico de Windows, copiado
 * byte a byte en cada acceso. Si dos accesos web tienen exactamente el mismo
 * icono es que ninguno aporta información: se vacía para que la interfaz
 * dibuje el suyo. Idempotente: sin iconos repetidos no toca nada.
 */
function migrateGenericUrlIcons(): void {
  const list: any[] = Array.isArray(config.shortcutsList) ? config.shortcutsList : [];
  const candidates = list.filter(item => isUrlPath(item?.path) && localResourceToFsPath(item?.iconPath));
  if (candidates.length < 2) return;

  const buckets = new Map<string, any[]>();
  for (const item of candidates) {
    const file = localResourceToFsPath(item.iconPath);
    if (!file) continue;
    try {
      const hash = crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex');
      const bucket = buckets.get(hash);
      if (bucket) bucket.push(item);
      else buckets.set(hash, [item]);
    } catch {
      // Icono ilegible: se deja como está antes que romper el arranque.
    }
  }

  let cleared = 0;
  for (const bucket of buckets.values()) {
    if (bucket.length < 2) continue;
    for (const item of bucket) {
      item.iconPath = '';
      cleared += 1;
    }
  }
  if (cleared === 0) return;

  try {
    saveConfig({ shortcutsList: list });
    console.log(`[CyberTray] Cleared ${cleared} generic web icons`);
  } catch (err) {
    console.error('Error clearing generic web icons:', err);
  }
}

/**
 * Text for the native Windows dialogs (edit menu, file pickers). They are the
 * only part of the UI that never reaches the renderer, so they carry their own
 * table instead of reading the renderer catalog.
 */
export interface NativeStrings {
  cut: string;
  copy: string;
  paste: string;
  delete: string;
  selectAll: string;
  executables: string;
  allFiles: string;
  images: string;
  audioFiles: string;
  exportTitle: string;
  importTitle: string;
  selectBackground: string;
  selectSound: string;
  selectFolder: string;
  vaultFolder: string;
  backupFolder: string;
  storeApp: string;
}

const NATIVE_TRANSLATIONS: Record<string, NativeStrings> = {
  en: {
    cut: 'Cut',
    copy: 'Copy',
    paste: 'Paste',
    delete: 'Delete',
    selectAll: 'Select All',
    executables: 'Executables',
    allFiles: 'All Files',
    images: 'Images',
    audioFiles: 'Audio Files',
    exportTitle: 'Export Configuration',
    importTitle: 'Import Configuration',
    selectBackground: 'Select background image',
    selectSound: 'Select sound file',
    selectFolder: 'Select folder',
    vaultFolder: 'Select vault folder',
    backupFolder: 'Select backup folder',
    storeApp: 'Microsoft Store app',
  },
  es: {
    cut: 'Cortar',
    copy: 'Copiar',
    paste: 'Pegar',
    delete: 'Eliminar',
    selectAll: 'Seleccionar todo',
    executables: 'Ejecutables',
    allFiles: 'Todos los archivos',
    images: 'Imágenes',
    audioFiles: 'Archivos de audio',
    exportTitle: 'Exportar Configuración',
    importTitle: 'Importar Configuración',
    selectBackground: 'Seleccionar imagen de fondo',
    selectSound: 'Seleccionar archivo de sonido',
    selectFolder: 'Seleccionar carpeta',
    storeApp: 'App de Microsoft Store',
    vaultFolder: 'Seleccionar carpeta de la bóveda',
    backupFolder: 'Seleccionar carpeta de respaldos',
  },
  de: {
    cut: 'Ausschneiden',
    copy: 'Kopieren',
    paste: 'Einfügen',
    delete: 'Löschen',
    selectAll: 'Alles auswählen',
    executables: 'Programme',
    allFiles: 'Alle Dateien',
    images: 'Bilder',
    audioFiles: 'Audiodateien',
    exportTitle: 'Konfiguration exportieren',
    importTitle: 'Konfiguration importieren',
    selectBackground: 'Hintergrundbild auswählen',
    selectSound: 'Audiodatei auswählen',
    selectFolder: 'Ordner auswählen',
    vaultFolder: 'Dateien-Ordner auswählen',
    backupFolder: 'Sicherungsordner auswählen',
    storeApp: 'Microsoft-Store-App',
  },
  fr: {
    cut: 'Couper',
    copy: 'Copier',
    paste: 'Coller',
    delete: 'Supprimer',
    selectAll: 'Tout sélectionner',
    executables: 'Exécutables',
    allFiles: 'Tous les fichiers',
    images: 'Images',
    audioFiles: 'Fichiers audio',
    exportTitle: 'Exporter la configuration',
    importTitle: 'Importer la configuration',
    selectBackground: "Choisir une image d'arrière-plan",
    selectSound: 'Choisir un fichier audio',
    selectFolder: 'Choisir un dossier',
    vaultFolder: 'Choisir le dossier Fichiers',
    backupFolder: 'Choisir le dossier de sauvegarde',
    storeApp: 'Application Microsoft Store',
  },
  it: {
    cut: 'Taglia',
    copy: 'Copia',
    paste: 'Incolla',
    delete: 'Elimina',
    selectAll: 'Seleziona tutto',
    executables: 'Eseguibili',
    allFiles: 'Tutti i file',
    images: 'Immagini',
    audioFiles: 'File audio',
    exportTitle: 'Esporta configurazione',
    importTitle: 'Importa configurazione',
    selectBackground: 'Seleziona immagine di sfondo',
    selectSound: 'Seleziona file audio',
    selectFolder: 'Seleziona cartella',
    vaultFolder: 'Seleziona cartella File',
    backupFolder: 'Seleziona cartella dei backup',
    storeApp: 'App di Microsoft Store',
  },
  pt: {
    cut: 'Recortar',
    copy: 'Copiar',
    paste: 'Colar',
    delete: 'Excluir',
    selectAll: 'Selecionar tudo',
    executables: 'Executáveis',
    allFiles: 'Todos os arquivos',
    images: 'Imagens',
    audioFiles: 'Arquivos de áudio',
    exportTitle: 'Exportar configuração',
    importTitle: 'Importar configuração',
    selectBackground: 'Selecionar imagem de fundo',
    selectSound: 'Selecionar arquivo de áudio',
    selectFolder: 'Selecionar pasta',
    vaultFolder: 'Selecionar pasta de Arquivos',
    backupFolder: 'Selecionar pasta de backups',
    storeApp: 'App da Microsoft Store',
  },
};

function nativeStrings(): NativeStrings {
  return NATIVE_TRANSLATIONS[resolveLanguage(config.language)] || NATIVE_TRANSLATIONS.en;
}

type TrayRecentItem = {
  name: string;
  path: string;
  isAdmin?: boolean;
  iconPath?: string;
  arguments?: string;
  cwd?: string;
};

let trayRecents: TrayRecentItem[] = [];
let lastTrayRecentsKey = '';
const recentIconCache = new Map<string, Electron.NativeImage>();

function loadRecentIcon(iconPath?: string): Electron.NativeImage | undefined {
  if (!iconPath) return undefined;

  let sourceKey = iconPath;
  let image: Electron.NativeImage;

  if (/^data:image\//i.test(iconPath)) {
    const cached = recentIconCache.get(sourceKey);
    if (cached) return cached;
    image = nativeImage.createFromDataURL(iconPath);
  } else if (/^local-resource:\/\//i.test(iconPath)) {
    let filePath = iconPath
      .replace(/^local-resource:\/\//i, '')
      .split(/[?#]/, 1)[0];
    try {
      filePath = decodeURIComponent(filePath);
    } catch {
      return undefined;
    }
    if (/^\/[A-Za-z]:[\\/]/.test(filePath)) filePath = filePath.slice(1);
    filePath = filePath.replace(/\//g, path.sep);
    const cacheVersion = iconPath.match(/[?#].*$/)?.[0] || '';
    sourceKey = `${filePath}${cacheVersion}`;
    const cached = recentIconCache.get(sourceKey);
    if (cached) return cached;
    if (!fs.existsSync(filePath)) return undefined;
    image = nativeImage.createFromPath(filePath);
  } else {
    if (!path.isAbsolute(iconPath) || !fs.existsSync(iconPath)) return undefined;
    sourceKey = iconPath;
    const cached = recentIconCache.get(sourceKey);
    if (cached) return cached;
    image = nativeImage.createFromPath(iconPath);
  }

  if (image.isEmpty()) return undefined;
  const sized = image.resize({ width: 16, height: 16 });
  if (sized.isEmpty()) return undefined;
  recentIconCache.set(sourceKey, sized);
  return sized;
}

function setTrayRecents(items: unknown[]): void {
  const next: TrayRecentItem[] = [];
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const itemPath = typeof item.path === 'string' ? item.path.trim() : '';
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    const iconPath = typeof item.iconPath === 'string' ? item.iconPath.trim() : '';
    const args = typeof item.arguments === 'string' ? item.arguments : '';
    const cwd = typeof item.cwd === 'string' ? item.cwd : '';
    if (!itemPath || !name) continue;
    next.push({
      name: name.slice(0, 80),
      path: itemPath,
      isAdmin: !!item.isAdmin,
      ...(iconPath ? { iconPath } : {}),
      ...(args ? { arguments: args } : {}),
      ...(cwd ? { cwd } : {}),
    });
    if (next.length >= 10) break;
  }
  const key = JSON.stringify(next);
  if (key === lastTrayRecentsKey) return;
  lastTrayRecentsKey = key;
  trayRecents = next;
  rebuildTrayMenu();
}

/**
 * Protocolo de un destino (`steam://`, `https://`, `mailto:`), o cadena vacía si
 * es una ruta. Se exigen dos letras o más para no confundir la unidad `C:`.
 */
function protocolScheme(target: string): string {
  const match = String(target || '').trim().match(/^([a-z][a-z0-9+.\-]+):/i);
  return match ? match[1].toLowerCase() : '';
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
      // EncodedCommand evita construir la línea de comandos con comillas:
      // un destino con `"` rompía el entrecomillado y podía colar argumentos.
      const encoded = Buffer.from(command, 'utf16le').toString('base64');
      exec(`powershell -NoProfile -EncodedCommand ${encoded}`, { windowsHide: true });
    } else {
      // shell.openPath resuelve con un mensaje de error (o cadena vacía si fue bien).
      const failure = await shell.openPath(target);
      if (failure) {
        return { success: false, error: failure };
      }
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || err };
  }
}

function launchShortcutFromTray(item: TrayRecentItem): void {
  void (async () => {
    try {
      const res = await launchAppInternal(item.path, item.isAdmin, item.arguments, item.cwd);
      if (!res || res.success === false) {
        return;
      }
      trayRecents = [item, ...trayRecents.filter(r => r.path !== item.path)].slice(0, 10);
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

const TRAY_MENU_CARD_WIDTH = 292;
const TRAY_MENU_FLYOUT_WIDTH = 292;
const TRAY_MENU_FLYOUT_GAP = 4;
const TRAY_MENU_FLYOUT_SPAN = TRAY_MENU_FLYOUT_GAP + TRAY_MENU_FLYOUT_WIDTH;
const TRAY_MENU_SHADOW_PAD = 24;
const TRAY_MENU_WINDOW_WIDTH = TRAY_MENU_CARD_WIDTH + TRAY_MENU_FLYOUT_SPAN + 2 * TRAY_MENU_SHADOW_PAD;
const TRAY_MENU_EST_HEIGHT = 520;

let trayMenuWin: BrowserWindow | null = null;
let trayMenuLoaded = false;
let trayMenuPrewarmTimer: NodeJS.Timeout | null = null;
let trayMenuAnchor: any = null;
let trayMenuHideTimer: NodeJS.Timeout | null = null;
let trayMenuShowPending = false;
let trayMenuShowFallback: NodeJS.Timeout | null = null;
let trayMenuPendingGeo: Electron.Rectangle | null = null;
let trayMenuLastShown = 0;
let mainViewHeight = TRAY_MENU_EST_HEIGHT;
let lastTrayMenuHeight = TRAY_MENU_EST_HEIGHT;
let trayMenuFlyoutSide: 'left' | 'right' = 'left';
let trayMenuVerticalAlign: 'bottom' | 'top' = 'bottom';

function getTrayMenuHtmlPath(): string {
  const candidates = [
    path.join(__dirname, '../public/tray/tray-menu.html'),
    path.join(__dirname, '../dist/tray/tray-menu.html'),
    path.join(app.getAppPath(), 'public/tray/tray-menu.html'),
    path.join(app.getAppPath(), 'dist/tray/tray-menu.html'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return candidates[0];
}

function trayMenuGeometry(iconBounds: any, _windowW: number, windowH: number) {
  let b = (iconBounds && typeof iconBounds.x === 'number')
    ? { x: iconBounds.x, y: iconBounds.y, width: iconBounds.width || 0, height: iconBounds.height || 0 }
    : null;
  if (!b) {
    let p: any = null;
    try { p = screen.getCursorScreenPoint(); } catch (_) { p = { x: 0, y: 0 }; }
    b = { x: p.x, y: p.y, width: 0, height: 0 };
  }
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  let display: any;
  try { display = screen.getDisplayNearestPoint({ x: cx, y: cy }); }
  catch (_) { display = screen.getPrimaryDisplay(); }
  const work = (display && display.workArea) || { x: 0, y: 0, width: TRAY_MENU_WINDOW_WIDTH, height: windowH };

  const gap = 4;
  const pad = TRAY_MENU_SHADOW_PAD;
  const cardW = TRAY_MENU_CARD_WIDTH;
  const cardH = windowH - 2 * pad;

  let cardX: number, cardY: number;
  let verticalAlign: 'bottom' | 'top' = 'bottom';
  const dLeft = cx - work.x;
  const dRight = (work.x + work.width) - cx;
  const dTop = cy - work.y;
  const dBottom = (work.y + work.height) - cy;

  if (dBottom <= dLeft && dBottom <= dRight && dBottom <= dTop) {
    cardX = cx - cardW / 2;
    cardY = b.y - gap - cardH;
    verticalAlign = 'bottom';
  } else if (dTop <= dLeft && dTop <= dRight) {
    cardX = cx - cardW / 2;
    cardY = b.y + b.height + gap;
    verticalAlign = 'top';
  } else if (dLeft <= dRight) {
    cardX = b.x + b.width + gap;
    cardY = cy - cardH / 2;
    verticalAlign = 'bottom';
  } else {
    cardX = b.x - gap - cardW;
    cardY = cy - cardH / 2;
    verticalAlign = 'bottom';
  }

  cardX = Math.min(Math.max(cardX, work.x + 4), work.x + work.width - cardW - 4);
  cardY = Math.min(Math.max(cardY, work.y + 4), work.y + work.height - cardH - 4);

  const spaceLeft = cardX - work.x;
  const spaceRight = (work.x + work.width) - (cardX + cardW);
  const preferLeft = cx >= work.x + work.width / 2;
  const flyoutSide: 'left' | 'right' = preferLeft
    ? ((spaceLeft >= TRAY_MENU_FLYOUT_SPAN || spaceLeft >= spaceRight) ? 'left' : 'right')
    : ((spaceRight >= TRAY_MENU_FLYOUT_SPAN || spaceRight >= spaceLeft) ? 'right' : 'left');

  const mainWindowX = cardX - pad;
  const rawWindowX = flyoutSide === 'left' ? mainWindowX - TRAY_MENU_FLYOUT_SPAN : mainWindowX;
  const minWindowX = work.x - pad;
  const maxWindowX = Math.max(minWindowX, work.x + work.width + pad - TRAY_MENU_WINDOW_WIDTH);
  const windowX = Math.min(Math.max(rawWindowX, minWindowX), maxWindowX);
  const minWindowY = work.y - pad;
  const maxWindowY = Math.max(minWindowY, work.y + work.height + pad - windowH);
  const windowY = Math.min(Math.max(cardY - pad, minWindowY), maxWindowY);

  trayMenuFlyoutSide = flyoutSide;
  trayMenuVerticalAlign = verticalAlign;

  return { x: Math.round(windowX), y: Math.round(windowY), width: Math.round(TRAY_MENU_WINDOW_WIDTH), height: Math.round(windowH) };
}

/**
 * Las ventanas de la app nunca navegan y nunca abren ventanas: un enlace web
 * sale por el navegador del usuario y cualquier otra cosa se descarta. Sin
 * esto, un renderer comprometido podría montar una página remota con el
 * preload puesto.
 */
function lockNavigation(win: BrowserWindow): void {
  const openWebLink = (url: string): void => {
    try {
      const target = new URL(url);
      if (target.protocol === 'https:' || target.protocol === 'http:') {
        void shell.openExternal(target.toString());
      }
    } catch {
      /* ignora lo que no sea una URL entregable al navegador */
    }
  };
  win.webContents.setWindowOpenHandler(({ url }) => {
    openWebLink(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    event.preventDefault();
    openWebLink(url);
  });
}

function ensureTrayMenuWin(): BrowserWindow {
  if (trayMenuWin && !trayMenuWin.isDestroyed()) return trayMenuWin;

  trayMenuLoaded = false;
  const windowW = TRAY_MENU_WINDOW_WIDTH;
  const win = new BrowserWindow({
    width: windowW,
    height: TRAY_MENU_EST_HEIGHT,
    show: false,
    frame: false,
    thickFrame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: true,
    paintWhenInitiallyHidden: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  trayMenuWin = win;

  win.setAlwaysOnTop(true, 'pop-up-menu');
  lockNavigation(win);
  win.loadFile(getTrayMenuHtmlPath()).catch((error) => {
    console.error('[TRAY] the tray menu failed to load:', error);
  });

  // Un renderer que muere no deja menú muerto: la ventana se suelta y la
  // siguiente apertura la construye de nuevo.
  win.webContents.on('render-process-gone', (_event, details) => {
    if (details.reason === 'clean-exit') return;
    console.error('[TRAY] tray menu renderer gone:', details.reason);
    if (!win.isDestroyed()) win.destroy();
  });

  win.on('blur', () => {
    if (trayMenuHideTimer) return;
    if (Date.now() - trayMenuLastShown < 250) return;
    trayMenuHideTimer = setTimeout(() => {
      trayMenuHideTimer = null;
      hideCustomTrayMenu();
    }, 120);
  });

  win.on('closed', () => {
    if (trayMenuWin === win) {
      trayMenuWin = null;
      trayMenuLoaded = false;
    }
  });

  win.webContents.once('did-finish-load', () => {
    if (trayMenuWin !== win || win.isDestroyed()) return;
    trayMenuLoaded = true;
    win.webContents.send('tray-menu-state', { ...buildTrayMenuState(true), prepareReveal: trayMenuShowPending });
  });

  return win;
}

function schedulePrewarmTrayMenuWin(): void {
  if (trayMenuPrewarmTimer) { clearTimeout(trayMenuPrewarmTimer); trayMenuPrewarmTimer = null; }
  if (isQuitting || !tray || tray.isDestroyed()) return;
  trayMenuPrewarmTimer = setTimeout(() => {
    trayMenuPrewarmTimer = null;
    if (isQuitting || !tray || tray.isDestroyed() || trayMenuWin) return;
    try { ensureTrayMenuWin(); } catch { /* ignore */ }
  }, 80);
}

function buildTrayMenuState(resetView = false) {
  const lang = resolveLanguage(config.language);
  return {
    version: app.getVersion(),
    lang,
    htmlLang: htmlLang(config.language),
    isVisible: isShelfCurrentlyOpen(),
    shortcut: config.shortcut || '',
    recents: trayRecents.map((item, index) => {
      const icon = loadRecentIcon(item.iconPath);
      return {
        index,
        name: item.name,
        path: item.path,
        // El tooltip nativo del menú muestra el destino; un AUMID ahí es un
        // identificador incomprensible, así que las apps de Store muestran su
        // origen.
        title: isStoreAppUserModelId(item.path) ? nativeStrings().storeApp : item.path,
        icon: icon ? icon.toDataURL() : '',
      };
    }),
    flyoutSide: trayMenuFlyoutSide,
    verticalAlign: trayMenuVerticalAlign,
    resetView,
  };
}

function resolveTrayAnchor(eventBounds?: any): { x: number; y: number; width: number; height: number } {
  let cursor: { x: number; y: number } | null = null;
  try { cursor = screen.getCursorScreenPoint(); } catch { cursor = null; }
  const nearCursor = (r: { x: number; y: number; width: number; height: number }): boolean => {
    if (!cursor) return true;
    const cx = r.x + r.width / 2;
    const cy = r.y + r.height / 2;
    return Math.abs(cx - cursor.x) <= 80 && Math.abs(cy - cursor.y) <= 80;
  };
  if (eventBounds && typeof eventBounds.x === 'number' && (eventBounds.width || eventBounds.height)) {
    const r = { x: eventBounds.x, y: eventBounds.y, width: eventBounds.width || 0, height: eventBounds.height || 0 };
    if (nearCursor(r)) return r;
  }
  try {
    const tb = tray?.getBounds();
    if (tb && typeof tb.x === 'number' && (tb.width > 0 || tb.height > 0)) {
      const r = { x: tb.x, y: tb.y, width: tb.width, height: tb.height };
      if (nearCursor(r)) return r;
    }
  } catch { /* ignore */ }
  return cursor ? { x: cursor.x, y: cursor.y, width: 0, height: 0 } : { x: 0, y: 0, width: 0, height: 0 };
}

function boundsClose(a: Electron.Rectangle, b: Electron.Rectangle, tol = 2): boolean {
  return (
    Math.abs(a.x - b.x) <= tol &&
    Math.abs(a.y - b.y) <= tol &&
    Math.abs(a.width - b.width) <= tol &&
    Math.abs(a.height - b.height) <= tol
  );
}

function applyTrayBounds(win: BrowserWindow, geo: Electron.Rectangle): void {
  try {
    const before = win.getBounds();
    if (boundsClose(before, geo)) return;
    win.setBounds(geo, false);
    const after = win.getBounds();
    if (!boundsClose(after, geo)) {
      win.setBounds(geo, false);
    }
  } catch { /* ignore */ }
}

function revealTrayMenuWin() {
  if (!trayMenuWin || trayMenuWin.isDestroyed()) return;
  if (trayMenuShowFallback) { clearTimeout(trayMenuShowFallback); trayMenuShowFallback = null; }
  trayMenuShowPending = false;
  if (trayMenuPendingGeo) {
    applyTrayBounds(trayMenuWin, trayMenuPendingGeo);
  }
  trayMenuLastShown = Date.now();
  if (!trayMenuWin.isVisible()) {
    trayMenuWin.show();
  }
  trayMenuWin.focus();
  try {
    trayMenuWin.webContents.send('tray-menu-show');
  } catch { /* ignore */ }
}

function showCustomTrayMenu(eventBounds?: any) {
  if (!tray || tray.isDestroyed()) return;
  if (trayMenuHideTimer) { clearTimeout(trayMenuHideTimer); trayMenuHideTimer = null; }
  if (trayMenuPrewarmTimer) { clearTimeout(trayMenuPrewarmTimer); trayMenuPrewarmTimer = null; }
  if (trayMenuShowFallback) { clearTimeout(trayMenuShowFallback); trayMenuShowFallback = null; }

  // Never reuse a previously shown/hidden BrowserWindow: Chromium on Windows
  // suspends Viz while hidden and retains/evicts stale DirectComposition frames
  // across hide->show, causing 2nd-click flicker and cross-monitor side jumps.
  if (trayMenuWin && !trayMenuWin.isDestroyed() && trayMenuWin.isVisible()) {
    const stale = trayMenuWin;
    trayMenuWin = null;
    trayMenuLoaded = false;
    try { stale.destroy(); } catch { /* ignore */ }
  }

  trayMenuAnchor = resolveTrayAnchor(eventBounds);
  const windowW = TRAY_MENU_WINDOW_WIDTH;
  const initialH = mainViewHeight || lastTrayMenuHeight || TRAY_MENU_EST_HEIGHT;
  const geo = trayMenuGeometry(trayMenuAnchor, windowW, initialH);

  const w = ensureTrayMenuWin();
  if (!w || w.isDestroyed()) return;

  applyTrayBounds(w, geo);
  trayMenuPendingGeo = geo;

  trayMenuShowPending = true;
  trayMenuShowFallback = setTimeout(() => {
    trayMenuShowFallback = null;
    if (trayMenuShowPending) revealTrayMenuWin();
  }, 450);

  if (trayMenuLoaded) {
    w.webContents.send('tray-menu-state', { ...buildTrayMenuState(true), prepareReveal: true });
  }
}

function hideCustomTrayMenu() {
  if (trayMenuHideTimer) { clearTimeout(trayMenuHideTimer); trayMenuHideTimer = null; }
  if (trayMenuShowFallback) { clearTimeout(trayMenuShowFallback); trayMenuShowFallback = null; }
  if (trayMenuPrewarmTimer) { clearTimeout(trayMenuPrewarmTimer); trayMenuPrewarmTimer = null; }
  trayMenuShowPending = false;
  trayMenuPendingGeo = null;
  const win = trayMenuWin;
  trayMenuWin = null;
  trayMenuLoaded = false;
  if (win && !win.isDestroyed()) {
    try { win.destroy(); } catch { /* ignore */ }
  }
  schedulePrewarmTrayMenuWin();
}

// ── AVISO DEL VIGILANTE DE ESCRITORIO ──
//
// Ventana propia, no reutiliza la bandeja: la bandeja se oculta al perder el
// foco y el aviso debe poder quedarse mientras el usuario decide. Aparece sin
// activarse (`showInactive`) para no robar el foco a lo que estés haciendo.

const WATCHER_PROMPT_WIDTH = 392;
/** Alto del marco: cabecera, cuenta regresiva, selector de carpeta y botones. */
const WATCHER_PROMPT_CHROME = 148;
/** Fila extra que aparece cuando el lote no cabe entero en el aviso. */
const WATCHER_PROMPT_MORE_ROW = 28;
/** Alto de cada elemento listado. */
const WATCHER_PROMPT_ROW = 40;
const WATCHER_PROMPT_MARGIN = 12;

let watcherPromptWin: BrowserWindow | null = null;
let watcherPromptTimer: NodeJS.Timeout | null = null;
/** Solo lo que cabe en el aviso; la bandeja guarda el lote completo. */
let watcherPromptItems: ScannedShortcut[] = [];
/** Lote de la bandeja al que pertenece el aviso visible. */
let watcherPromptEntryId: string | null = null;
/** Elementos totales del lote, aunque el aviso solo muestre unos pocos. */
let watcherPromptTotal = 0;

function getWatcherPromptHtmlPath(): string {
  const candidates = [
    path.join(__dirname, '../public/watcher/watcher-prompt.html'),
    path.join(__dirname, '../dist/watcher/watcher-prompt.html'),
    path.join(app.getAppPath(), 'public/watcher/watcher-prompt.html'),
    path.join(app.getAppPath(), 'dist/watcher/watcher-prompt.html'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return candidates[0];
}

function watcherPromptHeight(itemCount: number, hasMore = false): number {
  return WATCHER_PROMPT_CHROME
    + (hasMore ? WATCHER_PROMPT_MORE_ROW : 0)
    + Math.max(1, itemCount) * WATCHER_PROMPT_ROW;
}

/** Esquina inferior derecha del monitor donde está el puntero. */
function watcherPromptBounds(itemCount: number, hasMore = false) {
  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor);
  const area = display.workArea;
  const height = watcherPromptHeight(itemCount, hasMore);
  return {
    x: area.x + area.width - WATCHER_PROMPT_WIDTH - WATCHER_PROMPT_MARGIN,
    y: area.y + area.height - height - WATCHER_PROMPT_MARGIN,
    width: WATCHER_PROMPT_WIDTH,
    height,
  };
}

/** Carpetas reales que se pueden elegir como destino del aviso. */
function watcherPromptFolders() {
  const folders = Array.isArray(config.categoriesList) ? config.categoriesList : [];
  return folders
    .filter((folder: any) => folder && folder.id && folder.id !== 'all' && folder.id !== 'vault')
    .map((folder: any) => ({
      id: String(folder.id),
      name: String(folder.name || folder.id),
      color: String(folder.color || ''),
    }));
}

function buildWatcherPromptState() {
  return {
    lang: resolveLanguage(config.language),
    htmlLang: htmlLang(config.language),
    seconds: readWatcherSettings(config).promptSeconds,
    total: watcherPromptTotal,
    items: watcherPromptItems.map(item => ({
      key: item.key,
      name: item.name,
      path: item.path,
      iconPath: item.iconPath || '',
      isStore: /^[^\\/]+_[a-z0-9]+!/i.test(item.path || ''),
    })),
    folders: watcherPromptFolders(),
    defaultFolderId: UNCATEGORIZED_ID,
  };
}

function ensureWatcherPromptWindow(): BrowserWindow {
  if (watcherPromptWin && !watcherPromptWin.isDestroyed()) return watcherPromptWin;

  watcherPromptWin = new BrowserWindow({
    width: WATCHER_PROMPT_WIDTH,
    height: watcherPromptHeight(1),
    show: false,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  watcherPromptWin.setAlwaysOnTop(true, 'screen-saver');
  lockNavigation(watcherPromptWin);
  watcherPromptWin.loadFile(getWatcherPromptHtmlPath()).catch((error) => {
    console.error('[WATCHER] the prompt failed to load:', error);
  });

  // Mismo trato que el menú: renderer muerto, ventana soltada y reconstruida
  // la próxima vez que el vigilante avise.
  watcherPromptWin.webContents.on('render-process-gone', (_event, details) => {
    if (details.reason === 'clean-exit') return;
    console.error('[WATCHER] prompt renderer gone:', details.reason);
    if (watcherPromptWin && !watcherPromptWin.isDestroyed()) watcherPromptWin.destroy();
  });

  watcherPromptWin.on('closed', () => {
    watcherPromptWin = null;
  });

  return watcherPromptWin;
}

function hideWatcherPrompt(): void {
  if (watcherPromptTimer) { clearTimeout(watcherPromptTimer); watcherPromptTimer = null; }
  watcherPromptItems = [];
  watcherPromptEntryId = null;
  watcherPromptTotal = 0;
  if (watcherPromptWin && !watcherPromptWin.isDestroyed() && watcherPromptWin.isVisible()) {
    watcherPromptWin.hide();
  }
}

const TRAY_PIN_TIP_WIDTH = 380;
const TRAY_PIN_TIP_HEIGHT = 360;
const TRAY_PIN_TIP_MARGIN = 12;

let trayPinTipWin: BrowserWindow | null = null;
let trayPinTipTimer: NodeJS.Timeout | null = null;
let trayPinTipAutomatic = true;

function getTrayPinTipHtmlPath(): string {
  const candidates = [
    path.join(__dirname, '../public/tray/tray-pin-tip.html'),
    path.join(__dirname, '../dist/tray/tray-pin-tip.html'),
    path.join(app.getAppPath(), 'public/tray/tray-pin-tip.html'),
    path.join(app.getAppPath(), 'dist/tray/tray-pin-tip.html'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return candidates[0];
}

function trayPinTipBounds(height = TRAY_PIN_TIP_HEIGHT) {
  const display = screen.getPrimaryDisplay();
  const area = display.workArea;
  const clampedH = Math.min(Math.max(Math.round(height || TRAY_PIN_TIP_HEIGHT), 260), Math.max(260, area.height - 24));
  return {
    x: area.x + area.width - TRAY_PIN_TIP_WIDTH - TRAY_PIN_TIP_MARGIN,
    y: area.y + area.height - clampedH - TRAY_PIN_TIP_MARGIN,
    width: TRAY_PIN_TIP_WIDTH,
    height: clampedH,
  };
}

function ensureTrayPinTipWindow(): BrowserWindow {
  if (trayPinTipWin && !trayPinTipWin.isDestroyed()) return trayPinTipWin;

  trayPinTipWin = new BrowserWindow({
    width: TRAY_PIN_TIP_WIDTH,
    height: TRAY_PIN_TIP_HEIGHT,
    show: false,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  trayPinTipWin.setAlwaysOnTop(true, 'pop-up-menu');
  lockNavigation(trayPinTipWin);
  trayPinTipWin.loadFile(getTrayPinTipHtmlPath()).catch((error) => {
    console.error('[PIN-TIP] the tray pin tip failed to load:', error);
  });

  trayPinTipWin.on('closed', () => {
    trayPinTipWin = null;
  });

  return trayPinTipWin;
}

function isOnboardingCompleted(): boolean {
  return Boolean(
    config.onboardingDone ||
    (Array.isArray(config.shortcutsList) && config.shortcutsList.length > 0),
  );
}

function showTrayPinTip(options: { automatic?: boolean } = {}): void {
  const automatic = options.automatic === true;
  if (automatic && (config.hasSeenTrayPinTip || !isOnboardingCompleted())) return;
  trayPinTipAutomatic = automatic;

  const win = ensureTrayPinTipWindow();
  win.setBounds(trayPinTipBounds(TRAY_PIN_TIP_HEIGHT));

  const reveal = () => {
    if (!trayPinTipWin || trayPinTipWin.isDestroyed()) return;
    trayPinTipWin.webContents.send('tray-pin-tip-state', {
      lang: resolveLanguage(config.language),
      theme: config.theme || 'cyan',
      automatic: trayPinTipAutomatic,
    });
    trayPinTipWin.showInactive();
  };

  if (win.webContents.isLoading()) {
    win.webContents.once('did-finish-load', reveal);
  } else {
    reveal();
  }
}

function hideTrayPinTip(): void {
  if (trayPinTipWin && !trayPinTipWin.isDestroyed() && trayPinTipWin.isVisible()) {
    trayPinTipWin.hide();
  }
}

function scheduleTrayPinTip(delayMs = 2200): void {
  if (trayPinTipTimer) {
    clearTimeout(trayPinTipTimer);
    trayPinTipTimer = null;
  }
  if (config.hasSeenTrayPinTip || !isOnboardingCompleted()) return;
  trayPinTipTimer = setTimeout(() => {
    trayPinTipTimer = null;
    if (!config.hasSeenTrayPinTip && isOnboardingCompleted()) {
      showTrayPinTip({ automatic: true });
    }
  }, delayMs);
}

/** Convierte un elemento detectado en una entrada de la bandeja. */
function toNotificationItem(item: ScannedShortcut): NotificationItem {
  return {
    key: item.key,
    name: item.name,
    path: item.path,
    iconPath: item.iconPath || '',
    source: watcherSourceFromId(item.sourceId),
    args: item.arguments || '',
    cwd: item.cwd || '',
  };
}

/**
 * Muestra el aviso. Si ya hay uno abierto se reemplaza: dos avisos apilados
 * serían peores que uno con la lista actualizada.
 *
 * El lote completo se guarda antes en la bandeja. El aviso enseña solo lo que
 * cabe, pero nada se pierde: lo que no entra (o lo que se cierra solo) sigue
 * en el centro de notificaciones.
 */
function showWatcherPrompt(items: ScannedShortcut[]): void {
  if (items.length === 0) return;

  const stored = pushNotificationItems(items.map(toNotificationItem));
  // Todo el lote ya estaba en la bandeja: no se vuelve a preguntar.
  if (!stored) return;

  const storedKeys = new Set(stored.items.map(item => item.key));
  const announced = items.filter(item => storedKeys.has(item.key));
  watcherPromptEntryId = stored.id;
  watcherPromptItems = limitWatcherItems(announced);
  watcherPromptTotal = announced.length;

  const win = ensureWatcherPromptWindow();
  const hasMore = watcherPromptTotal > watcherPromptItems.length;
  win.setBounds(watcherPromptBounds(watcherPromptItems.length, hasMore));

  const reveal = () => {
    if (!watcherPromptWin || watcherPromptWin.isDestroyed()) return;
    watcherPromptWin.webContents.send('watcher-prompt-state', buildWatcherPromptState());
    watcherPromptWin.showInactive();
    if (watcherPromptTimer) clearTimeout(watcherPromptTimer);
    const seconds = readWatcherSettings(config).promptSeconds;
    watcherPromptTimer = setTimeout(() => {
      watcherPromptTimer = null;
      // Cerrarse solo no equivale a leerlo: el lote se queda sin ver en el
      // centro y el contador de la campana lo recuerda.
      hideWatcherPrompt();
    }, seconds * 1000);
  };

  if (win.webContents.isLoading()) {
    win.webContents.once('did-finish-load', reveal);
  } else {
    reveal();
  }
}

/** Candidato a entrar en la librería, venga del aviso o del centro. */
interface LibraryCandidate {
  key: string;
  name: string;
  path: string;
  iconPath?: string;
  args?: string;
  cwd?: string;
}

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
  const validIds = new Set((config.categoriesList || []).map((folder: any) => String(folder?.id || '')));
  const folderId = validIds.has(requestedFolderId) && requestedFolderId !== 'all' && requestedFolderId !== 'vault'
    ? requestedFolderId
    : UNCATEGORIZED_ID;

  if (items.length === 0) return { added: 0, folderId, keys: [] };

  const list: any[] = Array.isArray(config.shortcutsList) ? [...config.shortcutsList] : [];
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

function updateCustomTrayMenuState() {
  if (trayMenuWin && !trayMenuWin.isDestroyed() && !trayMenuWin.webContents.isLoading()) {
    trayMenuWin.webContents.send('tray-menu-state', buildTrayMenuState(false));
  }
}

function rebuildTrayMenu(): void {
  if (!tray) return;
  tray.setToolTip(formatTrayTooltip(config.shortcut));
  updateCustomTrayMenuState();
}

// On Windows, pass the ICO as-is so Electron can pick the DPI-matching layer
// (16 at 100%, 20 at 125%, 24 at 150%, 32 at 200%). Resizing to 16x16 first
// throws those layers away and looks soft in the tray.
function getTrayIcon(): Electron.NativeImage {
  const iconPath = getAppIconPath();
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
      hideCustomTrayMenu();
      toggleShelf();
    });
    tray.on('right-click', (_event, bounds) => {
      if (trayMenuWin && trayMenuWin.isVisible()) hideCustomTrayMenu();
      else showCustomTrayMenu(bounds);
    });
    try {
      ensureTrayMenuWin();
    } catch (err: any) {
      console.warn('[TRAY] Failed to prewarm tray menu:', err?.message || err);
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
      // El PIN de la bóveda solo existe hasheado: nunca se persiste en claro.
      delete (config as { vaultPin?: unknown }).vaultPin;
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
    // Los ajustes de respaldo se normalizan al guardar: así el archivo nunca
    // contiene una frecuencia o una cantidad de copias fuera de las permitidas.
    config.autoBackupEnabled = config.autoBackupEnabled !== false;
    config.autoBackupHours = parseBackupHours(config.autoBackupHours);
    config.autoBackupKeep = parseBackupKeep(config.autoBackupKeep);
    config.autoBackupPath = normalizeBackupFolder(config.autoBackupPath);
    configRevision += 1;
    // Los atajos por acceso dependen de la lista de accesos: se re-registran
    // solo cuando algún atajo (o su destino) ha cambiado.
    const hotkeySignature = (list?: any[]) =>
      JSON.stringify((list || []).map((s: any) => `${s?.id ?? ''}:${s?.hotkey || ''}:${s?.path || ''}:${s?.arguments || ''}:${s?.cwd || ''}:${s?.isAdmin ? 1 : 0}`));
    if (hotkeySignature(previous.shortcutsList) !== hotkeySignature(config.shortcutsList)) {
      registerShortcutHotkeys(config.shortcutsList || []);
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
    const menuChanged =
      previous.language !== config.language ||
      previous.shortcut !== config.shortcut ||
      previous.showTaskbarIcon !== config.showTaskbarIcon ||
      previous.alwaysOnTop !== config.alwaysOnTop;
    if (menuChanged) {
      createTray();
    }

    const hotspotsChanged =
      previous.hotspotDelay !== config.hotspotDelay ||
      JSON.stringify(previous.hotspotCorners) !== JSON.stringify(config.hotspotCorners);
    if (hotspotsChanged) {
      startHotspotPolling();
    }

    // El vigilante se reconfigura solo si cambió algo que le afecte: encenderlo,
    // apagarlo o mover sus fuentes. Cambiar la duración del aviso no re-escanea.
    const watcherChanged =
      previous.watcherEnabled !== config.watcherEnabled ||
      previous.watcherWatchDesktop !== config.watcherWatchDesktop ||
      previous.watcherWatchStartMenu !== config.watcherWatchStartMenu ||
      previous.watcherWatchStore !== config.watcherWatchStore;
    if (watcherChanged) {
      startDesktopWatcherIfEnabled();
      if (!config.watcherEnabled) hideWatcherPrompt();
    }
    if (!previous.onboardingDone && config.onboardingDone === true && !config.hasSeenTrayPinTip) {
      scheduleTrayPinTip(1500);
    }
    return true;
  } catch (err) {
    console.error('Error saving config:', err);
    return false;
  }
}

function getVaultPath(): string {
  if (config.vaultPath && config.vaultPath.trim() !== '') {
    return config.vaultPath;
  }
  return path.join(app.getPath('userData'), 'CyberTray_files');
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
  registerShortcutHotkeys(config.shortcutsList || []);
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
      title: translateIn(config.language, 'notif_backup_failed_title'),
      detail: `${translateIn(config.language, 'notif_reason_label')}: ${payload.error}`,
      level: 'error',
      dedupeKey: 'backup-failed',
    });
  },
  onRestored: () => applyRestoredConfig(),
});

// ── HOTSPOTS & INPUT DESKTOP ──
let hotspotTimer: NodeJS.Timeout | null = null;
const hotspotGesture = new HotspotGesture();
let hotspotRevision = 0;
let windowsHotspotCursor: ReturnType<typeof createWindowsHotspotCursor> | null = null;
let screenLocked = false;
let systemSuspended = false;
const HOTSPOT_CORNER_THRESHOLD = 4;
const HOTSPOT_EXIT_THRESHOLD = 30;
let cachedDisplays: Electron.Display[] = [];
let shelfAnimationTimer: NodeJS.Timeout | null = null;
let shelfOpen = false;
let blurGuardUntil = 0;
let nextShowClickThrough = false;
let shelfClickThrough = false;

function updateCachedDisplays() {
  try {
    cachedDisplays = screen.getAllDisplays();
  } catch (e) {
    console.error('[MONITOR] Error updating cached displays:', e);
  }
}

// --- Monitores e Identificación ---
/** Special monitorId: open the shelf on the display under the cursor (hotkey / hotspot / tray). */
const MONITOR_FOLLOW_CURSOR = 'follow-cursor';

function getCursorDisplay(): Electron.Display {
  return screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
}

function isFollowCursorMonitorMode(): boolean {
  return config.monitorId === MONITOR_FOLLOW_CURSOR;
}

function getTargetDisplay(cursor?: Electron.Point): Electron.Display {
  if (isFollowCursorMonitorMode()) {
    return cursor ? screen.getDisplayNearestPoint(cursor) : getCursorDisplay();
  }
  const displays = screen.getAllDisplays();
  // 1. Intentar match exacto por ID
  if (config.monitorId) {
    const matched = displays.find(d => d.id.toString() === config.monitorId);
    if (matched) return matched;
  }
  // 2. Fallback: buscar por bounds guardados (por si Windows cambió el ID del display)
  const savedBounds = config.monitorBounds;
  if (savedBounds) {
    const fallback = displays.find(d =>
      d.bounds.x === savedBounds.x &&
      d.bounds.y === savedBounds.y &&
      d.bounds.width === savedBounds.width &&
      d.bounds.height === savedBounds.height
    );
    if (fallback) return fallback;
  }
  return screen.getPrimaryDisplay();
}

// ── POSICIONAMIENTO DE VENTANAS ──
function getShelfBounds(display: Electron.Display): Electron.Rectangle {
  const { x, y, width, height } = display.workArea;
  return { x, y, width, height };
}

/**
 * Size the visible client to the work area. On Windows, frameless windows keep
 * WS_THICKFRAME by default (~7px invisible DWM border), so setBounds(workArea)
 * leaves a desktop/taskbar peek on the edges. Content bounds + thickFrame:false
 * match what maximize() does in CyberLauncher without using maximize().
 */
function applyOverlayBounds(display?: Electron.Display) {
  if (!shelfWindow || shelfWindow.isDestroyed()) return;
  const wa = getShelfBounds(display ?? getTargetDisplay());
  // Si ya está en su sitio no se toca: mover o redimensionar una ventana
  // visible justo después de mostrarla provoca un parpadeo.
  try {
    const current = shelfWindow.getContentBounds();
    if (current.x === wa.x && current.y === wa.y && current.width === wa.width && current.height === wa.height) {
      return;
    }
  } catch { /* si no se puede leer, se aplica igualmente */ }
  try {
    shelfWindow.setResizable(true);
    shelfWindow.setContentBounds(wa, false);
    const got = shelfWindow.getContentBounds();
    const dx = wa.x - got.x;
    const dy = wa.y - got.y;
    const dw = wa.width - got.width;
    const dh = wa.height - got.height;
    if (dx || dy || dw || dh) {
      shelfWindow.setContentBounds({
        x: got.x + dx,
        y: got.y + dy,
        width: Math.max(1, got.width + dw),
        height: Math.max(1, got.height + dh),
      }, false);
    }
  } catch {
    try {
      shelfWindow.setBounds(wa, false);
    } catch { /* ignore */ }
  } finally {
    try {
      shelfWindow.setResizable(false);
    } catch { /* ignore */ }
  }
}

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

function createWindows() {
  const targetDisplay = getTargetDisplay();
  const shelfBounds = getShelfBounds(targetDisplay);

  // Ventana Principal: CyberTray Shelf
  shelfWindow = new BrowserWindow({
    width: shelfBounds.width,
    height: shelfBounds.height,
    x: shelfBounds.x,
    y: shelfBounds.y,
    frame: false,
    transparent: false,
    thickFrame: false,
    hasShadow: false,
    backgroundColor: '#070b13',
    alwaysOnTop: config.alwaysOnTop,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: !config.showTaskbarIcon,
    show: false,
    icon: getAppIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.mjs'),
      nodeIntegration: false,
      contextIsolation: true,
      spellcheck: false,
      backgroundThrottling: true,
    },
    autoHideMenuBar: true,
  });

  applyOverlayBounds(targetDisplay);

  shelfWindow.once('ready-to-show', () => {
    if (!shouldStartHiddenThisSession()) showShelf();
  });

  const rejectUnexpectedReveal = () => {
    if (!shelfOpen && shelfWindow && !shelfWindow.isDestroyed()) hideShelf();
  };
  shelfWindow.on('show', rejectUnexpectedReveal);
  shelfWindow.on('restore', rejectUnexpectedReveal);

  shelfWindow.on('blur', () => {
    if (process.env.CYBERTRAY_USER_DATA_DIR) return;
    if (!shelfWindow || shelfWindow.isDestroyed()) return;

    // Alt+Tab (or any other focus loss) swallows the Alt keyup, so a stale flag
    // would turn a later X click into an explicit quit.
    altHeld = false;
    
    // Si la ventana está anclada (Always on Top), ignorar la pérdida de foco
    if (shelfWindow.isAlwaysOnTop()) {
      shelfWindow.webContents.send('always-on-top-blur-attempt');
      return;
    }

    if (!config.hideOnBlur) return;

    // Windows steals focus on frameless show(); wait out the guard then re-check.
    const delay = Math.max(200, blurGuardUntil - Date.now() + 50);
    setTimeout(() => {
      if (isDragActive || isDialogOpen || isShelfHeld()) return;
      if (!shelfOpen) return;
      if (Date.now() < blurGuardUntil) return;
      if (shelfWindow && !shelfWindow.isDestroyed() && !shelfWindow.isFocused()) {
        hideShelf();
      }
    }, delay);
  });

  // Alt+F4 is the quit gesture even though the X only hides the shelf.
  shelfWindow.webContents.on('before-input-event', (event, input) => {
    if (input.key === 'Alt') altHeld = input.type !== 'keyUp';
    if (input.type === 'keyDown' && input.alt && input.key === 'F4') {
      event.preventDefault();
      // The quit is user-requested, so the close handler must not hide instead.
      isQuitting = true;
      app.quit();
    }
  });

  // La bandeja vive oculta y se muestra a demanda: sin fallback de reveal
  // (rejectUnexpectedReveal manda), pero el renderer que muere se recarga y
  // la navegación queda bloqueada como en el resto de ventanas.
  lockNavigation(shelfWindow);
  shelfWindow.webContents.on('render-process-gone', (_event, details) => {
    if (details.reason === 'clean-exit') return;
    console.error('[SHELF] shelf renderer gone:', details.reason);
    shelfWindow?.webContents.reload();
  });

  // Cargar URL de la aplicación React
  const load = VITE_DEV_SERVER_URL
    ? shelfWindow.loadURL(VITE_DEV_SERVER_URL)
    : shelfWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  load.catch((error) => {
    console.error('[SHELF] the shelf failed to load:', error);
  });

  shelfWindow.on('close', (e) => {
    if (altHeld) isQuitting = true;
    if (!isQuitting) {
      e.preventDefault();
      hideShelf();
    }
  });
}

// ── CONTROL DE VISIBILIDAD DE SHELF ──
function stopShelfAnimation() {
  if (shelfAnimationTimer) {
    clearInterval(shelfAnimationTimer);
    shelfAnimationTimer = null;
  }
}

function setShelfClickThrough(enabled: boolean) {
  if (!shelfWindow || shelfWindow.isDestroyed()) return;
  if (shelfClickThrough === enabled) return;
  shelfClickThrough = enabled;
  try {
    if (enabled) {
      shelfWindow.setIgnoreMouseEvents(true, { forward: true });
    } else {
      shelfWindow.setIgnoreMouseEvents(false);
    }
  } catch {
    try {
      shelfWindow.setIgnoreMouseEvents(enabled);
    } catch { /* ignore */ }
  }
}

function isShelfCurrentlyOpen(): boolean {
  return !!(shelfOpen && shelfWindow && !shelfWindow.isDestroyed() && shelfWindow.isVisible());
}

function showShelf(cursor?: Electron.Point) {
  if (!shelfWindow || shelfWindow.isDestroyed()) return;
  stopShelfAnimation();
  shelfOpen = true;

  const display = getTargetDisplay(cursor);
  shelfWindow.setAlwaysOnTop(config.alwaysOnTop);
  shelfWindow.setSkipTaskbar(!config.showTaskbarIcon);

  try {
    shelfWindow.webContents.setBackgroundThrottling(false);
  } catch { /* ignore */ }

  if (shelfWindow.isMinimized()) {
    shelfWindow.restore();
  }

  shelfWindow.setOpacity(1);
  applyOverlayBounds(display);
  blurGuardUntil = Date.now() + 1200;
  if (!config.alwaysOnTop) {
    shelfWindow.setAlwaysOnTop(true);
    shelfWindow.show();
    shelfWindow.focus();
    shelfWindow.setAlwaysOnTop(false);
  } else {
    shelfWindow.show();
    shelfWindow.focus();
  }
  applyOverlayBounds(display);

  if (nextShowClickThrough) {
    setShelfClickThrough(true);
    nextShowClickThrough = false;
  } else {
    setShelfClickThrough(false);
  }

  if (config.soundEnabled !== false) {
    shelfWindow.webContents.send('play-launch-sound');
  }
  shelfWindow.webContents.send('shelf-state-change', true);
  startHotspotPolling();
}

function hideShelf() {
  if (!shelfWindow || shelfWindow.isDestroyed()) return;
  stopShelfAnimation();
  shelfOpen = false;
  setShelfClickThrough(false);
  shelfWindow.hide();
  startHotspotPolling();
  try {
    applyOverlayBounds();
  } catch { /* ignore */ }
  shelfWindow.webContents.send('shelf-state-change', false);
  try {
    shelfWindow.webContents.setBackgroundThrottling(true);
  } catch { /* ignore */ }
}

function toggleShelf() {
  if (!shelfWindow || shelfWindow.isDestroyed()) {
    createWindows();
    return;
  }
  if (shelfOpen || shelfWindow.isVisible()) {
    hideShelf();
  } else {
    showShelf();
  }
}

function triggerOpenAbout(checkUpdates = false) {
  showShelf();
  setTimeout(() => {
    if (shelfWindow && !shelfWindow.isDestroyed()) {
      shelfWindow.webContents.send('open-about', { checkUpdates });
    }
  }, 300);
}

function alignWindows() {
  const display = getTargetDisplay();

  if (shelfWindow && !shelfWindow.isDestroyed()) {
    applyOverlayBounds(display);
    shelfWindow.setAlwaysOnTop(config.alwaysOnTop);
    shelfWindow.setSkipTaskbar(!config.showTaskbarIcon);
  }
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
/**
 * Cada acceso puede tener su propio atajo global. Se registran y liberan
 * junto con la lista de accesos, y si uno está ocupado por otra aplicación se
 * avisa al renderer en lugar de fallar en silencio.
 */
const registeredShortcutHotkeys = new Map<string, any>();

function normalizeAccelerator(shortcut: string): string {
  return String(shortcut || '').replace(/Meta/g, 'Super').replace(/Ctrl/g, 'CommandOrControl').trim();
}

function unregisterShortcutHotkeys(): void {
  for (const accelerator of registeredShortcutHotkeys.keys()) {
    globalShortcut.unregister(accelerator);
  }
  registeredShortcutHotkeys.clear();
}

function registerShortcutHotkeys(shortcuts: any[]): void {
  unregisterShortcutHotkeys();
  if (!Array.isArray(shortcuts)) return;

  for (const item of shortcuts) {
    if (!item || !item.hotkey) continue;
    const accelerator = normalizeAccelerator(item.hotkey);
    if (!accelerator) continue;

    try {
      const registered = globalShortcut.register(accelerator, () => {
        void launchShortcutByHotkey(item);
      });
      if (registered) {
        registeredShortcutHotkeys.set(accelerator, item);
      } else {
        notifyHotkeyConflict(item, item.hotkey);
      }
    } catch (err) {
      console.warn(`No se pudo registrar el atajo ${accelerator}:`, err);
      notifyHotkeyConflict(item, item.hotkey);
    }
  }
}

function notifyHotkeyConflict(item: any, hotkey: string): void {
  console.warn(`Atajo ocupado: ${hotkey} (${item?.name || 'acceso'})`);
  if (shelfWindow && !shelfWindow.isDestroyed()) {
    shelfWindow.webContents.send('hotkey-conflict', {
      name: item?.name || '',
      hotkey: String(hotkey || ''),
    });
  }
}

async function launchShortcutByHotkey(item: any): Promise<void> {
  const res = await launchAppInternal(item.path, item.isAdmin, item.arguments, item.cwd);
  if (!res || res.success === false) return;

  // El renderer lleva la cuenta de usos, igual que con el menú del tray.
  if (shelfWindow && !shelfWindow.isDestroyed()) {
    shelfWindow.webContents.send('shortcut-launched', { path: item.path, name: item.name });
  }
}

// ── FILE RESOLUTION & POWERSHELL LNK RESOLVER ──
async function resolveFullFileInfo(filePath: string) {
  try {
    let normalized = path.resolve(filePath.trim().replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1'));
    let ext = path.extname(normalized).toLowerCase();
    let resolvedPath = normalized;
    let resolvedName = path.basename(normalized, ext);
    let resolvedArgs = '';
    let resolvedCwd = '';
    let iconFileUrl = '';
    let iconSourcePath = '';
    const iconStartedAt = Date.now();
    let iconDebugStep = '';
    // Destino real del acceso. Se guarda aparte de `resolvedPath` porque los
    // accesos de apps empaquetadas apuntan a un AUMID (que sirve para lanzar
    // pero no es un archivo del que extraer un icono).
    let iconTargetPath = '';
    // Un acceso de Steam resuelto a su ejecutable: el icono del `.exe` manda
    // sobre el `.ico` que declara el propio acceso.
    let preferTargetIcon = false;
    let targetExists = true;
    // App empaquetada resuelta a su AUMID: el icono ya no puede salir del
    // destino (un AUMID no es un archivo), así que se usa el logo del paquete.
    let packagedFamily = '';

    if (ext === '.lnk') {
      // Conservar el nombre propio del acceso (ej. "factorio SeaBlock") en vez del
      // basename del ejecutable destino, que seria identico para todos los .lnk.
      const lnkName = resolvedName;
      try {
        const shortcut = shell.readShortcutLink(normalized);
        // Capturar argumentos y directorio de trabajo del acceso para poder
        // relanzarlo tal cual (clave para apps como Factorio con flags de mod).
        resolvedArgs = shortcut.args || '';
        resolvedCwd = shortcut.cwd || '';
        iconSourcePath = shortcut.icon || '';
        if (shortcut.target && fs.existsSync(shortcut.target)) {
          iconTargetPath = path.resolve(shortcut.target);
        }
        // Un AUMID con `!` identifica un paquete instalado y es la única forma
        // de lanzarlo, así que se respeta. Las apps Electron escriben en cambio
        // identificadores sueltos ("bot.cline.app", "com.pais.walkie") que no
        // apuntan a ningún archivo: ahí interesa la ruta real del ejecutable,
        // que es además lo que el usuario espera leer bajo el nombre.
        const shortcutAumid = String(shortcut.appUserModelId || '').trim();
        const isPackagedAumid = shortcutAumid.includes('!');
        if (isPackagedAumid) {
          resolvedPath = shortcutAumid;
          packagedFamily = shortcutAumid.split('!')[0];
          targetExists = true;
        } else if (iconTargetPath) {
          resolvedPath = iconTargetPath;
        } else if (shortcutAumid) {
          resolvedPath = shortcutAumid;
          targetExists = true;
        } else {
          // App empaquetada importada del escritorio: su destino vive en
          // `C:\Program Files\WindowsApps`, que el proceso no puede leer, así
          // que el shell no da ni target ni AUMID. La identidad del paquete sí
          // está escrita en el propio `.lnk`; con ella el acceso se guarda
          // como app de Store y deja de depender del archivo original.
          const packaged = await packagedIdentityFromLnk(normalized);
          if (packaged) {
            resolvedPath = packaged.aumid;
            packagedFamily = packaged.family;
            targetExists = true;
          } else {
            // Fallback con PowerShell (asíncrono para no bloquear el proceso main).
            const escapedPath = normalized.replace(/'/g, "''");
            const psCommand = `$s = New-Object -ComObject WScript.Shell; $s.CreateShortcut('${escapedPath}').TargetPath`;
            const { stdout } = await execFileAsync('powershell', ['-NoProfile', '-Command', psCommand], {
              windowsHide: true,
              timeout: 8000,
              encoding: 'utf-8',
            });
            const output = String(stdout || '').trim();
            if (output && fs.existsSync(output)) {
              resolvedPath = path.resolve(output);
              iconTargetPath = resolvedPath;
              targetExists = true;
            } else {
              targetExists = false;
            }
          }
        }
        // El target solo se usa para lanzar y extraer el icono; el nombre visible
        // sigue siendo el del .lnk.
        ext = path.extname(resolvedPath).toLowerCase();
        resolvedName = lnkName;
        // Una app de Store no admite directorio de trabajo: conservarlo haría
        // que el lanzamiento fallara.
        if (isStoreAppUserModelId(resolvedPath)) resolvedCwd = '';
      } catch (e) {
        console.error('Error resolving .lnk file:', e);
      }
    } else if (ext === '.url') {
      const content = await fs.promises.readFile(normalized, 'utf8');
      const url = content.match(/^\s*URL\s*=\s*(.+)\s*$/im)?.[1]?.trim();
      if (!url) return null;
      const customIcon = content.match(/^\s*IconFile\s*=\s*(.+)\s*$/im)?.[1]?.trim();
      if (customIcon) {
        iconSourcePath = customIcon.replace(/%([^%]+)%/g, (match, name) => process.env[String(name)] || match);
      }
      resolvedName = path.basename(normalized, ext);
      resolvedPath = url;
      targetExists = true;

      // Steam guarda sus accesos como `steam://rungameid/<id>`: es una orden de
      // lanzamiento, no una ruta, así que bajo el nombre no informa de nada y no
      // permite abrir la carpeta. Se busca el ejecutable real en los manifiestos
      // del cliente; si el juego ya no está instalado se conserva la URL, que
      // sigue siendo lanzable.
      const steamAppId = steamAppIdFromUrl(url);
      if (steamAppId) {
        const executable = await resolveSteamGameExecutable(steamAppId, { iconPath: iconSourcePath });
        if (executable) {
          resolvedPath = executable;
          ext = '.exe';
          // El `.ico` de Steam a veces solo trae 32 px; el ejecutable del juego
          // suele tener el icono a resolución completa.
          preferTargetIcon = true;
        }
      }
    }

    const iconKey = iconKeyForPath(resolvedPath);
    if (iconSourcePath) {
      // Los accesos guardan el icono como "archivo.ico,0": el índice no forma
      // parte de la ruta y pasarlo a nativeImage haría fallar la extracción.
      iconSourcePath = iconSourcePath.trim().replace(/^"(.*)"$/, '$1').replace(/,\s*-?\d+$/, '');
      if (!path.isAbsolute(iconSourcePath)) {
        iconSourcePath = path.resolve(path.dirname(normalized), iconSourcePath);
      }
      if (!fs.existsSync(iconSourcePath)) iconSourcePath = '';
    }

    // Un `.url` sin IconFile propio solo puede devolver el globo 3D genérico
    // de Windows. No se extrae: la interfaz dibuja un glifo vectorial.
    const skipGenericUrlIcon = ext === '.url' && !iconSourcePath;

    // El icono se busca en el icono propio del acceso, luego en el destino real
    // y solo al final en el propio `.lnk` (que para las apps empaquetadas es lo
    // único que hay, y Windows resuelve ahí el logo del paquete).
    const targetIsFile = fs.existsSync(resolvedPath) && !resolvedPath.toLowerCase().endsWith('.lnk');
    const iconLookupSource = (preferTargetIcon && targetIsFile)
      ? resolvedPath
      : (iconSourcePath || iconTargetPath || (fs.existsSync(resolvedPath) ? resolvedPath : normalized));

    // 1) Icono propio declarado por el acceso (`.ico`): suele traer 256 px.
    let pendingSmallIconPath = '';
    if (!skipGenericUrlIcon && iconSourcePath) {
      try {
        const icon = nativeImage.createFromPath(iconSourcePath);
        if (icon && !icon.isEmpty() && !(await isGenericShortcutIcon(icon))) {
          const size = icon.getSize();
          if (preferTargetIcon && Math.max(size.width, size.height) < SMALL_ICON_PX) {
            // Demasiado pequeño para el estante: se guarda como último recurso
            // y se deja pasar antes al icono del ejecutable.
            pendingSmallIconPath = iconSourcePath;
          } else {
            iconFileUrl = persistNativeIcon(icon, iconKey);
            iconDebugStep = 'ico';
          }
        }
      } catch (e) {
        console.warn('Error reading shortcut icon file:', e);
      }
    }

    // 2) Icono del ejecutable real a 256 px con transparencia. Se salta los
    // `.lnk` porque `PrivateExtractIcons` no resuelve su destino y solo
    // devolvería el icono del propio acceso.
    if (!iconFileUrl && !skipGenericUrlIcon && fs.existsSync(iconLookupSource)
      && !iconLookupSource.toLowerCase().endsWith('.lnk')) {
      try {
        const cachedHit = iconPngCache.has(iconLookupSource);
        const png = await requestIconPng(iconLookupSource);
        if (png) {
          const candidate = nativeImage.createFromBuffer(png);
          if (!(await isGenericShortcutIcon(candidate))) {
            iconFileUrl = persistPngBuffer(png, iconKey);
            iconDebugStep = cachedHit ? '256' : '256-late';
          }
        }
      } catch (e) {
        console.warn('Error extracting high resolution icon:', e);
      }
    }

    // 2b) App empaquetada sin destino: el logo del paquete es el único que
    // existe a resolución completa y sin la flecha de acceso.
    if (!iconFileUrl && !skipGenericUrlIcon && !iconTargetPath && (packagedFamily || ext === '.lnk')) {
      const cacheKey = resolvedName.toLowerCase();
      if (packagedFamily && !packagedIconCache.has(cacheKey) && !packagedIconMisses.has(cacheKey)) {
        packagedIconMisses.add(cacheKey);
        await resolvePackagedAppLogos([{ name: resolvedName, family: packagedFamily }]);
      }
      const packaged = packagedIconCache.get(cacheKey);
      if (packaged) {
        const candidate = nativeImage.createFromBuffer(packaged);
        if (!candidate.isEmpty() && !(await isGenericShortcutIcon(candidate))) {
          iconFileUrl = persistPngBuffer(packaged, iconKey);
          iconDebugStep = 'pkg';
        }
      }
    }

    // 3) Icono de 32 px del shell, para lo que no tiene archivo propio.
    if (!iconFileUrl && !skipGenericUrlIcon && fs.existsSync(iconLookupSource)) {
      try {
        let icon = await app.getFileIcon(iconLookupSource, { size: 'large' });
        if (!icon || icon.isEmpty()) {
          icon = await app.getFileIcon(iconLookupSource, { size: 'normal' });
        }
        if (icon && !icon.isEmpty() && !(await isGenericShortcutIcon(icon))) {
          iconFileUrl = persistNativeIcon(icon, iconKey);
        }
      } catch (e) {
        console.warn('Error getFileIcon:', e);
      }
    }

    // 4) Último recurso con PowerShell: es la vía que sí devuelve el logo real
    // cuando `getFileIcon` solo sabe dar la ventana genérica.
    if (!iconFileUrl && !skipGenericUrlIcon) {
      try {
        const pngBuffer = await extractIconPngWithPowerShell(iconLookupSource);
        if (pngBuffer) {
          const candidate = nativeImage.createFromBuffer(pngBuffer);
          if (!(await isGenericShortcutIcon(candidate))) {
            iconFileUrl = persistPngBuffer(pngBuffer, iconKey);
            iconDebugStep = 'ps32';
          }
        }
      } catch (psErr) {
        console.warn('PowerShell icon fallback failed:', psErr);
      }
    }

    // 5) Último recurso: el `.ico` que declaraba el acceso aunque sea pequeño.
    // Mejor su logo real a 32 px que un glifo o un icono ajeno.
    if (!iconFileUrl && pendingSmallIconPath) {
      try {
        const icon = nativeImage.createFromPath(pendingSmallIconPath);
        if (icon && !icon.isEmpty()) {
          iconFileUrl = persistNativeIcon(icon, iconKey);
          iconDebugStep = 'ico-small';
        }
      } catch (e) {
        console.warn('Error reading small shortcut icon:', e);
      }
    }

    if (process.env.CYBERTRAY_ICON_DEBUG) {
      console.log(`[icons] ${path.basename(normalized)} -> ${iconDebugStep || 'glyph'} (${Date.now() - iconStartedAt}ms)`);
    }

    const resolvedScheme = protocolScheme(resolvedPath);
    return {
      name: resolvedName,
      path: resolvedPath,
      ext,
      // Un destino con protocolo no es un archivo: existe mientras el sistema
      // sepa abrirlo (es el caso de `steam://` de un juego desinstalado).
      exists: targetExists && (
        isStoreAppUserModelId(resolvedPath)
        || (resolvedScheme !== '' && resolvedScheme !== 'file')
        || fs.existsSync(resolvedPath)
      ),
      iconPath: iconFileUrl,
      arguments: resolvedArgs,
      cwd: resolvedCwd,
    };
  } catch (err) {
    console.error('Error resolveFullFileInfo:', err);
    return null;
  }
}

/**
 * Vuelve a extraer el icono de un acceso ya guardado.
 *
 * Sirve para el caso en que la aplicación cambia su logo después de una
 * actualización: la copia persistida en `userData/icons` sigue siendo válida,
 * así que nada la reemplaza por sí solo. Aquí se descarta lo memorizado y se
 * repite la resolución, que vuelve a guardar el PNG con un nombre nuevo (lleva
 * un resumen del contenido), de modo que la interfaz pide la imagen otra vez.
 */
async function refreshShortcutIcon(
  targetPath: string,
  shortcutName: string,
): Promise<{ success: boolean; iconPath?: string; error?: string }> {
  const raw = String(targetPath || '').trim();
  if (!raw) return { success: false, error: 'empty-path' };

  try {
    // Una app de Store no tiene archivo del que extraer nada: su logo sale del
    // manifiesto del paquete y solo se puede volver a pedir por su familia.
    if (isStoreAppUserModelId(raw)) {
      const family = raw.split('!')[0];
      const name = String(shortcutName || '').trim() || family.split('_')[0];
      const cacheKey = name.toLowerCase();
      packagedIconCache.delete(cacheKey);
      packagedIconMisses.delete(cacheKey);
      await resolvePackagedAppLogos([{ name, family }]);
      const buffer = packagedIconCache.get(cacheKey);
      if (!buffer) return { success: false, error: 'not-found' };
      return { success: true, iconPath: persistPngBuffer(buffer, iconKeyForPath(raw)) };
    }

    // La extracción a 256 px también está memorizada por ruta: sin vaciarla, un
    // cambio de logo en el mismo ejecutable devolvería el PNG antiguo.
    iconPngCache.clear();
    const info = await resolveFullFileInfo(raw);
    if (!info || !info.iconPath) return { success: false, error: 'not-found' };
    return { success: true, iconPath: info.iconPath };
  } catch (error) {
    console.error('Error refreshing shortcut icon:', error);
    return { success: false, error: String((error as Error)?.message || error) };
  }
}

// ── ACTIVE CORNERS (Esquinas activas / Hotspots) ──
function resetHotspotGesture() {
  hotspotRevision++;
  hotspotGesture.requireExit();
}

function stopHotspotPolling() {
  if (hotspotTimer) clearTimeout(hotspotTimer);
  hotspotTimer = null;
  windowsHotspotCursor?.stop();
  windowsHotspotCursor = null;
}

function getHotspotCorners(): string[] {
  return Array.isArray(config.hotspotCorners) ? config.hotspotCorners : [];
}

function getCursorHotspotState({ x, y }: Electron.Point, corners: string[]): HotspotPosition | null {
  const displays = cachedDisplays.length > 0 ? cachedDisplays : screen.getAllDisplays();
  const display = displays.find(({ bounds }) =>
    x >= bounds.x && x < bounds.x + bounds.width &&
    y >= bounds.y && y < bounds.y + bounds.height
  );
  if (!display) return null;

  const { x: left, y: top, width, height } = display.bounds;
  const right = left + width - 1 - x;
  const bottom = top + height - 1 - y;
  const distances: Record<string, number> = {
    'top-left': Math.max(x - left, y - top),
    'top-right': Math.max(right, y - top),
    'bottom-left': Math.max(x - left, bottom),
    'bottom-right': Math.max(right, bottom),
  };
  const corner = corners.find((name) => distances[name] <= HOTSPOT_CORNER_THRESHOLD);
  return {
    key: corner ? `${display.id}:${corner}` : '',
    isWithinExitZone: corners.some((name) => distances[name] <= HOTSPOT_EXIT_THRESHOLD),
  };
}

function startHotspotPolling() {
  if (process.env.CYBERTRAY_USER_DATA_DIR) return;
  resetHotspotGesture();
  const isWindows = process.platform === 'win32';
  // Keep the existing secure-desktop auto-hide when the shelf is open without hotspots.
  if (getHotspotCorners().length === 0 && !(isWindows && isShelfCurrentlyOpen())) {
    stopHotspotPolling();
    return;
  }
  if (hotspotTimer) return;

  if (isWindows) {
    const exePath = app.isPackaged
      ? path.join(process.resourcesPath, 'hotspot-cursor.exe')
      : path.join(__dirname, '../electron/hotspot-cursor.exe');
    windowsHotspotCursor = createWindowsHotspotCursor(exePath, (reason) => {
      console.error('[HOTSPOT] Cursor helper failed:', reason);
    });
  }

  let desktopInactive = false;
  function schedule(delay: number) {
    const timer = setTimeout(async () => {
      // Keep the full sampling rate near a corner while avoiding frequent wakeups at rest.
      let nextDelay = 250;
      const started = performance.now();
      try {
        const window = shelfWindow;
        if (screenLocked || systemSuspended || !window || window.isDestroyed()) return;

        const revision = hotspotRevision;
        const native = windowsHotspotCursor;
        const sample = native ? await native.read() : screen.getCursorScreenPoint();
        if (timer !== hotspotTimer || revision !== hotspotRevision || window !== shelfWindow || window.isDestroyed()) return;

        const now = performance.now();
        if (now - started > 250 || sample === null) {
          hotspotGesture.requireExit();
          return;
        }
        const wasInactive = desktopInactive;
        desktopInactive = sample === 'inactive-desktop';
        if (desktopInactive !== wasInactive) {
          console.debug('[HOTSPOT]', desktopInactive ? 'Input desktop inactive' : 'Input desktop active');
        }
        if (sample === 'inactive-desktop') {
          hotspotGesture.requireExit();
          if (window.isVisible()) hideShelf();
          return;
        }

        const dip = native ? screen.screenToDipPoint(sample) : sample;
        const point = { x: Math.floor(dip.x), y: Math.floor(dip.y) };
        const position = getCursorHotspotState(point, getHotspotCorners());
        if (position?.isWithinExitZone) nextDelay = 100;
        else if (position) setShelfClickThrough(false);
        const dwell = typeof config.hotspotDelay === 'number' ? config.hotspotDelay : 300;
        if (!hotspotGesture.observe(position, now, dwell) || !position) return;

        hotspotGesture.consume(now);
        if (shelfOpen || window.isVisible()) {
          hideShelf();
        } else {
          nextShowClickThrough = true;
          showShelf(point);
        }
      } finally {
        if (timer === hotspotTimer) {
          const elapsed = performance.now() - started;
          schedule(Math.max(0, nextDelay - elapsed));
        }
      }
    }, delay);
    hotspotTimer = timer;
  }
  schedule(100);
}

let vramCache: { data: { total: number; name: string } | null; ts: number } | null = null;
let isFetchingVram = false;

/**
 * VRAM de la GPU.
 *
 * `Win32_VideoController.AdapterRAM` es un entero de 32 bits: en cualquier GPU
 * con más de 4 GB devuelve 4 GB. Por eso se pregunta primero a nvidia-smi
 * (fuente exacta) y solo se recurre a CIM cuando no hay GPU NVIDIA.
 */
function fetchVramInfoInBackground() {
  if (isFetchingVram) return;
  isFetchingVram = true;

  const storeFallback = () => {
    isFetchingVram = false;
    if (!vramCache) {
      vramCache = { data: null, ts: Date.now() };
    }
  };

  // 1) nvidia-smi: valor real de VRAM.
  execFile('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits'], {
    timeout: 5000,
    encoding: 'utf-8',
  }, (err, stdout) => {
    if (!err && stdout) {
      const line = String(stdout).split(/\r?\n/).map((l) => l.trim()).find(Boolean);
      if (line) {
        const parts = line.split(',').map((p) => p.trim());
        const totalMb = parseFloat(parts[parts.length - 1]);
        const name = parts.slice(0, -1).join(',').trim();
        if (!isNaN(totalMb) && totalMb > 0) {
          vramCache = {
            data: {
              total: Math.round((totalMb / 1024) * 10) / 10,
              name: name || 'GPU',
            },
            ts: Date.now(),
          };
          isFetchingVram = false;
          return;
        }
      }
    }

    // 2) Fallback CIM (valor limitado a 4 GB en GPU modernas).
    const psCommand = `Get-CimInstance Win32_VideoController | Where-Object { $_.AdapterRAM -gt 0 } | Select-Object -First 1 Name,@{N='AdapterRAM';E={[math]::Round($_.AdapterRAM / 1GB, 2)}} | ConvertTo-Json`;
    exec(psCommand, { encoding: 'utf-8', timeout: 8000 }, (psErr, psOut) => {
      if (!psErr && psOut) {
        try {
          const gpuData = JSON.parse(psOut);
          if (gpuData && gpuData.AdapterRAM > 0) {
            vramCache = {
              data: {
                total: gpuData.AdapterRAM,
                name: gpuData.Name?.trim() || 'GPU',
              },
              ts: Date.now(),
            };
          }
        } catch (e) {
          // ignore JSON parse error
        }
      }
      storeFallback();
    });
  });
}

function normalizeImportSources(input: unknown): ImportSourceConfig[] {
  if (!Array.isArray(input)) return [];
  return input.slice(0, 32).flatMap((raw) => {
    if (!raw || typeof raw !== 'object') return [];
    const source = raw as Partial<ImportSourceConfig>;
    if (!['desktop', 'start-menu', 'folder', 'store'].includes(String(source.kind))) return [];
    const kind = source.kind as ImportSourceConfig['kind'];
    const sourcePath = typeof source.path === 'string' ? source.path.trim() : '';
    if (kind === 'folder' && (!sourcePath || !path.isAbsolute(sourcePath))) return [];
    return [{
      id: String(source.id || `${kind}:${sourcePath || source.scope || 'user'}`).slice(0, 500),
      kind,
      ...(sourcePath ? { path: path.normalize(sourcePath) } : {}),
      scope: source.scope === 'common' ? 'common' as const : 'user' as const,
      ...(source.label ? { label: String(source.label).slice(0, 240) } : {}),
      targetCategory: String(source.targetCategory || UNCATEGORIZED_ID).slice(0, 200),
      preserveFolders: source.preserveFolders !== false,
      skipUninstallers: source.skipUninstallers !== false,
      includeFiles: source.includeFiles === true,
    }];
  });
}

function currentImportCategories(): CyberFolder[] {
  if (Array.isArray(config.categoriesList) && config.categoriesList.length) return config.categoriesList;
  // Sin carpetas guardadas solo existe la vista raíz: los accesos importados
  // caen en la bandeja sin categoría, que no es una carpeta.
  return [{ id: 'all', name: 'All', color: '#a1a1a1', parentId: null, order: -1 }];
}

async function scanAndPlanImport(
  sources: ImportSourceConfig[],
  options: { signal?: AbortSignal; onProgress?: (progress: { completed: number; total: number; sourceId: string }) => void } = {},
) {
  const scan = await scanImportSources(sources, resolveFullFileInfo, {
    ...options,
    prefetch: prefetchImportIcons,
  });
  const plan = reconcileImport(
    (config.shortcutsList || []) as ShortcutRecord[],
    currentImportCategories(),
    scan.items,
    scan.scannedSourceIds,
  );
  return { plan, errors: scan.errors };
}

function commitImportPlan(plan: ImportPlan, sources: ImportSourceConfig[]) {
  const result = applyImportPlan(
    (config.shortcutsList || []) as ShortcutRecord[],
    currentImportCategories(),
    plan,
  );
  const removedIds = new Set(plan.items.filter(item => item.action === 'missing' && item.selected).map(item => item.existingId));
  const taskbarIds = (config.taskbarIds || []).filter(id => !removedIds.has(id) && result.shortcuts.some(item => item.id === id));
  // Copia fiel del estado anterior. No sirve un `copyFileSync` del archivo tal
  // cual: una instalación reciente puede no tener aún la clave `shortcutsList`
  // en el JSON, y la restauración la exigiría. Se normaliza al escribir.
  const snapshot = JSON.stringify({
    ...config,
    shortcutsList: config.shortcutsList || [],
    categoriesList: config.categoriesList || [],
  }, null, 2);
  fs.writeFileSync(IMPORT_BACKUP_FILE, snapshot, 'utf-8');
  const success = saveConfig({
    shortcutsList: result.shortcuts,
    categoriesList: result.categories,
    taskbarIds,
    importSources: sources,
  });
  if (!success) throw new Error('Could not save the imported shortcuts.');
  return { success: true, created: result.created, updated: result.updated, removed: result.removed, missing: result.missing };
}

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
  const language = config.language;

  const parts: string[] = [];
  if (created > 0) parts.push(translateIn(language, 'notif_sync_added', { count: String(created) }));
  if (updated > 0) parts.push(translateIn(language, 'notif_sync_updated', { count: String(updated) }));

  pushNotificationMessage({
    title: translateIn(
      language,
      errors.length ? 'notif_startup_sync_problems_title' : 'notif_startup_sync_title',
    ),
    detail: errors.length
      ? [...parts, `${translateIn(language, 'notif_sources_with_errors')}: ${errors.length}`].join(' · ')
      : parts.join(' · '),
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
  const shortcuts = (config.shortcutsList || []) as any[];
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
    const logo = packagedIconCache.get(String(item.name || '').toLowerCase());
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
    title: translateIn(config.language, 'notif_store_apps_title'),
    detail: translateIn(config.language, 'notif_store_apps_detail', { count: String(changed) }),
    level: 'info',
    dedupeKey: 'store-lnk-upgrade',
  });
}


async function runStartupImportSync() {
  if (!config.autoSyncOnStartup || !config.importSources?.length) return;
  const sources = normalizeImportSources(config.importSources);
  if (!sources.length) return;
  const { plan, errors } = await scanAndPlanImport(sources);
  if (errors.length) console.warn('[IMPORT] Startup scan completed with source errors:', errors);
  const result = commitImportPlan(plan, sources);
  console.log(`[IMPORT] Startup sync: ${result.created} added, ${result.updated} updated, ${result.missing} missing`);
  notifyStartupSync(result.created, result.updated, errors);
}

/**
 * Normaliza un destino para compararlo contra la librería: los esquemas se
 * comparan en minúsculas con su separador original y las rutas se resuelven
 * (la comparación final ignora mayúsculas, como el propio Windows).
 */
function normalizedLaunchTarget(target: string): string {
  const scheme = protocolScheme(target);
  if (scheme && scheme !== 'file') {
    return (scheme + target.slice(target.indexOf(':')).toLowerCase());
  }
  return path.resolve(target).toLowerCase();
}

/** Destinos que la librería y los recientes permiten lanzar ahora mismo. */
function allowedLaunchTargets(): Set<string> {
  const allowed = new Set<string>();
  const shortcuts = Array.isArray(config.shortcutsList) ? config.shortcutsList : [];
  for (const shortcut of shortcuts) {
    const target = (shortcut as { target?: unknown })?.target;
    if (typeof target === 'string' && target.trim()) allowed.add(normalizedLaunchTarget(target));
  }
  for (const recent of trayRecents) {
    if (recent.path) allowed.add(normalizedLaunchTarget(recent.path));
  }
  return allowed;
}

// ── IPC INTERACTIVE COMMS BINDERS ──
function registerIpcHandlers() {
  ipcMain.handle('launch-app', async (_, appPath, isAdmin, args, cwd) => {
    // El renderer manda el destino crudo, así que solo se lanza lo que está
    // en la librería o en los recientes: un renderer comprometido no puede
    // pedir un ejecutable o un esquema que no esté ya en la configuración.
    const target = typeof appPath === 'string' ? appPath.trim() : '';
    if (!target) {
      return { success: false, error: 'Empty target' };
    }
    if (!allowedLaunchTargets().has(normalizedLaunchTarget(target))) {
      return { success: false, error: 'Target is not in the launcher library' };
    }
    return launchAppInternal(target, isAdmin, args, cwd);
  });

  ipcMain.handle('tray:set-recents', (_event, items: unknown) => {
    setTrayRecents(Array.isArray(items) ? items : []);
    return { success: true };
  });

  ipcMain.on('tray-menu-action', (_event, action: string, payload?: unknown) => {
    hideCustomTrayMenu();

    switch (action) {
      case 'toggle':
        toggleShelf();
        break;
      case 'new-shortcut':
        showShelf();
        setTimeout(() => {
          if (shelfWindow && !shelfWindow.isDestroyed()) {
            shelfWindow.webContents.send('open-add-shortcut');
          }
        }, 300);
        break;
      case 'settings':
        showShelf();
        setTimeout(() => {
          if (shelfWindow && !shelfWindow.isDestroyed()) {
            shelfWindow.webContents.send('open-settings');
          }
        }, 300);
        break;
      case 'recent': {
        const index = Number(payload);
        const item = Number.isInteger(index) ? trayRecents[index] : undefined;
        if (item) launchShortcutFromTray(item);
        break;
      }
      case 'help-star':
        void starRepository().catch(console.error);
        break;
      case 'help-docs':
        void shell.openExternal('https://github.com/CyberGems/CyberTray/wiki');
        break;
      case 'help-faq':
        void shell.openExternal('https://github.com/CyberGems/CyberTray/wiki/FAQ');
        break;
      case 'help-changelog':
        void shell.openExternal('https://github.com/CyberGems/CyberTray/releases');
        break;
      case 'help-website':
        void shell.openExternal('https://cybergems.org/apps/cybertray/');
        break;
      case 'help-donate':
        void shell.openExternal('https://github.com/CyberGems/CyberTray#%EF%B8%8F-donate');
        break;
      case 'about':
        triggerOpenAbout(false);
        break;
      case 'check-updates':
        triggerOpenAbout(true);
        break;
      case 'show-tray-pin-tip':
        showTrayPinTip({ automatic: false });
        break;
      case 'quit':
        isQuitting = true;
        app.quit();
        break;
    }
  });

  ipcMain.on('tray-menu-hide', () => {
    hideCustomTrayMenu();
  });

  ipcMain.on('tray-menu-ready', (event, rect) => {
    if (!trayMenuWin || trayMenuWin.isDestroyed() || event.sender !== trayMenuWin.webContents || !rect) return;
    const targetW = TRAY_MENU_WINDOW_WIDTH;
    const rawH = Math.round(rect.height || TRAY_MENU_EST_HEIGHT);
    const isMain = rect.view === 'main' || !rect.view;
    const desiredH = isMain ? rawH : Math.max(rawH, mainViewHeight);
    const clampedH = Math.min(Math.max(desiredH, 350), 750);

    if (isMain) {
      mainViewHeight = clampedH;
      lastTrayMenuHeight = clampedH;
    }

    if (trayMenuAnchor) {
      const geo = trayMenuGeometry(trayMenuAnchor, targetW, clampedH);
      trayMenuPendingGeo = geo;
      if (trayMenuShowPending && rect.prepared) {
        revealTrayMenuWin();
        return;
      }
      if (trayMenuWin.isVisible()) {
        applyTrayBounds(trayMenuWin, geo);
      }
    } else if (trayMenuShowPending && rect.prepared) {
      revealTrayMenuWin();
    }
  });

  ipcMain.handle('select-file', async (_, options) => {
    isDialogOpen = true;
    const t = nativeStrings();
    const res = await dialog.showOpenDialog(shelfWindow!, {
      properties: ['openFile'],
      filters: options?.filters ?? [
        { name: t.executables, extensions: ['exe', 'lnk', 'url', 'bat', 'cmd', 'appx', 'msc', 'appref-ms'] },
        { name: t.allFiles, extensions: ['*'] },
      ],
    });
    isDialogOpen = false;
    showShelf();
    if (!res.canceled && res.filePaths.length > 0) {
      const info = await resolveFullFileInfo(res.filePaths[0]);
      return info;
    }
    return null;
  });

  ipcMain.handle('select-image', async () => {
    isDialogOpen = true;
    const res = await dialog.showOpenDialog(shelfWindow!, {
      title: nativeStrings().selectBackground,
      properties: ['openFile'],
      filters: [{ name: nativeStrings().images, extensions: ['jpg', 'png', 'jpeg', 'gif', 'webp'] }],
    });
    isDialogOpen = false;
    showShelf();
    if (!res.canceled && res.filePaths.length > 0) {
      return res.filePaths[0];
    }
    return null;
  });

  ipcMain.handle('select-audio', async () => {
    isDialogOpen = true;
    const res = await dialog.showOpenDialog(shelfWindow!, {
      title: nativeStrings().selectSound,
      properties: ['openFile'],
      filters: [{ name: nativeStrings().audioFiles, extensions: ['mp3', 'wav', 'ogg', 'aac', 'm4a'] }],
    });
    isDialogOpen = false;
    showShelf();
    if (!res.canceled && res.filePaths.length > 0) {
      return res.filePaths[0];
    }
    return null;
  });

  ipcMain.handle('select-folder', async () => {
    isDialogOpen = true;
    const res = await dialog.showOpenDialog(shelfWindow!, {
      title: nativeStrings().selectFolder,
      properties: ['openDirectory', 'createDirectory'],
    });
    isDialogOpen = false;
    showShelf();
    if (!res.canceled && res.filePaths.length > 0) {
      return res.filePaths[0];
    }
    return null;
  });

  ipcMain.handle('get-image-data', async (_, filePath) => {
    try {
      if (fs.existsSync(filePath)) {
        const buf = fs.readFileSync(filePath);
        // El MIME debe corresponder al archivo: declararlo siempre como PNG
        // rompe la previsualización de los JPG que elige el usuario.
        const ext = path.extname(String(filePath)).toLowerCase();
        let mime = 'image/png';
        if (ext === '.jpg' || ext === '.jpeg') mime = 'image/jpeg';
        else if (ext === '.gif') mime = 'image/gif';
        else if (ext === '.webp') mime = 'image/webp';
        else if (ext === '.svg') mime = 'image/svg+xml';
        else if (ext === '.bmp') mime = 'image/bmp';
        return `data:${mime};base64,${buf.toString('base64')}`;
      }
    } catch {}
    return null;
  });

  ipcMain.handle('get-monitors', async () => {
    const displays = screen.getAllDisplays();
    const primaryId = screen.getPrimaryDisplay().id.toString();
    return displays.map(d => ({
      id: d.id.toString(),
      label: `${d.label || 'Display'} [${d.bounds.width}x${d.bounds.height}]`,
      isPrimary: d.id.toString() === primaryId,
      bounds: d.bounds,
      size: d.size
    }));
  });

  ipcMain.handle('set-monitor', async (_, monitorId) => {
    if (monitorId === MONITOR_FOLLOW_CURSOR) {
      saveConfig({ monitorId: MONITOR_FOLLOW_CURSOR, monitorBounds: undefined });
      alignWindows();
      return;
    }
    const displays = screen.getAllDisplays();
    const target = displays.find(d => d.id.toString() === monitorId);
    const monitorBounds = target ? { x: target.bounds.x, y: target.bounds.y, width: target.bounds.width, height: target.bounds.height } : undefined;
    saveConfig({ monitorId, monitorBounds });
    alignWindows();
  });

  ipcMain.handle('register-shortcut', async (_, shortcut) => {
    const registered = registerGlobalShortcutKey(shortcut);
    if (registered) {
      saveConfig({ shortcut });
      return { success: true, shortcut };
    }
    // El atajo anterior sigue activo: no se guarda un valor que no funciona.
    return { success: false, shortcut, error: 'shortcut_conflict' };
  });

  ipcMain.handle('window-hide-to-tray', async () => {
    hideShelf();
  });

  ipcMain.handle('get-bundled-asset-url', async (_event, relativePath: string) => {
    return getBundledAssetUrl(relativePath);
  });

  ipcMain.handle('set-auto-launch', async (_, enabled) => {
    saveConfig({ autoLaunch: enabled });
    applyAutoLaunchSettings(enabled);
    return { success: true, enabled };
  });

  ipcMain.handle('set-hide-on-blur', async (_, enabled) => {
    saveConfig({ hideOnBlur: enabled });
    return { success: true, enabled };
  });

  ipcMain.handle('set-show-taskbar-icon', async (_, enabled) => {
    saveConfig({ showTaskbarIcon: enabled });
    alignWindows();
    return { success: true, enabled };
  });

  ipcMain.handle('get-system-info', async () => {
    // RAM Info
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = totalMem - freeMem;
    const memPercent = (usedMem / totalMem) * 100;
    
    // CPU Info
    const cpus = os.cpus();
    const cpuModel = cpus.length > 0 ? cpus[0].model : 'Unknown';
    const cpuCores = cpus.length;

    // VRAM Info (cached permanently once successfully loaded, fetched in background)
    if (!vramCache) {
      fetchVramInfoInBackground();
    }
    const vramInfo = vramCache ? vramCache.data : null;

    return {
      memory: {
        total: totalMem / (1024 * 1024 * 1024),
        used: usedMem / (1024 * 1024 * 1024),
        percent: memPercent
      },
      cpu: {
        model: cpuModel,
        cores: cpuCores
      },
      vram: vramInfo,
      uptime: os.uptime()
    };
  });
  let diskCache: { data: any[], ts: number } | null = null;
  let driveListCache: { drives: string[]; ts: number } | null = null;

  // Lista de unidades locales. wmic está obsoleto y ausente en Windows 11 24H2+,
  // así que se usa CIM, que sigue disponible.
  const listLocalDrives = async (): Promise<string[]> => {
    if (driveListCache && (Date.now() - driveListCache.ts) < 300000) {
      return driveListCache.drives;
    }
    try {
      const psCommand = `Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | Select-Object -ExpandProperty DeviceID`;
      const { stdout } = await execFileAsync('powershell', ['-NoProfile', '-Command', psCommand], {
        windowsHide: true,
        timeout: 8000,
        encoding: 'utf-8',
      });
      const drives = String(stdout || '')
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter((s) => /^[A-Z]:$/.test(s));
      driveListCache = { drives, ts: Date.now() };
      return drives;
    } catch {
      return driveListCache?.drives || [];
    }
  };

  // Espacio real de la unidad vía statfs: sin procesos hijos y sin datos inventados.
  const readDriveSpace = async (drive: string) => {
    try {
      const stats = await fs.promises.statfs(drive);
      const totalBytes = stats.blocks * stats.bsize;
      const freeBytes = stats.bavail * stats.bsize;
      if (!totalBytes) return null;
      const usedBytes = totalBytes - freeBytes;
      const toGb = (bytes: number) => Math.round((bytes / (1024 * 1024 * 1024)) * 10) / 10;
      return {
        drive,
        total: toGb(totalBytes),
        free: toGb(freeBytes),
        used: toGb(usedBytes),
        percent: Math.round((usedBytes / totalBytes) * 100),
      };
    } catch {
      return null;
    }
  };

  ipcMain.handle('get-disk-info', async () => {
    if (diskCache && (Date.now() - diskCache.ts) < 60000) {
      return diskCache.data;
    }
    const drives = await listLocalDrives();
    const disks = (await Promise.all(drives.map(readDriveSpace))).filter(Boolean);
    const data = disks as Array<{ drive: string; total: number; free: number; used: number; percent: number }>;
    diskCache = { data, ts: Date.now() };
    return data;
  });

  let processesCache: { data: any[], ts: number } | null = null;

  ipcMain.handle('get-running-processes', async () => {
    if (processesCache && (Date.now() - processesCache.ts) < 3000) {
      return processesCache.data;
    }
    return new Promise((resolve) => {
      execFile('tasklist.exe', ['/FO', 'CSV', '/NH'], { timeout: 5000, encoding: 'utf-8', maxBuffer: 10 * 1024 * 1024 }, (err, stdout) => {
        if (err || !stdout) {
          resolve(processesCache?.data || []);
          return;
        }
        const lines = stdout.split(/\r?\n/);
        const processes: Array<{ pid: number, name: string, path: string, memory: number }> = [];
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) {
            continue;
          }
          const matches = trimmed.match(/"([^"]*)"/g);
          if (matches && matches.length >= 5) {
            const name = matches[0].replace(/"/g, '');
            const pidStr = matches[1].replace(/"/g, '');
            const memStr = matches[4].replace(/"/g, '');

            const pid = parseInt(pidStr, 10);
            const cleanedMem = memStr.replace(/[^\d]/g, '');
            const memoryKb = parseInt(cleanedMem, 10);
            const memory = isNaN(memoryKb) ? 0 : memoryKb * 1024;

            if (!isNaN(pid) && name) {
              processes.push({
                pid,
                name,
                path: '',
                memory
              });
            }
          }
        }
        processesCache = { data: processes, ts: Date.now() };
        resolve(processes);
      });
    });
  });

  ipcMain.handle('kill-process', async (_, pid) => {
    // El pid llega del renderer sin tipos en runtime: se valida antes de
    // spawning y viaja como argv discreto, nunca interpolado en un comando.
    const safePid = sanitizePid(pid);
    if (safePid === null) {
      return { success: false, error: 'Invalid pid' };
    }
    return new Promise((resolve) => {
      execFile('taskkill.exe', ['/F', '/PID', String(safePid)], { windowsHide: true }, (err) => {
        if (err) {
          resolve({ success: false, error: err.message });
        } else {
          processesCache = null; // Invalidate cache immediately on process kill
          resolve({ success: true });
        }
      });
    });
  });

  ipcMain.handle('resolve-file-path', async (_, filePath) => {
    return await resolveFullFileInfo(filePath);
  });

  ipcMain.handle('shortcut:refresh-icon', async (_, targetPath, shortcutName) => {
    return await refreshShortcutIcon(targetPath, shortcutName);
  });

  const importScans = new Map<number, AbortController>();
  ipcMain.handle('import:scan', async (event, input) => {
    const sources = normalizeImportSources(input);
    if (!sources.length) return { plan: { items: [], scannedSourceIds: [] }, errors: [] };
    importScans.get(event.sender.id)?.abort();
    const controller = new AbortController();
    importScans.set(event.sender.id, controller);
    try {
      return await scanAndPlanImport(sources, {
        signal: controller.signal,
        onProgress: progress => {
          if (!event.sender.isDestroyed()) event.sender.send('import:progress', progress);
        },
      });
    } finally {
      if (importScans.get(event.sender.id) === controller) importScans.delete(event.sender.id);
    }
  });
  ipcMain.handle('import:cancel', async (event) => {
    importScans.get(event.sender.id)?.abort();
    return { success: true };
  });

  ipcMain.handle('import:apply', async (_, input) => {
    const sources = normalizeImportSources(input?.sources);
    const plan = input?.plan as ImportPlan | undefined;
    if (!plan || !Array.isArray(plan.items) || plan.items.length > 30000) {
      return { success: false, error: 'Invalid import plan.' };
    }
    try {
      return commitImportPlan(plan, sources);
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : String(error) };
    }
  });
  ipcMain.handle('import:backup-status', async () => ({ available: fs.existsSync(IMPORT_BACKUP_FILE) }));
  ipcMain.handle('import:undo', async () => {
    try {
      if (!fs.existsSync(IMPORT_BACKUP_FILE)) return { success: false, error: 'No import backup is available.' };
      const backup = JSON.parse(await fs.promises.readFile(IMPORT_BACKUP_FILE, 'utf-8')) as Record<string, unknown>;
      // Una instalación nueva guarda el JSON sin `shortcutsList`: ausencia no
      // es corrupción, significa "no había accesos". Un arreglo roto (no array,
      // o un tamaño imposible) sí se rechaza.
      const shortcutsList = Array.isArray(backup.shortcutsList) ? backup.shortcutsList : [];
      const categoriesList = Array.isArray(backup.categoriesList) ? backup.categoriesList : [];
      if (shortcutsList.length > 100000 || categoriesList.length > 20000) {
        throw new Error('The import backup is invalid.');
      }
      const success = saveConfig({
        shortcutsList,
        categoriesList,
        taskbarIds: Array.isArray(backup.taskbarIds) ? backup.taskbarIds : [],
        importSources: normalizeImportSources(backup.importSources),
      });
      if (!success) throw new Error('Could not restore the import backup.');
      await fs.promises.unlink(IMPORT_BACKUP_FILE).catch(() => undefined);
      return { success: true, shortcuts: shortcutsList.length };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : String(error) };
    }
  });

  // Restablecer a fábrica: nunca es irreversible. Se guarda una copia del
  // estado actual en la carpeta de respaldos antes de escribir los valores
  // por defecto, y se conservan el idioma y la carpeta de archivos del
  // usuario: un reinicio de ajustes no debe traducir la interfaz ni dejar
  // sus archivos fuera de alcance.
  ipcMain.handle('config:reset', async () => {
    try {
      const backup = backupService.run('manual');
      const defaults: CyberTrayConfig = {
        ...createDefaultConfig(),
        language: resolveLanguage(config.language),
        vaultPath: config.vaultPath || '',
        shortcutsList: [],
        categoriesList: [],
        taskbarIds: [],
        importSources: [],
        monitorBounds: undefined,
        vaultPinEnabled: false,
        vaultPinHash: '',
        vaultPinSalt: '',
        vaultLockTimeout: 0,
        onboardingDone: false,
      };
      if (!saveConfig(defaults)) throw new Error('Could not write the default configuration.');
      applyRestoredConfig();
      return {
        success: true,
        backup: backup.ok && backup.file && backup.folder ? path.join(backup.folder, backup.file) : null,
      };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : String(error) };
    }
  });

  // --- Vigilante de escritorio y menú Inicio ---
  ipcMain.handle('watcher:add', (_event, payload: { keys?: unknown; categoryId?: unknown }) => {
    const keys = Array.isArray(payload?.keys) ? payload!.keys.filter((key): key is string => typeof key === 'string') : [];
    const categoryId = typeof payload?.categoryId === 'string' ? payload.categoryId : UNCATEGORIZED_ID;
    const chosen = watcherPromptItems.filter(item => keys.includes(item.key));
    const result = addShortcutsToLibrary(chosen, categoryId);
    deleteNotificationItems(result.keys);
    hideWatcherPrompt();
    return { success: result.added > 0, added: result.added, folderId: result.folderId };
  });

  ipcMain.handle('watcher:dismiss', () => {
    // "Ahora no" sí es haberlo visto: se queda en el centro, pero sin marcar
    // como pendiente, porque ya se decidió dejarlo para después.
    if (watcherPromptEntryId) markNotificationsRead([watcherPromptEntryId]);
    markWatcherItemsHandled(watcherPromptItems.map(item => item.key));
    hideWatcherPrompt();
    return { success: true };
  });

  /** Fuerza un ciclo del vigilante; usado por el botón "Comprobar ahora". */
  ipcMain.handle('watcher:check-now', () => {
    resetDesktopWatcherBaseline();
    return { success: true };
  });

  ipcMain.handle('watcher:status', () => {
    const settings = readWatcherSettings(config);
    return {
      ...settings,
      promptVisible: Boolean(watcherPromptWin && !watcherPromptWin.isDestroyed() && watcherPromptWin.isVisible()),
    };
  });

  /**
   * Crece o encoge el aviso manteniendo su borde inferior: el desplegable de
   * carpeta necesita sitio hacia arriba y no cabe en el alto original.
   */
  ipcMain.handle('watcher:resize', (_event, delta: unknown) => {
    const win = watcherPromptWin;
    if (!win || win.isDestroyed()) return false;
    const amount = Math.max(-400, Math.min(400, Math.round(Number(delta) || 0)));
    if (!amount) return true;
    const bounds = win.getBounds();
    const height = Math.max(120, bounds.height + amount);
    win.setBounds({ x: bounds.x, y: bounds.y - (height - bounds.height), width: bounds.width, height });
    return true;
  });

  /** Pausa la cuenta regresiva mientras el puntero está sobre el aviso. */
  ipcMain.handle('watcher:hold', (_event, hold: unknown) => {
    if (watcherPromptTimer) { clearTimeout(watcherPromptTimer); watcherPromptTimer = null; }
    if (hold === true || watcherPromptItems.length === 0) return true;
    const seconds = readWatcherSettings(config).promptSeconds;
    watcherPromptTimer = setTimeout(() => {
      watcherPromptTimer = null;
      hideWatcherPrompt();
    }, seconds * 1000);
    return true;
  });

  ipcMain.handle('tray-pin-tip:dismiss', (_event, dontShow: unknown) => {
    if (trayPinTipAutomatic && dontShow === true && !config.hasSeenTrayPinTip) {
      saveConfig({ hasSeenTrayPinTip: true });
    }
    hideTrayPinTip();
    return { success: true };
  });

  ipcMain.handle('tray-pin-tip:open-settings', (_event, dontShow: unknown) => {
    if (trayPinTipAutomatic && dontShow === true && !config.hasSeenTrayPinTip) {
      saveConfig({ hasSeenTrayPinTip: true });
    }
    hideTrayPinTip();
    void openTaskbarIconSettings({
      packaged: app.isPackaged,
      resourcesPath: process.resourcesPath || '',
      appPath: app.getAppPath(),
      mainDirectory: __dirname,
      openExternal: (uri) => shell.openExternal(uri).catch(console.error),
    });
    return { success: true };
  });

  ipcMain.handle('tray-pin-tip:resize', (_event, height: unknown) => {
    if (!trayPinTipWin || trayPinTipWin.isDestroyed()) return false;
    const targetH = Math.round(Number(height) || TRAY_PIN_TIP_HEIGHT);
    trayPinTipWin.setBounds(trayPinTipBounds(targetH));
    return true;
  });

  // --- Centro de notificaciones ---
  ipcMain.handle('notifications:list', () => getNotificationState());

  ipcMain.handle('notifications:mark-seen', (_event, ids: unknown) => {
    const list = Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
    return markNotificationsRead(list);
  });

  ipcMain.handle('notifications:remove', (_event, ids: unknown) => {
    const list = Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
    return deleteNotifications(list);
  });

  ipcMain.handle('notifications:clear', () => clearNotificationState());

  ipcMain.handle('notifications:add-items', (_event, payload: { keys?: unknown; categoryId?: unknown }) => {
    const keys = Array.isArray(payload?.keys) ? payload!.keys.filter((key): key is string => typeof key === 'string') : [];
    const categoryId = typeof payload?.categoryId === 'string' ? payload.categoryId : UNCATEGORIZED_ID;
    const result = addShortcutsToLibrary(findNotificationItems(keys), categoryId);
    deleteNotificationItems(result.keys);
    return { success: result.added > 0, added: result.added, folderId: result.folderId };
  });

  ipcMain.handle('notifications:open-center', () => {
    // Cerrar el aviso aquí no marca nada como leído: el lote sigue pendiente
    // hasta que se vea en el centro.
    hideWatcherPrompt();
    showShelf();
    setTimeout(() => {
      if (shelfWindow && !shelfWindow.isDestroyed()) {
        shelfWindow.webContents.send('open-notification-center');
      }
    }, 300);
    return { success: true };
  });

  // --- Respaldo automático de la configuración ---
  ipcMain.handle('backup:status', () => backupService.status());
  ipcMain.handle('backup:now', () => backupService.run('manual'));
  ipcMain.handle('backup:list', () => backupService.list());
  ipcMain.handle('backup:delete', (_event, fileName) => backupService.remove(String(fileName || '')));
  ipcMain.handle('backup:restore', (_event, fileName) => backupService.restore(String(fileName || '')));

  ipcMain.handle('backup:open-folder', async () => {
    try {
      const { folder } = backupService.status();
      fs.mkdirSync(folder, { recursive: true });
      const failure = await shell.openPath(folder);
      return failure ? { success: false, error: failure } : { success: true, folder };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : String(error) };
    }
  });

  ipcMain.handle('backup:select-folder', async () => {
    isDialogOpen = true; // Bypasa el autohide (hideOnBlur) mientras el diálogo tiene el foco
    const res = await dialog.showOpenDialog(shelfWindow!, {
      title: nativeStrings().backupFolder,
      defaultPath: backupService.status().folder,
      properties: ['openDirectory', 'createDirectory'],
    });
    isDialogOpen = false;
    showShelf();
    if (!res.canceled && res.filePaths.length > 0) return res.filePaths[0];
    return null;
  });

  ipcMain.handle('open-file-location', async (_, filePath) => {
    try {
      if (fs.existsSync(filePath)) {
        shell.showItemInFolder(filePath);
        return { success: true };
      }
      return { success: false, error: 'File does not exist' };
    } catch (e: any) {
      return { success: false, error: e?.message || e };
    }
  });

  ipcMain.handle('copy-to-clipboard', async (_, text) => {
    try {
      clipboard.writeText(String(text ?? ''));
      return { success: true };
    } catch (e: any) {
      return { success: false, error: e?.message || e };
    }
  });

  ipcMain.handle('open-folder', async (_, targetPath) => {
    try {
      const dir = path.dirname(String(targetPath || ''));
      if (!fs.existsSync(dir)) {
        return { success: false, error: 'Folder does not exist' };
      }
      const failure = await shell.openPath(dir);
      return failure ? { success: false, error: failure } : { success: true };
    } catch (e: any) {
      return { success: false, error: e?.message || e };
    }
  });

  ipcMain.handle('open-in-terminal', async (_, targetPath) => {
    try {
      const dir = path.dirname(String(targetPath || ''));
      if (!fs.existsSync(dir)) {
        return { success: false, error: 'Folder does not exist' };
      }
      // Windows Terminal si está instalado; si no, la consola clásica. Las
      // rutas pueden venir de un config importado, así que van como argv
      // discreto (execFile) o como EncodedCommand: nada se interpola en un
      // comando de shell.
      execFile('where.exe', ['wt.exe'], { windowsHide: true }, (err) => {
        if (!err) {
          execFile('wt.exe', windowsTerminalArgs(dir), { windowsHide: true }, (spawnErr) => {
            if (spawnErr) console.warn('[TERMINAL] Windows Terminal launch failed:', spawnErr.message);
          });
        } else {
          execFile('powershell.exe', cmdFallbackArgs(dir), { windowsHide: true }, (spawnErr) => {
            if (spawnErr) console.warn('[TERMINAL] Console fallback launch failed:', spawnErr.message);
          });
        }
      });
      return { success: true };
    } catch (e: any) {
      return { success: false, error: e?.message || e };
    }
  });

  ipcMain.handle('set-hotspots', async (_, corners, delay) => {
    saveConfig({ hotspotCorners: corners, hotspotDelay: delay });
    return { success: true };
  });

  ipcMain.handle('open-dev-tools', async () => {
    shelfWindow?.webContents.openDevTools({ mode: 'detach' });
    return { success: true };
  });

  ipcMain.handle('show-text-context-menu', async (_, { x, y }) => {
    const t = nativeStrings();
    const menu = Menu.buildFromTemplate([
      { label: t.cut, role: 'cut' },
      { label: t.copy, role: 'copy' },
      { label: t.paste, role: 'paste' },
      { label: t.delete, role: 'delete' },
      { type: 'separator' },
      { label: t.selectAll, role: 'selectAll' }
    ]);
    menu.popup({ window: shelfWindow!, x, y });
  });

  ipcMain.handle('export-config', async (_, jsonData) => {
    isDialogOpen = true;
    const res = await dialog.showSaveDialog(shelfWindow!, {
      title: nativeStrings().exportTitle,
      defaultPath: 'cyber-tray-backup.json',
      filters: [{ name: 'JSON', extensions: ['json'] }]
    });
    isDialogOpen = false;
    showShelf();
    if (!res.canceled && res.filePath) {
      fs.writeFileSync(res.filePath, embedIconsInBackupPayload(jsonData), 'utf-8');
      return res.filePath;
    }
    return null;
  });

  ipcMain.handle('import-config', async () => {
    isDialogOpen = true;
    const res = await dialog.showOpenDialog(shelfWindow!, {
      title: nativeStrings().importTitle,
      filters: [{ name: 'JSON', extensions: ['json'] }],
      properties: ['openFile']
    });
    isDialogOpen = false;
    showShelf();
    if (!res.canceled && res.filePaths.length > 0) {
      return fs.readFileSync(res.filePaths[0], 'utf-8');
    }
    return null;
  });

  // --- Almacenamiento Dinámico Independiente ---
  ipcMain.handle('saveConfig', async (_, newConfig, options?: { broadcastReload?: boolean }) => {
    const success = saveConfig(newConfig, options);
    if (success && options?.broadcastReload !== false) {
      alignWindows();
    }
    return { success, revision: configRevision };
  });

  ipcMain.handle('loadConfig', async () => {
    loadConfig();
    return config;
  });

  ipcMain.handle('get-config-path', async () => {
    return CONFIG_FILE;
  });

  ipcMain.handle('open-data-folder', async () => {
    shell.openPath(app.getPath('userData'));
  });

  ipcMain.handle('set-always-on-top', async (_, enabled) => {
    saveConfig({ alwaysOnTop: enabled });
    alignWindows();
    return { success: true };
  });

  // Retención del panel: mientras haya un motivo activo el panel no se oculta
  // al perder el foco. Lo usa la UI para las vistas con estado en memoria que
  // se perdería al desmontarse (el escaneo de importación, por ejemplo). No
  // bloquea el cierre manual: botón, atajo global, bandeja y UAC siguen
  // ocultando el panel con normalidad.
  ipcMain.handle('set-shelf-hold', async (_, reason, active) => {
    const key = String(reason || 'default');
    if (active) {
      shelfHoldReasons.add(key);
    } else {
      shelfHoldReasons.delete(key);
    }
    if (!isShelfHeld() && shelfWindow && !shelfWindow.isDestroyed() && shelfWindow.isVisible() && !shelfWindow.isFocused() && config.hideOnBlur) {
      setTimeout(() => {
        if (isShelfHeld() || isDragActive || isDialogOpen) return;
        if (shelfWindow && !shelfWindow.isDestroyed() && !shelfWindow.isFocused()) {
          hideShelf();
        }
      }, 200);
    }
    return { success: true, held: isShelfHeld() };
  });

  // --- Canales de CyberTray ---
  ipcMain.handle('set-drag-active', async (_, active) => {
    isDragActive = active;
    if (!active && shelfWindow && !shelfWindow.isDestroyed() && !shelfWindow.isFocused() && config.hideOnBlur) {
      setTimeout(() => {
        if (!isDragActive && shelfWindow && !shelfWindow.isFocused()) {
          hideShelf();
        }
      }, 200);
    }
  });

  ipcMain.handle('run-desktop-sweep', async () => {
    try {
      const desktopPath = app.getPath('desktop');
      const targetVaultPath = getVaultPath();

      // Ensure vault directory exists
      if (!fs.existsSync(targetVaultPath)) {
        fs.mkdirSync(targetVaultPath, { recursive: true });
      }

      const files = fs.readdirSync(desktopPath);
      let count = 0;
      const sweptShortcuts: any[] = [];

      for (const file of files) {
        const fullPath = path.join(desktopPath, file);
        const ext = path.extname(file).toLowerCase();

        // Skip folders/files that are links (.lnk, .url), or desktop.ini
        if (ext === '.lnk' || ext === '.url' || file.toLowerCase() === 'desktop.ini') {
          continue;
        }

        try {
          const stats = fs.statSync(fullPath);
          // Determine unique target filename to prevent collisions
          let targetName = file;
          let targetFullPath = path.join(targetVaultPath, targetName);
          let suffix = 1;

          while (fs.existsSync(targetFullPath)) {
            const baseName = path.basename(file, ext);
            targetName = `${baseName}_${suffix}${ext}`;
            targetFullPath = path.join(targetVaultPath, targetName);
            suffix++;
          }

          // Move the file/folder
          fs.renameSync(fullPath, targetFullPath);
          count++;

          // Extract high-quality icon if it's a file → PNG on disk
          let iconFileUrl = '';
          try {
            if (fs.existsSync(targetFullPath) && stats.isFile()) {
              let icon = await app.getFileIcon(targetFullPath, { size: 'large' });
              if (!icon || icon.isEmpty()) {
                icon = await app.getFileIcon(targetFullPath, { size: 'normal' });
              }
              if (icon && !icon.isEmpty()) {
                iconFileUrl = persistNativeIcon(icon, `sweep-${Date.now() + count}`);
              }
            }
          } catch (e) {
            console.warn('getFileIcon fail for swept file:', e);
          }

          sweptShortcuts.push({
            id: Date.now() + count + Math.floor(Math.random() * 1000),
            name: path.basename(file, ext), // Store original clean name
            path: targetFullPath,
            category: 'vault',
            iconPath: iconFileUrl,
            isAdmin: false,
            delay: 0,
            arguments: '',
            usageCount: 0,
            addedTimestamp: Date.now()
          });

        } catch (fileErr) {
          console.error(`Error sweeping file ${file}:`, fileErr);
        }
      }

      if (count > 0) {
        // Save swept items to config shortcutsList
        const existingShortcuts = (config as any).shortcutsList || [];
        const updatedShortcuts = [...existingShortcuts, ...sweptShortcuts];
        saveConfig({ shortcutsList: updatedShortcuts });
      }

      return { success: true, count };
    } catch (err: any) {
      console.error('Desktop sweep failed:', err);
      return { success: false, error: err?.message || err };
    }
  });

  ipcMain.handle('get-default-vault-path', async () => {
    return path.join(app.getPath('userData'), 'CyberTray_files');
  });

  ipcMain.handle('open-vault-folder', async () => {
    const targetVaultPath = getVaultPath();
    if (!fs.existsSync(targetVaultPath)) {
      fs.mkdirSync(targetVaultPath, { recursive: true });
    }
    shell.openPath(targetVaultPath);
    return true;
  });

  ipcMain.handle('select-vault-folder', async () => {
    isDialogOpen = true; // Bypasa el autohide (hideOnBlur) mientras el diálogo nativo tiene el foco
    const res = await dialog.showOpenDialog(shelfWindow!, {
      title: nativeStrings().vaultFolder,
      defaultPath: getVaultPath(),
      properties: ['openDirectory', 'createDirectory'],
    });
    isDialogOpen = false;
    showShelf(); // Reenfoca y muestra el panel al cerrar el diálogo
    if (!res.canceled && res.filePaths.length > 0) {
      return res.filePaths[0];
    }
    return null;
  });

  ipcMain.handle('import-file-to-vault', async (_event, filePath: string) => {
    try {
      const targetVaultPath = getVaultPath();
      if (!fs.existsSync(targetVaultPath)) {
        fs.mkdirSync(targetVaultPath, { recursive: true });
      }

      const file = path.basename(filePath);
      const ext = path.extname(filePath);
      const baseName = path.basename(filePath, ext);

      // Determine unique target path to prevent collisions
      let targetName = file;
      let targetFullPath = path.join(targetVaultPath, targetName);
      let suffix = 1;

      while (fs.existsSync(targetFullPath)) {
        targetName = `${baseName}_${suffix}${ext}`;
        targetFullPath = path.join(targetVaultPath, targetName);
        suffix++;
      }

      // Copy file or folder recursively
      fs.cpSync(filePath, targetFullPath, { recursive: true });

      // Extract high-quality icon → PNG on disk
      let iconFileUrl = '';
      try {
        const stats = fs.statSync(targetFullPath);
        if (stats.isFile()) {
          let icon = await app.getFileIcon(targetFullPath, { size: 'large' });
          if (!icon || icon.isEmpty()) {
            icon = await app.getFileIcon(targetFullPath, { size: 'normal' });
          }
          if (icon && !icon.isEmpty()) {
            iconFileUrl = persistNativeIcon(icon, iconKeyForPath(targetFullPath));
          }
        }
      } catch (e) {
        console.warn('getFileIcon fail for imported file:', e);
      }

      return {
        success: true,
        path: targetFullPath,
        iconPath: iconFileUrl,
        name: baseName
      };
    } catch (err: any) {
      console.error('Import file to vault failed:', err);
      return { success: false, error: err?.message || err };
    }
  });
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
function isLocalResourceAllowed(targetPath: string): boolean {
  let resolved: string;
  try {
    resolved = path.resolve(targetPath);
  } catch {
    return false;
  }

  const allowedRoots: string[] = [
    getIconsDir(),
    getAssetsDir(),
    app.getAppPath(),
    path.join(app.getAppPath(), 'public'),
  ];

  // Archivos que el usuario eligió personalmente como fondo o sonido.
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

  // Iconos que la propia app gestiona en los accesos guardados.
  const shortcutIcons = Array.isArray(config.shortcutsList)
    ? config.shortcutsList.map((s: any) => s?.iconPath).filter((p: any) => typeof p === 'string' && p)
    : [];
  for (const iconPath of shortcutIcons) {
    if (!iconPath.startsWith('local-resource:')) continue;
    try {
      const decoded = decodeURIComponent(iconPath.replace(/^local-resource:\/\/\/?/i, ''));
      allowedRoots.push(path.resolve(decoded));
    } catch {
      // Ruta inválida: se ignora.
    }
  }

  return allowedRoots.some((root) => {
    const normalizedRoot = path.resolve(root);
    return resolved === normalizedRoot || resolved.startsWith(normalizedRoot + path.sep);
  });
}

function registerLocalResourceProtocol() {
  protocol.handle('local-resource', (request) => {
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
      if (fs.existsSync(normalizedPath)) {
        const data = fs.readFileSync(normalizedPath);
        const ext = path.extname(normalizedPath).toLowerCase();
        let contentType = 'application/octet-stream';
        if (ext === '.jpg' || ext === '.jpeg') contentType = 'image/jpeg';
        else if (ext === '.png') contentType = 'image/png';
        else if (ext === '.gif') contentType = 'image/gif';
        else if (ext === '.webp') contentType = 'image/webp';
        else if (ext === '.svg') contentType = 'image/svg+xml';
        else if (ext === '.mp3') contentType = 'audio/mpeg';
        else if (ext === '.wav') contentType = 'audio/wav';
        else if (ext === '.ogg') contentType = 'audio/ogg';
        else if (ext === '.aac') contentType = 'audio/aac';
        else if (ext === '.m4a') contentType = 'audio/mp4';
        
        return new Response(data, {
          headers: { 'Content-Type': contentType }
        });
      }
      return new Response('File not found', { status: 404 });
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
  registerIpcHandlers();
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
  registerShortcutHotkeys(config.shortcutsList || []);
  // Se repite el registro unos segundos después: el renderer todavía no está
  // escuchando al arrancar, y así los conflictos de atajo se pueden notificar.
  setTimeout(() => registerShortcutHotkeys(config.shortcutsList || []), 2500);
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
  initUpdater({ autoUpdate: bootAutoUpdate });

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
  if (trayMenuPrewarmTimer) { clearTimeout(trayMenuPrewarmTimer); trayMenuPrewarmTimer = null; }
  if (trayPinTipTimer) { clearTimeout(trayPinTipTimer); trayPinTipTimer = null; }
  if (trayPinTipWin && !trayPinTipWin.isDestroyed()) {
    try { trayPinTipWin.destroy(); } catch { /* ignore */ }
    trayPinTipWin = null;
  }
  globalShortcut.unregisterAll();
  unregisterShortcutHotkeys();
  stopHotspotPolling();
  stopDesktopWatcher();
  backupService.stop();
});
