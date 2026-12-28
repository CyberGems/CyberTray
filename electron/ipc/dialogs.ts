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
import { withDialogOpen } from './dialogFlag';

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

const MAX_IMAGE_DATA_BYTES = 20 * 1024 * 1024;
const approvedImagePaths = new Set<string>();

function approvalKey(filePath: string): string {
  const resolved = path.resolve(filePath);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function isPathWithin(root: string, candidate: string): boolean {
  const normalizedRoot = path.resolve(root);
  const normalizedCandidate = path.resolve(candidate);
  const isWin = process.platform === 'win32';
  const rootCmp = isWin ? normalizedRoot.toLowerCase() : normalizedRoot;
  const candCmp = isWin ? normalizedCandidate.toLowerCase() : normalizedCandidate;
  return candCmp === rootCmp || candCmp.startsWith(rootCmp + path.sep);
}

function isApprovedImagePath(ctx: IpcContext, candidate: string): boolean {
  if (approvedImagePaths.has(approvalKey(candidate))) return true;
  const userDataDir = path.dirname(ctx.getConfigFilePath());
  const appRoot = path.resolve(ctx.mainDirectory, '..');
  return [userDataDir, path.resolve(ctx.mainDirectory), path.join(appRoot, 'dist'), path.join(appRoot, 'public')]
    .some((root) => isPathWithin(root, candidate));
}

export function registerDialogsIpc(ctx: IpcContext) {
  const { handleIpc } = createIpcRegistrar(ctx);
  handleIpc('select-file', async (_, options) => {
    const res = await withDialogOpen(ctx, () => dialog.showOpenDialog(ctx.getShelfWindow()!, {
      properties: ['openFile'],
      filters: options?.filters ?? [
        { name: translateIn(ctx.getConfig().language, 'dialog_filter_executables'), extensions: ['exe', 'lnk', 'url', 'bat', 'cmd', 'appx', 'msc', 'appref-ms'] },
        { name: translateIn(ctx.getConfig().language, 'dialog_filter_all_files'), extensions: ['*'] },
      ],
    }));
    if (!res.canceled && res.filePaths.length > 0) {
      const info = await ctx.resolveFullFileInfo(res.filePaths[0]);
      return info;
    }
    return null;
  });

  handleIpc('select-image', async () => {
    const res = await withDialogOpen(ctx, () => dialog.showOpenDialog(ctx.getShelfWindow()!, {
      title: translateIn(ctx.getConfig().language, 'dialog_select_background'),
      properties: ['openFile'],
      filters: [{ name: translateIn(ctx.getConfig().language, 'dialog_filter_images'), extensions: ['jpg', 'png', 'jpeg', 'gif', 'webp'] }],
    }));
    if (!res.canceled && res.filePaths.length > 0) {
      const chosen = res.filePaths[0];
      const key = approvalKey(chosen);
      approvedImagePaths.delete(key);
      approvedImagePaths.add(key);
      if (approvedImagePaths.size > 64) {
        const oldest = approvedImagePaths.values().next().value;
        if (oldest) approvedImagePaths.delete(oldest);
      }
      return chosen;
    }
    return null;
  });

  handleIpc('select-audio', async () => {
    const res = await withDialogOpen(ctx, () => dialog.showOpenDialog(ctx.getShelfWindow()!, {
      title: translateIn(ctx.getConfig().language, 'dialog_select_sound'),
      properties: ['openFile'],
      filters: [{ name: translateIn(ctx.getConfig().language, 'dialog_filter_audio'), extensions: ['mp3', 'wav', 'ogg', 'aac', 'm4a'] }],
    }));
    if (!res.canceled && res.filePaths.length > 0) {
      return res.filePaths[0];
    }
    return null;
  });

  handleIpc('select-folder', async () => {
    const res = await withDialogOpen(ctx, () => dialog.showOpenDialog(ctx.getShelfWindow()!, {
      title: translateIn(ctx.getConfig().language, 'dialog_select_folder'),
      properties: ['openDirectory', 'createDirectory'],
    }));
    if (!res.canceled && res.filePaths.length > 0) {
      return res.filePaths[0];
    }
    return null;
  });

  handleIpc('get-image-data', async (_, filePath) => {
    try {
      const raw = typeof filePath === 'string' ? filePath.trim() : '';
      if (!raw) return null;
      const ext = path.extname(raw).toLowerCase();
      const mime = IMAGE_MIME_BY_EXT[ext];
      if (!mime) return null;
      const resolved = path.resolve(raw);
      if (!isApprovedImagePath(ctx, resolved)) return null;
      const stat = await fs.promises.stat(resolved).catch(() => null);
      if (!stat || !stat.isFile() || stat.size > MAX_IMAGE_DATA_BYTES) return null;
      const buf = await fs.promises.readFile(resolved);
      // El MIME debe corresponder al archivo: declararlo siempre como PNG
      // rompe la previsualización de los JPG que elige el usuario.
      return `data:${mime};base64,${buf.toString('base64')}`;
    } catch {}
    return null;
  });
}
