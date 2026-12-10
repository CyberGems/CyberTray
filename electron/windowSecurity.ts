/**
 * Navigation lock shared by every app-owned BrowserWindow (shelf, tray menu,
 * watcher prompt, pin tip). App windows never navigate and never open
 * windows: a web link leaves through the user's browser and anything else is
 * discarded, so a compromised renderer cannot mount a remote page with the
 * preload attached.
 */
import { shell } from 'electron';
import type { BrowserWindow } from 'electron';

export function lockNavigation(win: BrowserWindow): void {
  const openWebLink = (url: string): void => {
    try {
      const target = new URL(url);
      if (target.protocol === 'https:' || target.protocol === 'http:') {
        void shell.openExternal(target.toString());
      }
    } catch {
      /* ignora lo que no sea una URL entregable al navegador */
    }
  };
  win.webContents.setWindowOpenHandler(({ url }) => {
    openWebLink(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    event.preventDefault();
    openWebLink(url);
  });
}