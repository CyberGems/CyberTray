/**
 * The tray pin-tip window: its lifecycle (create on demand, hide) and the
 * automatic-scheduling guard (seen tip, onboarding done). The geometry and
 * the dismissal rules live in the pure trayPinTip module; the only main.ts
 * surface this needs is the live config, injected through the context.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, screen } from 'electron';
import { brandPaletteForSurface, normalizeAccentTint } from '../src/lib/accentTints';
import { normalizeSurfaceTheme, type CyberTrayConfig } from '../src/lib/configDefaults';
import { resolveLanguage } from '../src/shared/languages';
import {
  computeTrayPinTipBounds,
  isPinTipOnboardingCompleted,
  pickTrayPinTipAnchor,
  shouldShowAutomaticPinTip,
  TRAY_PIN_TIP_HEIGHT,
  TRAY_PIN_TIP_WIDTH,
  type Rect,
  type TrayPinTipState,
} from './trayPinTip';
import { lockNavigation } from './windowSecurity';

// Mismo patrón que main.ts: el bundle es ESM y no trae __dirname global.
const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface TrayPinTipWindowContext {
  getConfig(): CyberTrayConfig;
  getTrayBounds?: () => Rect | null;
}

export function createTrayPinTipWindow(ctx: TrayPinTipWindowContext) {

  let trayPinTipWin: BrowserWindow | null = null;
  const PIN_TIP_BLEED = 44;
  let pinTipHoverTimer: ReturnType<typeof setInterval> | null = null;
  let pinTipInteractive = false;

  // The 44 px transparent bleed only carries the card shadow. Electron
  // hit-tests the whole window, so the bleed would block the tray icons below
  // the card. Watch the cursor while the tip is visible: inside the card the
  // tip takes the mouse, outside clicks pass through to the windows below.
  function stopPinTipHoverWatch(): void {
    if (pinTipHoverTimer) { clearInterval(pinTipHoverTimer); pinTipHoverTimer = null; }
    pinTipInteractive = false;
  }

  function updatePinTipHover(): void {
    const win = trayPinTipWin;
    if (!win || win.isDestroyed() || !win.isVisible()) return;
    const b = win.getBounds();
    const p = screen.getCursorScreenPoint();
    const inside =
      p.x >= b.x + PIN_TIP_BLEED && p.x <= b.x + b.width - PIN_TIP_BLEED &&
      p.y >= b.y + PIN_TIP_BLEED && p.y <= b.y + b.height - PIN_TIP_BLEED;
    if (inside === pinTipInteractive) return;
    pinTipInteractive = inside;
    win.setIgnoreMouseEvents(!inside, { forward: true });
  }

  function startPinTipHoverWatch(win: BrowserWindow): void {
    if (!win || win.isDestroyed()) return;
    pinTipInteractive = false;
    win.setIgnoreMouseEvents(true, { forward: true });
    if (!pinTipHoverTimer) pinTipHoverTimer = setInterval(updatePinTipHover, 60);
  }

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

  // Geometry lives in trayPinTip (pure and testable); here we resolve the work
  // area of the display that owns the tray icon, falling back to the cursor
  // and finally to the primary display.
  function trayPinTipWorkArea() {
    let trayBounds: Rect | null = null;
    try { trayBounds = ctx.getTrayBounds?.() ?? null; } catch { trayBounds = null; }
    let cursor: { x: number; y: number } | null = null;
    try { cursor = screen.getCursorScreenPoint(); } catch { cursor = null; }
    const anchor = pickTrayPinTipAnchor(trayBounds, cursor);
    try {
      const display = anchor ? screen.getDisplayNearestPoint(anchor) : screen.getPrimaryDisplay();
      return display.workArea;
    } catch {
      return screen.getPrimaryDisplay().workArea;
    }
  }

  function trayPinTipBounds(height = TRAY_PIN_TIP_HEIGHT) {
    return computeTrayPinTipBounds(trayPinTipWorkArea(), height);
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
        sandbox: true,
        backgroundThrottling: false,
      },
    });

    trayPinTipWin.setAlwaysOnTop(true, 'pop-up-menu');
    trayPinTipWin.setIgnoreMouseEvents(true, { forward: true });
    lockNavigation(trayPinTipWin);
    trayPinTipWin.loadFile(getTrayPinTipHtmlPath()).catch((error) => {
      console.error('[PIN-TIP] the tray pin tip failed to load:', error);
    });

    trayPinTipWin.on('closed', () => {
      stopPinTipHoverWatch();
      trayPinTipWin = null;
    });

    return trayPinTipWin;
  }

  function isOnboardingCompleted(): boolean {
    return isPinTipOnboardingCompleted(ctx.getConfig());
  }

  function showTrayPinTip(options: { automatic?: boolean } = {}): void {
    const config = ctx.getConfig();
    const automatic = options.automatic === true;
    if (automatic && !shouldShowAutomaticPinTip(config.hasSeenTrayPinTip, isOnboardingCompleted())) return;
    trayPinTipAutomatic = automatic;

    const win = ensureTrayPinTipWindow();
    win.setBounds(trayPinTipBounds(TRAY_PIN_TIP_HEIGHT));

    const reveal = () => {
      if (!trayPinTipWin || trayPinTipWin.isDestroyed()) return;
      const surfaceTheme = normalizeSurfaceTheme(config.surfaceTheme);
      const theme = normalizeAccentTint(config.theme);
      const state: TrayPinTipState = {
        lang: resolveLanguage(config.language),
        theme,
        surfaceTheme,
        brandPalette: brandPaletteForSurface(theme, surfaceTheme),
        automatic: trayPinTipAutomatic,
      };
      trayPinTipWin.webContents.send('tray-pin-tip-state', state);
      startPinTipHoverWatch(trayPinTipWin);
      trayPinTipWin.showInactive();
    };

    if (win.webContents.isLoading()) {
      win.webContents.once('did-finish-load', reveal);
    } else {
      reveal();
    }
  }

  /** Re-sends the state of the visible pin tip after a language or theme change. */
  function refreshTrayPinTip(): void {
    if (!trayPinTipWin || trayPinTipWin.isDestroyed() || !trayPinTipWin.isVisible()) return;
    const config = ctx.getConfig();
    const surfaceTheme = normalizeSurfaceTheme(config.surfaceTheme);
    const theme = normalizeAccentTint(config.theme);
    const state: TrayPinTipState = {
      lang: resolveLanguage(config.language),
      theme,
      surfaceTheme,
      brandPalette: brandPaletteForSurface(theme, surfaceTheme),
      automatic: trayPinTipAutomatic,
    };
    trayPinTipWin.webContents.send('tray-pin-tip-state', state);
  }

  function hideTrayPinTip(): void {
    stopPinTipHoverWatch();
    if (trayPinTipWin && !trayPinTipWin.isDestroyed() && trayPinTipWin.isVisible()) {
      trayPinTipWin.hide();
    }
  }

  function scheduleTrayPinTip(delayMs = 2200): void {
    const config = ctx.getConfig();
    if (trayPinTipTimer) {
      clearTimeout(trayPinTipTimer);
      trayPinTipTimer = null;
    }
    if (!shouldShowAutomaticPinTip(config.hasSeenTrayPinTip, isOnboardingCompleted())) return;
    trayPinTipTimer = setTimeout(() => {
      trayPinTipTimer = null;
      if (shouldShowAutomaticPinTip(config.hasSeenTrayPinTip, isOnboardingCompleted())) {
        showTrayPinTip({ automatic: true });
      }
    }, delayMs);
  }

  return {
    show: showTrayPinTip,
    hide: hideTrayPinTip,
    refresh: refreshTrayPinTip,
    schedule: scheduleTrayPinTip,
    getWin: () => trayPinTipWin,
    isAutomatic: () => trayPinTipAutomatic,
    bounds: trayPinTipBounds,
    dispose: () => {
      stopPinTipHoverWatch();
      if (trayPinTipTimer) { clearTimeout(trayPinTipTimer); trayPinTipTimer = null; }
      if (trayPinTipWin && !trayPinTipWin.isDestroyed()) {
        try { trayPinTipWin.destroy(); } catch { /* ignore */ }
        trayPinTipWin = null;
      }
    },
  };
}
