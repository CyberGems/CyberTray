/**
 * Icon pipeline: high-resolution extraction (PrivateExtractIcons via one
 * PowerShell process), packaged-app logos, the generic-icon baseline, PNG
 * persistence under userData/icons, data-URL embedding for backups and the
 * startup icon migrations. Electron surfaces (app paths, getFileIcon,
 * shell.readShortcutLink, nativeImage factories) are injected through
 * IconPipelineContext so the module carries no Electron runtime import;
 * fs, crypto and path are plain Node. Tests: tests/icon-pipeline.test.ts.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { NativeImage } from 'electron';
import {
  isDataIcon,
  isDiskIconCandidate,
  resolveLocalResourceIcon,
  TRAY_RECENT_ICON_SIZE,
} from './trayRecents';
import { aumidForFamily, packageFamilyFromLnkText, packageIdentityFromLnkText } from '../src/lib/packagedApp';
import { listStartAppIds } from './store-apps';
import { isUrlPath } from '../src/lib/shortcutPath';
import type { CyberTrayConfig } from '../src/lib/configDefaults';

const execFileAsync = promisify(execFile);

// Por debajo de este tamaño un icono se ve blando en el estante (el hueco mide
// entre 28 y 40 px y la pantalla puede estar al 150 %).
export const SMALL_ICON_PX = 128;

/** A library entry as main.ts moves it around before saving. */
export interface StoredShortcut {
  id?: number;
  name?: string;
  path?: string;
  category?: string;
  iconPath?: string;
  arguments?: string;
  cwd?: string;
  isAdmin?: boolean;
  hotkey?: string;
  [key: string]: unknown;
}

export interface IconPipelineContext {
  getPath(name: 'userData' | 'temp'): string;
  getFileIcon(targetPath: string, options: { size: 'large' | 'normal' }): Promise<NativeImage>;
  readShortcutLink(linkPath: string): { target?: string } | null;
  createImageFromBuffer(buffer: Buffer): NativeImage;
  createImageFromDataURL(dataUrl: string): NativeImage;
  createImageFromPath(filePath: string): NativeImage;
  getConfig(): CyberTrayConfig;
  saveConfig(newConfig: Partial<CyberTrayConfig>, options?: { broadcastReload?: boolean }): boolean;
  configFile: string;
}

/** The factory return type, shared with the shortcut resolver context. */
export type IconPipeline = ReturnType<typeof createIconPipeline>;

