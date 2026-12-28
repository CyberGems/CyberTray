/**
 * Shortcut resolution: a stored path becomes the launch target, the visible
 * name, the arguments and cwd, plus the best icon source for it. .lnk files
 * resolve through the shell (target, AUMID, packaged identity), .url files
 * through their content (Steam included), and the icon walks the pipeline
 * sources in priority order. Electron surfaces are injected through
 * ShortcutResolverContext; fs, path and the child processes are plain Node.
 * Pure helpers: cleanShortcutIconSource and chooseIconLookupSource, tested
 * in tests/shortcut-resolver.test.ts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { NativeImage } from 'electron';
import { isStoreAppUserModelId } from './store-app-launch';
import { resolveSteamGameExecutable, steamAppIdFromUrl } from './steam-library';
import { protocolScheme } from '../src/lib/shortcutPath';
import { SMALL_ICON_PX, type IconPipeline } from './iconPipeline';

const execFileAsync = promisify(execFile);

export interface ShortcutResolverContext {
  readShortcutLink(linkPath: string): { target?: string; args?: string; cwd?: string; icon?: string; appUserModelId?: string };
  getFileIcon(targetPath: string, options: { size: 'large' | 'normal' }): Promise<NativeImage>;
  createImageFromBuffer(buffer: Buffer): NativeImage;
  createImageFromPath(filePath: string): NativeImage;
  icons: IconPipeline;
}

/** Los accesos guardan el icono como "archivo.ico,0": el índice no forma
 * parte de la ruta y pasarlo a nativeImage haría fallar la extracción. */
export function cleanShortcutIconSource(raw: string): string {
  return raw.trim().replace(/^"(.*)"$/, '$1').replace(/,\s*-?\d+$/, '');
}

export interface IconLookupInput {
  preferTargetIcon: boolean;
  iconSourcePath: string;
  iconTargetPath: string;
  resolvedPath: string;
  normalized: string;
  exists: (candidate: string) => boolean;
}

/**
 * El icono se busca en el icono propio del acceso, luego en el destino real
 * (el `.exe` manda cuando un acceso de Steam se resolvió a él) y solo al
 * final en el propio `.lnk` o la ruta original.
 */
export function chooseIconLookupSource(input: IconLookupInput): string {
  const { preferTargetIcon, iconSourcePath, iconTargetPath, resolvedPath, normalized, exists } = input;
  const targetIsFile = exists(resolvedPath) && !resolvedPath.toLowerCase().endsWith('.lnk');
  return (preferTargetIcon && targetIsFile)
    ? resolvedPath
    : (iconSourcePath || iconTargetPath || (exists(resolvedPath) ? resolvedPath : normalized));
}

