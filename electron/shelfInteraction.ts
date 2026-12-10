/**
 * Shelf interaction: the visibility state machine (show/hide/toggle, the
 * blur guard, click-through and the show animation timer) plus the corner
 * hotspot polling that drives it. The shelf window itself and the power
 * flags stay in main.ts and arrive through ShelfInteractionContext; the
 * placement math stays in the pure windowPlacement module behind
 * shelfPlacement.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, screen } from 'electron';
import type { BrowserWindow } from 'electron';
import { HotspotGesture, type HotspotPosition } from './hotspot-gesture';
import { createWindowsHotspotCursor } from './windows-hotspot-cursor';
import type { CyberTrayConfig } from '../src/lib/configDefaults';

// Mismo patrón que main.ts: el bundle es ESM y no trae __dirname global.
const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface ShelfInteractionContext {
  getShelfWindow(): BrowserWindow | null;
  getConfig(): CyberTrayConfig;
  getTargetDisplay(cursor?: Electron.Point): Electron.Display;
  applyOverlayBounds(display?: Electron.Display): void;
  createWindows(): void;
  isDragActive(): boolean;
  isDialogOpen(): boolean;
  isShelfHeld(): boolean;
  getScreenLocked(): boolean;
  isSystemSuspended(): boolean;
  getCachedDisplays(): Electron.Display[];
}

export function createShelfInteraction(ctx: ShelfInteractionContext) {

  let hotspotTimer: NodeJS.Timeout | null = null;
  const hotspotGesture = new HotspotGesture();
  let hotspotRevision = 0;
  let windowsHotspotCursor: ReturnType<typeof createWindowsHotspotCursor> | null = null;

  const HOTSPOT_CORNER_THRESHOLD = 4;
  const HOTSPOT_EXIT_THRESHOLD = 30;
  let shelfAnimationTimer: NodeJS.Timeout | null = null;
  let shelfOpen = false;
  let blurGuardUntil = 0;
  let nextShowClickThrough = false;
  let shelfClickThrough = false;

  function stopShelfAnimation() {
    if (shelfAnimationTimer) {
      clearInterval(shelfAnimationTimer);
      shelfAnimationTimer = null;
    }
  }

  function setShelfClickThrough(enabled: boolean) {
    const shelfWindow = ctx.getShelfWindow();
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
    const shelfWindow = ctx.getShelfWindow();
    return !!(shelfOpen && shelfWindow && !shelfWindow.isDestroyed() && shelfWindow.isVisible());
  }

  function showShelf(cursor?: Electron.Point) {
    const shelfWindow = ctx.getShelfWindow();
    if (!shelfWindow || shelfWindow.isDestroyed()) return;
    stopShelfAnimation();
    shelfOpen = true;

    const display = ctx.getTargetDisplay(cursor);
    shelfWindow.setAlwaysOnTop(ctx.getConfig().alwaysOnTop);
    shelfWindow.setSkipTaskbar(!ctx.getConfig().showTaskbarIcon);

    try {
      shelfWindow.webContents.setBackgroundThrottling(false);
    } catch { /* ignore */ }

    if (shelfWindow.isMinimized()) {
      shelfWindow.restore();
    }

    shelfWindow.setOpacity(1);
    ctx.applyOverlayBounds(display);
    blurGuardUntil = Date.now() + 1200;
    if (!ctx.getConfig().alwaysOnTop) {
      shelfWindow.setAlwaysOnTop(true);
      shelfWindow.show();
      shelfWindow.focus();
      shelfWindow.setAlwaysOnTop(false);
    } else {
      shelfWindow.show();
      shelfWindow.focus();
    }
    ctx.applyOverlayBounds(display);

    if (nextShowClickThrough) {
      setShelfClickThrough(true);
      nextShowClickThrough = false;
    } else {
      setShelfClickThrough(false);
    }

    if (ctx.getConfig().soundEnabled !== false) {
      shelfWindow.webContents.send('play-launch-sound');
    }
    shelfWindow.webContents.send('shelf-state-change', true);
    startHotspotPolling();
  }

  function hideShelf() {
    const shelfWindow = ctx.getShelfWindow();
    if (!shelfWindow || shelfWindow.isDestroyed()) return;
    stopShelfAnimation();
    shelfOpen = false;
    setShelfClickThrough(false);
    shelfWindow.hide();
    startHotspotPolling();
    try {
      ctx.applyOverlayBounds();
    } catch { /* ignore */ }
    shelfWindow.webContents.send('shelf-state-change', false);
    try {
      shelfWindow.webContents.setBackgroundThrottling(true);
    } catch { /* ignore */ }
  }

  function toggleShelf() {
    const shelfWindow = ctx.getShelfWindow();
    if (!shelfWindow || shelfWindow.isDestroyed()) {
      ctx.createWindows();
      return;
    }
    if (shelfOpen || shelfWindow.isVisible()) {
      hideShelf();
    } else {
      showShelf();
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
    return Array.isArray(ctx.getConfig().hotspotCorners) ? ctx.getConfig().hotspotCorners : [];
  }

  function getCursorHotspotState({ x, y }: Electron.Point, corners: string[]): HotspotPosition | null {
    const cached = ctx.getCachedDisplays();
    const displays = cached.length > 0 ? cached : screen.getAllDisplays();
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
          const window = ctx.getShelfWindow();
          if (ctx.getScreenLocked() || ctx.isSystemSuspended() || !window || window.isDestroyed()) return;

          const revision = hotspotRevision;
          const native = windowsHotspotCursor;
          const sample = native ? await native.read() : screen.getCursorScreenPoint();
          if (timer !== hotspotTimer || revision !== hotspotRevision || window !== ctx.getShelfWindow() || window.isDestroyed()) return;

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
          const dwell = typeof ctx.getConfig().hotspotDelay === 'number' ? ctx.getConfig().hotspotDelay : 300;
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

  /**
   * Windows roba el foco en el show() sin marco: se espera a que pase la
   * guarda de 1.2 s (o lo que falte de ella) y solo entonces se oculta el
   * estante si sigue sin foco y nada lo retiene.
   */
  function onShelfBlur(): void {
    const delay = Math.max(200, blurGuardUntil - Date.now() + 50);
    setTimeout(() => {
      if (ctx.isDragActive() || ctx.isDialogOpen() || ctx.isShelfHeld()) return;
      if (!shelfOpen) return;
      if (Date.now() < blurGuardUntil) return;
      const win = ctx.getShelfWindow();
      if (win && !win.isDestroyed() && !win.isFocused()) {
        hideShelf();
      }
    }, delay);
  }

  return {
    showShelf,
    hideShelf,
    toggleShelf,
    startHotspotPolling,
    stopHotspotPolling,
    resetHotspotGesture,
    isShelfCurrentlyOpen,
    getShelfOpen: () => shelfOpen,
    onShelfBlur,
  };
}

