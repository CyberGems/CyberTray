/**
 * The shelf window itself: construction, its event wiring (reveal guard,
 * blur, Alt+F4, renderer recovery, close-to-hide) and the initial content
 * load. What the window does once it exists lives in shelfInteraction; this
 * factory owns the BrowserWindow lifecycle and the quit-gesture edge, with
 * the rest of main.ts's state arriving through ShelfWindowContext.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BrowserWindow } from 'electron';
import type { NativeImage } from 'electron';
import { shelfBounds } from './windowPlacement';
import { lockNavigation } from './windowSecurity';
import type { CyberTrayConfig } from '../src/lib/configDefaults';

// Mismo patrón que main.ts: el bundle es ESM y no trae __dirname global.
const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface ShelfWindowContext {
  setShelfWindow(win: BrowserWindow | null): void;
  getConfig(): CyberTrayConfig;
  getTargetDisplay(cursor?: Electron.Point): Electron.Display;
  applyOverlayBounds(display?: Electron.Display): void;
  getAppIcon(): NativeImage;
  shouldStartHiddenThisSession(): boolean;
  showShelf(cursor?: Electron.Point): void;
  hideShelf(): void;
  getShelfOpen(): boolean;
  onShelfBlur(): void;
  isQuitting(): boolean;
  markQuitting(): void;
  requestQuit(): void;
}

export function createShelfWindow(ctx: ShelfWindowContext) {
  // Alt+Tab (or any other focus loss) swallows the Alt keyup, so a stale flag
  // would turn a later X click into an explicit quit. Per window: a recreated
  // shelf starts with a clean flag.
  let altHeld = false;

  function createWindows(): void {
    const targetDisplay = ctx.getTargetDisplay();
    const shelfRect = shelfBounds(targetDisplay);

    // Ventana Principal: CyberTray Shelf
    const win = new BrowserWindow({
      width: shelfRect.width,
      height: shelfRect.height,
      x: shelfRect.x,
      y: shelfRect.y,
      frame: false,
      transparent: false,
      thickFrame: false,
      hasShadow: false,
      backgroundColor: '#070b13',
      alwaysOnTop: ctx.getConfig().alwaysOnTop,
      resizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: !ctx.getConfig().showTaskbarIcon,
      show: false,
      icon: ctx.getAppIcon(),
      webPreferences: {
        preload: path.join(__dirname, 'preload.mjs'),
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        spellcheck: false,
        backgroundThrottling: true,
      },
      autoHideMenuBar: true,
    });
    ctx.setShelfWindow(win);

    ctx.applyOverlayBounds(targetDisplay);

    win.once('ready-to-show', () => {
      if (!ctx.shouldStartHiddenThisSession()) ctx.showShelf();
    });

    const rejectUnexpectedReveal = () => {
      if (!ctx.getShelfOpen() && !win.isDestroyed()) ctx.hideShelf();
    };
    win.on('show', rejectUnexpectedReveal);
    win.on('restore', rejectUnexpectedReveal);

    win.on('blur', () => {
      if (process.env.CYBERTRAY_USER_DATA_DIR) return;
      if (win.isDestroyed()) return;

      altHeld = false;

      // Si la ventana está anclada (Always on Top), ignorar la pérdida de foco
      if (win.isAlwaysOnTop()) {
        win.webContents.send('always-on-top-blur-attempt');
        return;
      }

      if (!ctx.getConfig().hideOnBlur) return;

      // La guarda de foco y el recheck viven en shelfInteraction.onShelfBlur.
      ctx.onShelfBlur();
    });

    // Alt+F4 is the quit gesture even though the X only hides the shelf.
    win.webContents.on('before-input-event', (event, input) => {
      if (input.key === 'Alt') altHeld = input.type !== 'keyUp';
      if (input.type === 'keyDown' && input.alt && input.key === 'F4') {
        event.preventDefault();
        // The quit is user-requested, so the close handler must not hide instead.
        ctx.requestQuit();
      }
    });

    // La bandeja vive oculta y se muestra a demanda: sin fallback de reveal
    // (rejectUnexpectedReveal manda), pero el renderer que muere se recarga y
    // la navegación queda bloqueada como en el resto de ventanas.
    lockNavigation(win);
    win.webContents.on('render-process-gone', (_event, details) => {
      if (details.reason === 'clean-exit') return;
      console.error('[SHELF] shelf renderer gone:', details.reason);
      win.webContents.reload();
    });

    // Cargar URL de la aplicación React
    const devServerUrl = process.env.VITE_DEV_SERVER_URL;
    const load = devServerUrl
      ? win.loadURL(devServerUrl)
      : win.loadFile(path.join(__dirname, '../dist/index.html'));
    load.catch((error) => {
      console.error('[SHELF] the shelf failed to load:', error);
    });

    win.on('close', (e) => {
      if (altHeld) ctx.markQuitting();
      if (!ctx.isQuitting()) {
        e.preventDefault();
        ctx.hideShelf();
      }
    });
  }

  return { createWindows };
}