export function createShortcutResolver(ctx: ShortcutResolverContext) {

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
          const shortcut = ctx.readShortcutLink(normalized);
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
            const packaged = await ctx.icons.packagedIdentityFromLnk(normalized);
            if (packaged) {
              resolvedPath = packaged.aumid;
              packagedFamily = packaged.family;
              targetExists = true;
            } else {
              // Fallback con PowerShell (asíncrono para no bloquear el proceso main).
              const escapedPath = normalized.replace(/'/g, "''");
              const psCommand = `$s = New-Object -ComObject WScript.Shell; $s.CreateShortcut('${escapedPath}').TargetPath`;
              const encoded = Buffer.from(psCommand, 'utf16le').toString('base64');
              const { stdout } = await execFileAsync('powershell', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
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

      const iconKey = ctx.icons.iconKeyForPath(resolvedPath);
      if (iconSourcePath) {
        // Los accesos guardan el icono como "archivo.ico,0": el índice no forma
        // parte de la ruta y pasarlo a nativeImage haría fallar la extracción.
        iconSourcePath = cleanShortcutIconSource(iconSourcePath);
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
      const iconLookupSource = chooseIconLookupSource({
        preferTargetIcon,
        iconSourcePath,
        iconTargetPath,
        resolvedPath,
        normalized,
        exists: (candidate) => fs.existsSync(candidate),
      });

      // 1) Icono propio declarado por el acceso (`.ico`): suele traer 256 px.
      let pendingSmallIconPath = '';
      if (!skipGenericUrlIcon && iconSourcePath) {
        try {
          const icon = ctx.createImageFromPath(iconSourcePath);
          if (icon && !icon.isEmpty() && !(await ctx.icons.isGenericShortcutIcon(icon))) {
            const size = icon.getSize();
            if (preferTargetIcon && Math.max(size.width, size.height) < SMALL_ICON_PX) {
              // Demasiado pequeño para el estante: se guarda como último recurso
              // y se deja pasar antes al icono del ejecutable.
              pendingSmallIconPath = iconSourcePath;
            } else {
              iconFileUrl = ctx.icons.persistNativeIcon(icon, iconKey);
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
          const cachedHit = ctx.icons.hasIconPngCached(iconLookupSource);
          const png = await ctx.icons.requestIconPng(iconLookupSource);
          if (png) {
            const candidate = ctx.createImageFromBuffer(png);
            if (!(await ctx.icons.isGenericShortcutIcon(candidate))) {
              iconFileUrl = ctx.icons.persistPngBuffer(png, iconKey);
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
        if (packagedFamily && !ctx.icons.hasPackagedLogo(cacheKey) && !ctx.icons.isPackagedLogoMiss(cacheKey)) {
          ctx.icons.markPackagedLogoMiss(cacheKey);
          await ctx.icons.resolvePackagedAppLogos([{ name: resolvedName, family: packagedFamily }]);
        }
        const packaged = ctx.icons.getPackagedLogo(cacheKey);
        if (packaged) {
          const candidate = ctx.createImageFromBuffer(packaged);
          if (!candidate.isEmpty() && !(await ctx.icons.isGenericShortcutIcon(candidate))) {
            iconFileUrl = ctx.icons.persistPngBuffer(packaged, iconKey);
            iconDebugStep = 'pkg';
          }
        }
      }

      // 3) Icono de 32 px del shell, para lo que no tiene archivo propio.
      if (!iconFileUrl && !skipGenericUrlIcon && fs.existsSync(iconLookupSource)) {
        try {
          let icon = await ctx.getFileIcon(iconLookupSource, { size: 'large' });
          if (!icon || icon.isEmpty()) {
            icon = await ctx.getFileIcon(iconLookupSource, { size: 'normal' });
          }
          if (icon && !icon.isEmpty() && !(await ctx.icons.isGenericShortcutIcon(icon))) {
            iconFileUrl = ctx.icons.persistNativeIcon(icon, iconKey);
          }
        } catch (e) {
          console.warn('Error getFileIcon:', e);
        }
      }

      // 4) Último recurso con PowerShell: es la vía que sí devuelve el logo real
      // cuando `getFileIcon` solo sabe dar la ventana genérica.
      if (!iconFileUrl && !skipGenericUrlIcon) {
        try {
          const pngBuffer = await ctx.icons.extractIconPngWithPowerShell(iconLookupSource);
          if (pngBuffer) {
            const candidate = ctx.createImageFromBuffer(pngBuffer);
            if (!(await ctx.icons.isGenericShortcutIcon(candidate))) {
              iconFileUrl = ctx.icons.persistPngBuffer(pngBuffer, iconKey);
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
          const icon = ctx.createImageFromPath(pendingSmallIconPath);
          if (icon && !icon.isEmpty()) {
            iconFileUrl = ctx.icons.persistNativeIcon(icon, iconKey);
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
        ctx.icons.deletePackagedLogo(cacheKey);
        ctx.icons.forgetPackagedLogoMiss(cacheKey);
        await ctx.icons.resolvePackagedAppLogos([{ name, family }]);
        const buffer = ctx.icons.getPackagedLogo(cacheKey);
        if (!buffer) return { success: false, error: 'not-found' };
        return { success: true, iconPath: ctx.icons.persistPngBuffer(buffer, ctx.icons.iconKeyForPath(raw)) };
      }

      // La extracción a 256 px también está memorizada por ruta: sin vaciarla, un
      // cambio de logo en el mismo ejecutable devolvería el PNG antiguo.
      ctx.icons.clearIconPngCache();
      const info = await resolveFullFileInfo(raw);
      if (!info || !info.iconPath) return { success: false, error: 'not-found' };
      return { success: true, iconPath: info.iconPath };
    } catch (error) {
      console.error('Error refreshing shortcut icon:', error);
      return { success: false, error: String((error as Error)?.message || error) };
    }
  }




  return { resolveFullFileInfo, refreshShortcutIcon };
}
