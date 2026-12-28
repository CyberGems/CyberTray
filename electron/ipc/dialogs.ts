/**
 * File, image, audio and folder pickers plus the image-data reader. The
 * dialog-open flag bypasses the shelf auto-hide while a native dialog has
 * the focus; that state lives in main.ts behind the context accessors.
 */
import { dialog } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { translateIn } from '../../src/locales';
import type { IpcContext } from './context';
import { createIpcRegistrar } from './senderGuard';

// Allowlist for get-image-data: this channel turns a renderer-supplied path
// into file contents, so it only serves real image formats. Paths with any
// other extension (or none) return null instead of acting as an arbitrary
// file-read primitive for a compromised renderer or a crafted config.
const IMAGE_MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.avif': 'image/avif',
};

export function registerDialogsIpc(ctx: IpcContext) {
  const { handleIpc } = createIpcRegistrar(ctx);
  handleIpc('select-file', async (_, options) => {
    ctx.setIsDialogOpen(true);
    const res = await dialog.showOpenDialog(ctx.getShelfWindow()!, {
      properties: ['openFile'],
      filters: options?.filters ?? [
        { name: translateIn(ctx.getConfig().language, 'dialog_filter_executables'), extensions: ['exe', 'lnk', 'url', 'bat', 'cmd', 'appx', 'msc', 'appref-ms'] },
        { name: translateIn(ctx.getConfig().language, 'dialog_filter_all_files'), extensions: ['*'] },
      ],
    });
    ctx.setIsDialogOpen(false);
    ctx.showShelf();
    if (!res.canceled && res.filePaths.length > 0) {
      const info = await ctx.resolveFullFileInfo(res.filePaths[0]);
      return info;
    }
    return null;
  });

  handleIpc('select-image', async () => {
    ctx.setIsDialogOpen(true);
    const res = await dialog.showOpenDialog(ctx.getShelfWindow()!, {
      title: translateIn(ctx.getConfig().language, 'dialog_select_background'),
      properties: ['openFile'],
      filters: [{ name: translateIn(ctx.getConfig().language, 'dialog_filter_images'), extensions: ['jpg', 'png', 'jpeg', 'gif', 'webp'] }],
    });
    ctx.setIsDialogOpen(false);
    ctx.showShelf();
    if (!res.canceled && res.filePaths.length > 0) {
      return res.filePaths[0];
    }
    return null;
  });

  handleIpc('select-audio', async () => {
    ctx.setIsDialogOpen(true);
    const res = await dialog.showOpenDialog(ctx.getShelfWindow()!, {
      title: translateIn(ctx.getConfig().language, 'dialog_select_sound'),
      properties: ['openFile'],
      filters: [{ name: translateIn(ctx.getConfig().language, 'dialog_filter_audio'), extensions: ['mp3', 'wav', 'ogg', 'aac', 'm4a'] }],
    });
    ctx.setIsDialogOpen(false);
    ctx.showShelf();
    if (!res.canceled && res.filePaths.length > 0) {
      return res.filePaths[0];
    }
    return null;
  });

  handleIpc('select-folder', async () => {
    ctx.setIsDialogOpen(true);
    const res = await dialog.showOpenDialog(ctx.getShelfWindow()!, {
      title: translateIn(ctx.getConfig().language, 'dialog_select_folder'),
      properties: ['openDirectory', 'createDirectory'],
    });
    ctx.setIsDialogOpen(false);
    ctx.showShelf();
    if (!res.canceled && res.filePaths.length > 0) {
      return res.filePaths[0];
    }
    return null;
  });

  handleIpc('get-image-data', async (_, filePath) => {
    try {
      const ext = path.extname(String(filePath)).toLowerCase();
      const mime = IMAGE_MIME_BY_EXT[ext];
      if (!mime) return null;
      if (!fs.existsSync(filePath)) return null;
      const buf = fs.readFileSync(filePath);
      // El MIME debe corresponder al archivo: declararlo siempre como PNG
      // rompe la previsualización de los JPG que elige el usuario.
      return `data:${mime};base64,${buf.toString('base64')}`;
    } catch {}
    return null;
  });
}