/**
 * The desktop-watcher prompt window: its lifecycle (create on demand,
 * auto-hide timer, renderer-gone recovery), the batch bookkeeping (what
 * the tray stored vs what the prompt announces) and the state payload.
 * The geometry lives in the pure watcherPrompt module; the only main.ts
 * surface this needs is the live config, injected through the context.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, screen } from 'electron';
import { UNCATEGORIZED_ID, type CyberFolder } from '../src/lib/appUtils';
import { normalizeAccentTint } from '../src/lib/accentTints';
import { normalizeSurfaceTheme, type CyberTrayConfig } from '../src/lib/configDefaults';
import { limitWatcherItems, readWatcherSettings, watcherSourceFromId, type WatcherPromptState } from '../src/lib/desktopWatcher';
import type { ScannedShortcut } from '../src/lib/shortcutImport';
import type { NotificationItem } from '../src/lib/notificationCenter';
import { htmlLang, resolveLanguage } from '../src/shared/languages';
import { pushNotificationItems } from './notification-store';
import {
  buildWatcherPromptStatePayload,
  computeWatcherPromptBounds,
  hasMoreItems,
  selectAnnouncedItems,
  watcherPromptHeight,
  WATCHER_PROMPT_WIDTH,
} from './watcherPrompt';
import { lockNavigation } from './windowSecurity';

// Mismo patrón que main.ts: el bundle es ESM y no trae __dirname global.
const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface WatcherPromptWindowContext {
  getConfig(): CyberTrayConfig;
}

export function createWatcherPromptWindow(ctx: WatcherPromptWindowContext) {

  let watcherPromptWin: BrowserWindow | null = null;
  let watcherPromptTimer: NodeJS.Timeout | null = null;
  /** Solo lo que cabe en el aviso; la bandeja guarda el lote completo. */
  let watcherPromptItems: ScannedShortcut[] = [];
  /** Lote de la bandeja al que pertenece el aviso visible. */
  let watcherPromptEntryId: string | null = null;
  /** Elementos totales del lote, aunque el aviso solo muestre unos pocos. */
  let watcherPromptTotal = 0;
  let revealScheduled = false;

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

  /** Esquina inferior derecha del monitor donde está el puntero. */
  // La geometría vive en watcherPrompt (pura y testeable); aquí solo se resuelve
  // el área de trabajo del monitor bajo el cursor.
  function watcherPromptBounds(itemCount: number, hasMore = false) {
    const cursor = screen.getCursorScreenPoint();
    const display = screen.getDisplayNearestPoint(cursor);
    return computeWatcherPromptBounds(display.workArea, itemCount, hasMore);
  }

  /** Carpetas reales que se pueden elegir como destino del aviso. */
  function watcherPromptFolders() {
    const config = ctx.getConfig();
    const folders = Array.isArray(config.categoriesList) ? config.categoriesList : [];
    return folders
      .filter((folder: CyberFolder) => folder && folder.id && folder.id !== 'all')
      .map((folder: CyberFolder) => ({
        id: String(folder.id),
        name: String(folder.name || folder.id),
        color: String(folder.color || ''),
      }));
  }

  function buildWatcherPromptState(): WatcherPromptState {
    const config = ctx.getConfig();
    return buildWatcherPromptStatePayload({
      lang: resolveLanguage(config.language),
      htmlLang: htmlLang(config.language),
      seconds: readWatcherSettings(config).promptSeconds,
      total: watcherPromptTotal,
      items: watcherPromptItems,
      folders: watcherPromptFolders(),
      defaultFolderId: UNCATEGORIZED_ID,
      surfaceTheme: normalizeSurfaceTheme(config.surfaceTheme),
      theme: normalizeAccentTint(config.theme),
    });
  }

  /** Re-sends the state of the visible prompt after a language change. */
  function refreshWatcherPrompt(): void {
    if (!watcherPromptWin || watcherPromptWin.isDestroyed() || !watcherPromptWin.isVisible()) return;
    watcherPromptWin.webContents.send('watcher-prompt-state', buildWatcherPromptState());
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
        sandbox: true,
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
      revealScheduled = false;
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
    const config = ctx.getConfig();
    if (items.length === 0) return;

    const stored = pushNotificationItems(items.map(toNotificationItem));
    // Todo el lote ya estaba en la bandeja: no se vuelve a preguntar.
    if (!stored) return;

    const storedKeys = new Set(stored.items.map(item => item.key));
    const announced = selectAnnouncedItems(items, storedKeys);
    watcherPromptEntryId = stored.id;
    watcherPromptItems = limitWatcherItems(announced);
    watcherPromptTotal = announced.length;

    const win = ensureWatcherPromptWindow();
    const hasMore = hasMoreItems(watcherPromptTotal, watcherPromptItems.length);
    win.setBounds(watcherPromptBounds(watcherPromptItems.length, hasMore));

    const reveal = () => {
      revealScheduled = false;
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
      if (!revealScheduled) {
        revealScheduled = true;
        win.webContents.once('did-finish-load', reveal);
      }
    } else {
      reveal();
    }
  }

  return {
    show: showWatcherPrompt,
    hide: hideWatcherPrompt,
    refresh: refreshWatcherPrompt,
    getWin: () => watcherPromptWin,
    getItems: () => watcherPromptItems,
    getEntryId: () => watcherPromptEntryId,
    getTimer: () => watcherPromptTimer,
    setTimer: (timer: NodeJS.Timeout | null) => { watcherPromptTimer = timer; },
  };
}
