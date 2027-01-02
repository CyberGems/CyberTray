/**
 * The custom tray menu window: its lifecycle (prewarm, blur hide, stale
 * destroy), the anchor and geometry plumbing and the state payload sent to
 * the menu renderer. The placement math lives in the pure trayMenuState and
 * trayMenuGeometry modules; the main-process surfaces this needs (the tray
 * icon, quitting, recents, shelf state, language, version and recent-icon
 * loading) come through TrayMenuWindowContext.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, screen } from 'electron';
import type { NativeImage, Rectangle, Tray } from 'electron';
import {
  boundsClose,
  buildTrayMenuStatePayload,
  isWithinBlurGrace,
  pickTrayAnchor,
  type Point,
  type Rect,
} from './trayMenuState';
import {
  computeTrayMenuPlacement,
  TRAY_MENU_EST_HEIGHT,
  TRAY_MENU_WINDOW_WIDTH,
  type TrayPoint,
} from './trayMenuGeometry';
import { isStoreAppUserModelId } from './store-app-launch';
import { htmlLang, resolveLanguage } from '../src/shared/languages';
import { translateIn } from '../src/locales';
import type { TrayRecentItem } from './trayRecents';
import { lockNavigation } from './windowSecurity';

// Mismo patrón que main.ts: el bundle es ESM y no trae __dirname global.
const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** Sister app shown in the suite flyout, desc localized via about_suite_<slug>. */
export interface SuiteAppEntry {
  slug: string;
  name: string;
  desc: string;
  site: string;
}

const SUITE_FALLBACK: { slug: string; name: string; site: string }[] = [
  { slug: 'cyberclock', name: 'CyberClock', site: 'https://cybergems.org/apps/cyberclock/' },
  { slug: 'cyberfeeds', name: 'CyberFeeds', site: 'https://cybergems.org/apps/cyberfeeds/' },
  { slug: 'cyberlauncher', name: 'CyberLauncher', site: 'https://cybergems.org/apps/cyberlauncher/' },
  { slug: 'cybermanager', name: 'CyberManager', site: 'https://cybergems.org/apps/cybermanager/' },
  { slug: 'cybernotes', name: 'CyberNotes', site: 'https://cybergems.org/apps/cybernotes/' },
  { slug: 'cyberpaste', name: 'CyberPaste', site: 'https://cybergems.org/apps/cyberpaste/' },
  { slug: 'cyberpdf', name: 'CyberPDF', site: 'https://cybergems.org/apps/cyberpdf/' },
  { slug: 'cybersnap', name: 'CyberSnap', site: 'https://cybergems.org/apps/cybersnap/' },
  { slug: 'cyberviewer', name: 'CyberViewer', site: 'https://cybergems.org/apps/cyberviewer/' },
  { slug: 'cyberwall', name: 'CyberWall', site: 'https://cybergems.org/apps/cyberwall/' },
];

export function getSuiteAppsList(lang: string | undefined): SuiteAppEntry[] {
  try {
    const candidates = [
      path.join(__dirname, '../public/suite/suite.json'),
      path.join(__dirname, '../dist/suite/suite.json'),
      path.join(app.getAppPath(), 'public/suite/suite.json'),
      path.join(app.getAppPath(), 'dist/suite/suite.json'),
    ];
    const found = candidates.find((p) => fs.existsSync(p));
    if (found) {
      const data = JSON.parse(fs.readFileSync(found, 'utf-8'));
      if (data && Array.isArray(data.apps)) {
        return data.apps
          .filter((a: { slug?: unknown; name?: unknown; site?: unknown }) =>
            typeof a.slug === 'string' && typeof a.name === 'string' && a.slug !== 'cybertray')
          .map((a: { slug: string; name: string; site?: string }) => ({
            slug: a.slug,
            name: a.name,
            desc: translateIn(lang, `about_suite_${a.slug}` as never) || a.name,
            site: typeof a.site === 'string' && a.site ? a.site : `https://cybergems.org/apps/${a.slug}/`,
          }));
      }
    }
  } catch { /* fall through to the hardcoded list */ }
  return SUITE_FALLBACK.map((a) => ({
    ...a,
    desc: translateIn(lang, `about_suite_${a.slug}` as never) || a.name,
  }));
}

export interface TrayMenuWindowContext {
  getTray(): Tray | null;
  isQuitting(): boolean;
  getRecents(): TrayRecentItem[];
  isShelfOpen(): boolean;
  getLanguage(): string | undefined;
  getSurfaceTheme(): string | undefined;
  getTheme(): string | undefined;
  getShortcut(): string | undefined;
  getAppVersion(): string;
  loadRecentIcon(iconPath?: string): NativeImage | undefined;
  getShowSuiteRecommendations(): boolean;
}

