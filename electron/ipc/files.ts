/**
 * File-system and clipboard channels used by the shortcut context menu and
 * the text-field menu, plus the hotspots config write. Paths travel as
 * discrete argv (execFile) or EncodedCommand: nothing is interpolated into a
 * shell command, because they can come from an imported config.
 */
import { clipboard, shell } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { cmdFallbackArgs, windowsTerminalArgs } from '../launchGuards';
import type { IpcContext } from './context';
import { createIpcRegistrar } from './senderGuard';

const execFileAsync = promisify(execFile);

export function registerFilesIpc(ctx: IpcContext) {
  const { handleIpc } = createIpcRegistrar(ctx);
  handleIpc('open-file-location', async (_, filePath) => {
    try {
      if (fs.existsSync(filePath)) {
        shell.showItemInFolder(filePath);
        return { success: true };
      }
      return { success: false, error: 'File does not exist' };
    } catch (e) {
      return { success: false, error: e instanceof Error ? e.message : String(e) };
    }
  });

  handleIpc('copy-to-clipboard', async (_, text) => {
    try {
      clipboard.writeText(String(text ?? ''));
      return { success: true };
    } catch (e) {
      return { success: false, error: e instanceof Error ? e.message : String(e) };
    }
  });

  // El menú contextual de campos de texto del renderer lee el portapapeles
  // para saber si Pegar aplica y para insertar su contenido.
  handleIpc('clipboard:read-text', () => {
    try {
      return { success: true, text: clipboard.readText() };
    } catch (e) {
      return { success: false, text: '', error: e instanceof Error ? e.message : String(e) };
    }
  });

  handleIpc('open-folder', async (_, targetPath) => {
    try {
      const dir = path.dirname(String(targetPath || ''));
      if (!fs.existsSync(dir)) {
        return { success: false, error: 'Folder does not exist' };
      }
      const failure = await shell.openPath(dir);
      return failure ? { success: false, error: failure } : { success: true };
    } catch (e) {
      return { success: false, error: e instanceof Error ? e.message : String(e) };
    }
  });

  handleIpc('open-in-terminal', async (_, targetPath) => {
    try {
      const dir = path.dirname(String(targetPath || ''));
      if (!fs.existsSync(dir)) {
        return { success: false, error: 'Folder does not exist' };
      }
      // Windows Terminal if installed; otherwise fall back to the classic
      // console. Paths can come from an imported config, so they travel as
      // discrete argv (execFile) or EncodedCommand, never interpolated.
      let hasWindowsTerminal = false;
      try {
        await execFileAsync('where.exe', ['wt.exe'], { windowsHide: true });
        hasWindowsTerminal = true;
      } catch {
        hasWindowsTerminal = false;
      }
      try {
        if (hasWindowsTerminal) {
          await execFileAsync('wt.exe', windowsTerminalArgs(dir), { windowsHide: true });
        } else {
          await execFileAsync('powershell.exe', cmdFallbackArgs(dir), { windowsHide: true });
        }
        return { success: true };
      } catch (spawnErr) {
        const message = spawnErr instanceof Error ? spawnErr.message : String(spawnErr);
        console.warn('[TERMINAL] Launch failed:', message);
        return { success: false, error: message };
      }
    } catch (e) {
      return { success: false, error: e instanceof Error ? e.message : String(e) };
    }
  });

  handleIpc('set-hotspots', async (_, corners, delay) => {
    if (!ctx.saveConfig({ hotspotCorners: corners, hotspotDelay: delay })) {
      return { success: false, error: 'Could not save the configuration.' };
    }
    return { success: true };
  });
}