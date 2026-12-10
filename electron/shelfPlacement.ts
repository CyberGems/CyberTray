/**
 * Shelf placement: which display the shelf lives on and the exact content
 * bounds it gets there. The decisions live in the pure windowPlacement
 * module; this factory resolves the `screen` queries, owns the display
 * cache and aligns the shelf window, with the window and the config
 * injected through the context.
 */
import { screen } from 'electron';
import type { BrowserWindow } from 'electron';
import {
  isFollowCursorMonitor,
  overlayBoundsWithFloor,
  pickTargetDisplay,
  sameBounds,
  shelfBounds,
  type DisplayLike,
} from './windowPlacement';
import type { CyberTrayConfig } from '../src/lib/configDefaults';

export interface ShelfPlacementContext {
  getShelfWindow(): BrowserWindow | null;
  getConfig(): CyberTrayConfig;
}

export function createShelfPlacement(ctx: ShelfPlacementContext) {
  let cachedDisplays: Electron.Display[] = [];

  function updateCachedDisplays() {
    try {
      cachedDisplays = screen.getAllDisplays();
    } catch (e) {
      console.error('[MONITOR] Error updating cached displays:', e);
    }
  }



  // La decisión de monitor y de rectángulos vive en windowPlacement (pura y
  // testeable); aquí solo se resuelven las consultas a `screen`.
  function getTargetDisplay(cursor?: Electron.Point): Electron.Display {
    const config = ctx.getConfig();
    // Los casts conservan la identidad del objeto: pickTargetDisplay devuelve el
    // mismo Electron.Display que recibió, con su workArea intacto.
    const chosen = pickTargetDisplay({
      followCursor: isFollowCursorMonitor(config.monitorId),
      nearest: (point) => screen.getDisplayNearestPoint(point) as unknown as DisplayLike,
      point: cursor ?? screen.getCursorScreenPoint(),
      displays: screen.getAllDisplays() as unknown as DisplayLike[],
      monitorId: config.monitorId,
      savedBounds: config.monitorBounds ?? null,
      primary: screen.getPrimaryDisplay() as unknown as DisplayLike,
    });
    return chosen as unknown as Electron.Display;
  }

  /**
   * Size the visible client to the work area. On Windows, frameless windows keep
   * WS_THICKFRAME by default (~7px invisible DWM border), so setBounds(workArea)
   * leaves a desktop/taskbar peek on the edges. Content bounds + thickFrame:false
   * match what maximize() does in CyberLauncher without using maximize().
   */
  function applyOverlayBounds(display?: Electron.Display) {
    const shelfWindow = ctx.getShelfWindow();
    if (!shelfWindow || shelfWindow.isDestroyed()) return;
    const wa = shelfBounds(display ?? getTargetDisplay());
    // Si ya está en su sitio no se toca: mover o redimensionar una ventana
    // visible justo después de mostrarla provoca un parpadeo.
    try {
      const current = shelfWindow.getContentBounds();
      if (sameBounds(current, wa)) {
        return;
      }
    } catch { /* si no se puede leer, se aplica igualmente */ }
    try {
      shelfWindow.setResizable(true);
      shelfWindow.setContentBounds(wa, false);
      // Chromium puede ajustar el rectángulo (DPI, marcos): si lo aplicado
      // difiere del pedido, se re-aplica con el floor de 1px del módulo.
      const got = shelfWindow.getContentBounds();
      if (!sameBounds(got, wa)) {
        shelfWindow.setContentBounds(overlayBoundsWithFloor(wa), false);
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



  function alignWindows() {
    const config = ctx.getConfig();
    const shelfWindow = ctx.getShelfWindow();
    const display = getTargetDisplay();

    if (shelfWindow && !shelfWindow.isDestroyed()) {
      applyOverlayBounds(display);
      shelfWindow.setAlwaysOnTop(config.alwaysOnTop);
      shelfWindow.setSkipTaskbar(!config.showTaskbarIcon);
    }
  }



  return {
    updateCachedDisplays,
    getTargetDisplay,
    applyOverlayBounds,
    alignWindows,
    getCachedDisplays: () => cachedDisplays,
  };
}

