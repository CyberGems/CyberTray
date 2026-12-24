/**
 * Tray and launch channels: the guarded launch-app entry point, the recents
 * list and the custom tray menu window messages. The mutable tray-menu
 * geometry state lives in main.ts behind the context accessors.
 */
import { ipcMain, app, shell } from 'electron';
import { TRAY_MENU_EST_HEIGHT, TRAY_MENU_WINDOW_WIDTH } from '../trayMenuGeometry';
import type { IpcContext } from './context';

export function registerTrayIpc(ctx: IpcContext) {
  ipcMain.handle('launch-app', async (event, appPath, isAdmin, args, cwd) => {
    // Solo la ventana del estante puede pedir lanzamientos. Cualquier otro
    // webview (menú de bandeja, pin tip, aviso del vigilante) no tiene por
    // qué disparar un proceso, así que se rechaza antes de mirar el destino.
    const shelf = ctx.getShelfWindow();
    if (!shelf || shelf.isDestroyed() || event.sender !== shelf.webContents) {
      return { success: false, error: 'Launch requests only come from the shelf window.' };
    }
    // El renderer manda el destino crudo, así que solo se lanza lo que está
    // en la librería o en los recientes: un renderer comprometido no puede
    // pedir un ejecutable o un esquema que no esté ya en la configuración.
    const target = typeof appPath === 'string' ? appPath.trim() : '';
    if (!target) {
      return { success: false, error: 'Empty target' };
    }
    if (!ctx.allowedLaunchTargets().has(ctx.normalizedLaunchTarget(target))) {
      return { success: false, error: 'Target is not in the launcher library' };
    }
    return ctx.launchAppInternal(target, isAdmin, args, cwd);
  });

  ipcMain.handle('tray:set-recents', (_event, items: unknown) => {
    ctx.setTrayRecents(Array.isArray(items) ? items : []);
    return { success: true };
  });

  ipcMain.on('tray-menu-action', (_event, action: string, payload?: unknown) => {
    ctx.hideCustomTrayMenu();

    switch (action) {
      case 'toggle':
        ctx.toggleShelf();
        break;
      case 'new-shortcut':
        ctx.showShelf();
        setTimeout(() => {
          const win = ctx.getShelfWindow();
          if (win && !win.isDestroyed()) {
            win.webContents.send('open-add-shortcut');
          }
        }, 300);
        break;
      case 'settings':
        ctx.showShelf();
        setTimeout(() => {
          const win = ctx.getShelfWindow();
          if (win && !win.isDestroyed()) {
            win.webContents.send('open-settings');
          }
        }, 300);
        break;
      case 'help-keyboard-shortcuts':
        // Restore and focus the shelf before asking the renderer to open the sheet.
        ctx.showShelf();
        setTimeout(() => {
          const win = ctx.getShelfWindow();
          if (win && !win.isDestroyed()) {
            win.webContents.send('open-keyboard-shortcuts');
          }
        }, 300);
        break;
      case 'recent': {
        const index = Number(payload);
        const item = Number.isInteger(index) ? ctx.getTrayRecents()[index] : undefined;
        if (item) ctx.launchShortcutFromTray(item);
        break;
      }
      case 'help-star':
        void ctx.starRepository().catch(console.error);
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
      case 'suite-app': {
        const site = (payload as { site?: unknown } | undefined)?.site;
        if (typeof site === 'string') {
          try {
            const url = new URL(site);
            if (url.protocol === 'http:' || url.protocol === 'https:') {
              void shell.openExternal(url.toString());
            }
          } catch { /* non-URL payloads are discarded */ }
        }
        break;
      }
      case 'suite-home':
        void shell.openExternal('https://cybergems.org');
        break;
      case 'suite-view-all':
        void shell.openExternal('https://cybergems.org/#apps');
        break;
      case 'about':
        ctx.triggerOpenAbout(false);
        break;
      case 'check-updates':
        ctx.triggerOpenAbout(true);
        break;
      case 'show-tray-pin-tip':
        ctx.showTrayPinTip({ automatic: false });
        break;
      case 'quit':
        ctx.setIsQuitting(true);
        app.quit();
        break;
    }
  });

  ipcMain.on('tray-menu-hide', () => {
    ctx.hideCustomTrayMenu();
  });

  ipcMain.on('tray-menu-ready', (event, rect) => {
    const trayMenuWin = ctx.getTrayMenuWin();
    if (!trayMenuWin || trayMenuWin.isDestroyed() || event.sender !== trayMenuWin.webContents || !rect) return;
    const targetW = TRAY_MENU_WINDOW_WIDTH;
    const rawH = Math.round(rect.height || TRAY_MENU_EST_HEIGHT);
    const isMain = rect.view === 'main' || !rect.view;
    const desiredH = isMain ? rawH : Math.max(rawH, ctx.getMainViewHeight());
    const clampedH = Math.min(Math.max(desiredH, 350), 750);

    if (isMain) {
      ctx.setMainViewHeight(clampedH);
      ctx.setLastTrayMenuHeight(clampedH);
    }

    const trayMenuAnchor = ctx.getTrayMenuAnchor();
    if (trayMenuAnchor) {
      const geo = ctx.trayMenuGeometry(trayMenuAnchor, targetW, clampedH);
      ctx.setTrayMenuPendingGeo(geo);
      if (ctx.getTrayMenuShowPending() && rect.prepared) {
        ctx.revealTrayMenuWin();
        return;
      }
      if (trayMenuWin.isVisible()) {
        ctx.applyTrayBounds(trayMenuWin, geo);
      }
    } else if (ctx.getTrayMenuShowPending() && rect.prepared) {
      ctx.revealTrayMenuWin();
    }
  });
}