export function createTrayMenuWindow(ctx: TrayMenuWindowContext) {

  let trayMenuWin: BrowserWindow | null = null;
  let trayMenuLoaded = false;
  let trayMenuPrewarmTimer: NodeJS.Timeout | null = null;
  let trayMenuAnchor: Rect | null = null;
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

  // The placement math lives in trayMenuGeometry (pure and unit-tested); this
  // wrapper only resolves the icon bounds and the monitor work area.
  function trayMenuGeometry(iconBounds: Rect | null | undefined, _windowW: number, windowH: number) {
    const anchor: TrayPoint | null = (iconBounds && typeof iconBounds.x === 'number')
      ? { x: iconBounds.x, y: iconBounds.y, width: iconBounds.width || 0, height: iconBounds.height || 0 }
      : null;
    let cursor: TrayPoint | null = null;
    try {
      const p = screen.getCursorScreenPoint();
      cursor = { x: p.x, y: p.y, width: 0, height: 0 };
    } catch {
      cursor = null;
    }
    const base = anchor ?? cursor ?? { x: 0, y: 0, width: 0, height: 0 };
    const cx = base.x + base.width / 2;
    const cy = base.y + base.height / 2;
    let display: Electron.Display;
    try { display = screen.getDisplayNearestPoint({ x: cx, y: cy }); }
    catch (_) { display = screen.getPrimaryDisplay(); }
    const work = (display && display.workArea) || { x: 0, y: 0, width: TRAY_MENU_WINDOW_WIDTH, height: windowH };

    const placement = computeTrayMenuPlacement(anchor, cursor, work, windowH);
    trayMenuFlyoutSide = placement.flyoutSide;
    trayMenuVerticalAlign = placement.verticalAlign;

    return { x: placement.x, y: placement.y, width: placement.width, height: placement.height };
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
        sandbox: true,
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
      if (isWithinBlurGrace(trayMenuLastShown, Date.now())) return;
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
    if (ctx.isQuitting() || !ctx.getTray() || ctx.getTray()!.isDestroyed()) return;
    trayMenuPrewarmTimer = setTimeout(() => {
      trayMenuPrewarmTimer = null;
      if (ctx.isQuitting() || !ctx.getTray() || ctx.getTray()!.isDestroyed() || trayMenuWin) return;
      try { ensureTrayMenuWin(); } catch { /* ignore */ }
    }, 80);
  }

  function buildTrayMenuState(resetView = false) {
    return buildTrayMenuStatePayload({
      version: ctx.getAppVersion(),
      dev: !app.isPackaged,
      lang: resolveLanguage(ctx.getLanguage()),
      htmlLang: htmlLang(ctx.getLanguage()),
      isVisible: ctx.isShelfOpen(),
      shortcut: ctx.getShortcut() || '',
      recents: ctx.getRecents(),
      // El tooltip nativo del menú muestra el destino; un AUMID ahí es un
      // identificador incomprensible, así que las apps de Store muestran su
      // origen.
      titleFor: (item) => (isStoreAppUserModelId(item.path)
        ? translateIn(ctx.getLanguage(), 'dialog_store_app')
        : item.path),
      iconFor: (item) => {
        const icon = ctx.loadRecentIcon(item.iconPath);
        return icon ? icon.toDataURL() : undefined;
      },
      flyoutSide: trayMenuFlyoutSide,
      verticalAlign: trayMenuVerticalAlign,
      resetView,
      surfaceTheme: ctx.getSurfaceTheme() || 'default',
      theme: ctx.getTheme() || 'cyan',
      suiteApps: getSuiteAppsList(ctx.getLanguage()),
      showSuiteRecommendations: ctx.getShowSuiteRecommendations(),
    });
  }

  // La selección de ancla y las comparaciones de bounds viven en trayMenuState
  // (puras y testeables); aquí solo se resuelven las consultas a `screen` y a
  // la bandeja.
  function resolveTrayAnchor(eventBounds?: unknown): Rect {
    let cursor: Point | null = null;
    try { cursor = screen.getCursorScreenPoint(); } catch { cursor = null; }
    let trayBounds: Rect | null = null;
    try {
      const tb = ctx.getTray()?.getBounds();
      if (tb && typeof tb.x === 'number' && (tb.width > 0 || tb.height > 0)) {
        trayBounds = { x: tb.x, y: tb.y, width: tb.width, height: tb.height };
      }
    } catch { /* ignore */ }
    return pickTrayAnchor({ eventBounds, trayBounds, cursor });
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

  function showCustomTrayMenu(eventBounds?: unknown) {
    const tray = ctx.getTray();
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


  function updateState(): void {
    if (trayMenuWin && !trayMenuWin.isDestroyed() && !trayMenuWin.webContents.isLoading()) {
      trayMenuWin.webContents.send('tray-menu-state', buildTrayMenuState(false));
    }
  }

  function isMenuVisible(): boolean {
    return Boolean(trayMenuWin && !trayMenuWin.isDestroyed() && trayMenuWin.isVisible());
  }

  function clearPrewarmTimer(): void {
    if (trayMenuPrewarmTimer) { clearTimeout(trayMenuPrewarmTimer); trayMenuPrewarmTimer = null; }
  }

  return {
    showCustomTrayMenu,
    hideCustomTrayMenu,
    schedulePrewarmTrayMenuWin,
    ensureTrayMenuWin,
    revealTrayMenuWin,
    applyTrayBounds,
    trayMenuGeometry,
    updateState,
    isMenuVisible,
    clearPrewarmTimer,
    getWin: () => trayMenuWin,
    getAnchor: () => trayMenuAnchor,
    getShowPending: () => trayMenuShowPending,
    getPendingGeo: () => trayMenuPendingGeo,
    setPendingGeo: (geo: Rectangle | null) => { trayMenuPendingGeo = geo; },
    getMainViewHeight: () => mainViewHeight,
    setMainViewHeight: (height: number) => { mainViewHeight = height; },
    setLastTrayMenuHeight: (height: number) => { lastTrayMenuHeight = height; },
  };
}