export function createIconPipeline(ctx: IconPipelineContext) {  function getIconsDir(): string {
    const dir = path.join(ctx.getPath('userData'), 'icons');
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

  function persistNativeIcon(icon: NativeImage, key: string): string {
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

  const pendingIconRequests = new Map<string, Array<(buffer: Buffer | null) => void>>();
  let iconBatchTimer: NodeJS.Timeout | null = null;
  const tempId = () => `${process.pid}-${crypto.randomUUID()}`;

  // Los PNG ya extraídos se guardan en memoria: un mismo ejecutable puede ser el
  // destino de varios accesos y el escaneo se repite cada vez que se abre el
  // diálogo de importación.
  const iconPngCache = new Map<string, Buffer | null>();

  /** Extrae en un solo proceso de PowerShell el icono de todos esos archivos. */
  async function runIconBatch(targets: string[]): Promise<void> {
    const todo = targets.filter((target) => !iconPngCache.has(target));
    if (todo.length === 0) return;

    const stamp = tempId();
    const tempDir = ctx.getPath('temp');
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
      for (const out of outputs.values()) {
        try { fs.unlinkSync(out); } catch { /* ignore */ }
      }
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

    const stamp = tempId();
    const tempDir = ctx.getPath('temp');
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
      const rows: Array<{ name?: unknown; icon?: unknown }> = Array.isArray(raw) ? raw : [raw];
      for (const row of rows) {
        const name = String(row?.name || '').toLowerCase();
        const icon = String(row?.icon || '');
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
          const shortcut = ctx.readShortcutLink(filePath);
          if (shortcut && shortcut.target && fs.existsSync(shortcut.target)) {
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

  function hashNativeImageBitmap(icon: NativeImage): string {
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
    const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
    const { stdout } = await execFileAsync('powershell', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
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
    const stamp = tempId();
    const tempDir = ctx.getPath('temp');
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
          const icon = await ctx.getFileIcon(probe, { size });
          if (icon && !icon.isEmpty()) hashes.add(hashNativeImageBitmap(icon));
        }
      }

      // Rasterización de System.Drawing, en 32 px y en 256 px.
      for (const output of outputs) {
        try {
          if (!fs.existsSync(output)) continue;
          const png = fs.readFileSync(output);
          if (png.length <= 100) continue;
          const icon = ctx.createImageFromBuffer(png);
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

  async function isGenericShortcutIcon(icon: NativeImage): Promise<boolean> {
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



  function persistShortcutIconsInPlace(shortcuts?: StoredShortcut[]): StoredShortcut[] | undefined {
    if (!Array.isArray(shortcuts)) return shortcuts;
    return shortcuts.map((s: StoredShortcut) => {
      if (s?.iconPath && String(s.iconPath).startsWith('data:')) {
        return { ...s, iconPath: persistDataUrlIfNeeded(s.iconPath, String(s.id || iconKeyForPath(s.path || 'icon'))) };
      }
      return s;
    });
  }

  function localResourceToFsPath(iconPath: string | undefined): string | null {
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

  function embedIconsInShortcuts(shortcuts: StoredShortcut[]): StoredShortcut[] {
    return shortcuts.map((s: StoredShortcut) => {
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
      return JSON.stringify(parsed, null, 2);
    } catch {
      return jsonData;
    }
  }

  function migrateConfigIconsToDisk() {
    const config = ctx.getConfig();
    const migrated = persistShortcutIconsInPlace(config.shortcutsList);
    if (!migrated || migrated === config.shortcutsList) return;
    const changed = migrated.some((s: StoredShortcut, i: number) => s.iconPath !== config.shortcutsList?.[i]?.iconPath);
    if (!changed) return;
    config.shortcutsList = migrated;
    try {
      fs.writeFileSync(ctx.configFile, JSON.stringify(config, null, 2), 'utf-8');
      console.log(`[CyberTray] Migrated ${migrated.filter((s: StoredShortcut) => String(s.iconPath || '').startsWith('local-resource:')).length} shortcut icons to disk`);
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
    const config = ctx.getConfig();
    const list: StoredShortcut[] = Array.isArray(config.shortcutsList) ? config.shortcutsList : [];
    const candidates = list.filter(item => isUrlPath(item?.path) && localResourceToFsPath(item?.iconPath));
    if (candidates.length < 2) return;

    const buckets = new Map<string, StoredShortcut[]>();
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
      ctx.saveConfig({ shortcutsList: list });
      console.log(`[CyberTray] Cleared ${cleared} generic web icons`);
    } catch (err) {
      console.error('Error clearing generic web icons:', err);
    }
  }


  const recentIconCache = new Map<string, NativeImage>();

  function loadRecentIcon(iconPath?: string): NativeImage | undefined {
    if (!iconPath) return undefined;

    let sourceKey = iconPath;
    let image: NativeImage;

    if (isDataIcon(iconPath)) {
      const cached = recentIconCache.get(sourceKey);
      if (cached) return cached;
      image = ctx.createImageFromDataURL(iconPath);
    } else if (/^local-resource:\/\//i.test(iconPath)) {
      const resolved = resolveLocalResourceIcon(iconPath);
      if (!resolved) return undefined;
      sourceKey = resolved.cacheKey;
      const cached = recentIconCache.get(sourceKey);
      if (cached) return cached;
      if (!fs.existsSync(resolved.filePath)) return undefined;
      image = ctx.createImageFromPath(resolved.filePath);
    } else {
      if (!isDiskIconCandidate(iconPath) || !fs.existsSync(iconPath)) return undefined;
      sourceKey = iconPath;
      const cached = recentIconCache.get(sourceKey);
      if (cached) return cached;
      image = ctx.createImageFromPath(iconPath);
    }

    if (image.isEmpty()) return undefined;
    const sized = image.resize({ width: TRAY_RECENT_ICON_SIZE, height: TRAY_RECENT_ICON_SIZE });
    if (sized.isEmpty()) return undefined;
    recentIconCache.set(sourceKey, sized);
    return sized;
  }



  // Consultas de caché para el flujo de resolución de main.ts.
  function hasIconPngCached(target: string): boolean {
    return iconPngCache.has(target);
  }

  function hasPackagedLogo(name: string): boolean {
    return packagedIconCache.has(name.toLowerCase());
  }

  function isPackagedLogoMiss(name: string): boolean {
    return packagedIconMisses.has(name.toLowerCase());
  }

  function markPackagedLogoMiss(name: string): void {
    packagedIconMisses.add(name.toLowerCase());
  }

  function getPackagedLogo(name: string): Buffer | undefined {
    return packagedIconCache.get(name.toLowerCase());
  }

  function deletePackagedLogo(name: string): void {
    packagedIconCache.delete(name.toLowerCase());
  }

  function forgetPackagedLogoMiss(name: string): void {
    packagedIconMisses.delete(name.toLowerCase());
  }

  function clearIconPngCache(): void {
    iconPngCache.clear();
  }

  return {    getIconsDir,
    persistPngBuffer,
    persistNativeIcon,
    requestIconPng,
    extractIconPngWithPowerShell,
    packagedIdentityFromLnk,
    resolvePackagedAppLogos,
    prefetchImportIcons,
    getGenericShortcutIconHashes,
    isGenericShortcutIcon,
    persistShortcutIconsInPlace,
    persistDataUrlIfNeeded,
    embedIconsInShortcuts,
    embedIconsInBackupPayload,
    localResourceToFsPath,
    iconKeyForPath,
    toLocalResourceUrl,
    migrateConfigIconsToDisk,
    migrateGenericUrlIcons,
    loadRecentIcon,
    hasIconPngCached,
    hasPackagedLogo,
    isPackagedLogoMiss,
    markPackagedLogoMiss,
    getPackagedLogo,
    deletePackagedLogo,
    forgetPackagedLogoMiss,
    clearIconPngCache,
  };
}
