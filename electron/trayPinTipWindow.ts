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
import { normalizeAccentTint } from '../src/lib/accentTints';
import { normalizeSurfaceTheme, type CyberTrayConfig } from '../src/lib/configDefaults';
import { resolveLanguage } from '../src/shared/languages';
import {
  computeTrayPinTipBounds,
  shouldShowAutomaticPinTip,
  TRAY_PIN_TIP_HEIGHT,
  TRAY_PIN_TIP_WIDTH,
  type TrayPinTipState,
} from './trayPinTip';
import { lockNavigation } from './windowSecurity';

// Mismo patrón que main.ts: el bundle es ESM y no trae __dirname global.
const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface TrayPinTipWindowContext {
  getConfig(): CyberTrayConfig;
}

export function createTrayPinTipWindow(ctx: TrayPinTipWindowContext) {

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

  // La geometría del aviso vive en trayPinTip (pura y testeable); aquí solo se
  // resuelve el área de trabajo del display primario.
  function trayPinTipBounds(height = TRAY_PIN_TIP_HEIGHT) {
    return computeTrayPinTipBounds(screen.getPrimaryDisplay().workArea, height);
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
    const config = ctx.getConfig();
    return Boolean(
      config.onboardingDone ||
      (Array.isArray(config.shortcutsList) && config.shortcutsList.length > 0),
    );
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
      const state: TrayPinTipState = {
        lang: resolveLanguage(config.language),
        theme: normalizeAccentTint(config.theme),
        surfaceTheme: normalizeSurfaceTheme(config.surfaceTheme),
        automatic: trayPinTipAutomatic,
      };
      trayPinTipWin.webContents.send('tray-pin-tip-state', state);
      trayPinTipWin.showInactive();
    };

    if (win.webContents.isLoading()) {
      win.webContents.once('did-finish-load', reveal);
    } else {
      reveal();
    }
  }

  /** Re-sends the state of the visible pin tip after a language change. */
  function refreshTrayPinTip(): void {
    if (!trayPinTipWin || trayPinTipWin.isDestroyed() || !trayPinTipWin.isVisible()) return;
    const config = ctx.getConfig();
    const state: TrayPinTipState = {
      lang: resolveLanguage(config.language),
      theme: normalizeAccentTint(config.theme),
      surfaceTheme: normalizeSurfaceTheme(config.surfaceTheme),
      automatic: trayPinTipAutomatic,
    };
    trayPinTipWin.webContents.send('tray-pin-tip-state', state);
  }

  function hideTrayPinTip(): void {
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
      if (trayPinTipTimer) { clearTimeout(trayPinTipTimer); trayPinTipTimer = null; }
      if (trayPinTipWin && !trayPinTipWin.isDestroyed()) {
        try { trayPinTipWin.destroy(); } catch { /* ignore */ }
        trayPinTipWin = null;
      }
    },
  };
}
