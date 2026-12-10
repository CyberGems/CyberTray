/**
 * The slice of main.ts the extracted IPC domains may touch: shared mutable
 * state behind accessors (the single source of truth stays in main.ts) and
 * the main-process functions and services the handlers call. Types only; the
 * object is built in main.ts and passed to each register*Ipc function.
 */
import type { BrowserWindow } from 'electron';
import type { CyberTrayConfig } from '../../src/lib/configDefaults';
import type { ScannedShortcut } from '../../src/lib/shortcutImport';
import type { BackupService } from '../backups';
import type { createImportPipeline } from '../importPipeline';

export type ImportPipeline = ReturnType<typeof createImportPipeline>;

/** A library entry candidate coming from a watcher prompt or notifications. */
export interface LibraryCandidate {
  key: string;
  name: string;
  path: string;
  iconPath?: string;
  args?: string;
  cwd?: string;
}

/** What resolveFullFileInfo returns for a resolved drop or import target. */
export interface ResolvedFileInfo {
  name: string;
  path: string;
  ext: string;
  exists: boolean;
  iconPath: string;
  arguments: string;
  cwd: string;
}

export interface IpcContext {
  // Services owned by main.ts.
  backupService: BackupService;
  importPipeline: ImportPipeline;
  /** __dirname of main.ts, handed to code that resolves main-relative paths. */
  mainDirectory: string;

  // Shared mutable state (accessors keep main.ts the single source of truth).
  getShelfWindow(): BrowserWindow | null;
  getConfig(): CyberTrayConfig;
  getIsDialogOpen(): boolean;
  setIsDialogOpen(open: boolean): void;
  getWatcherPromptWin(): BrowserWindow | null;
  getWatcherPromptItems(): ScannedShortcut[];
  getWatcherPromptEntryId(): string | null;
  getWatcherPromptTimer(): NodeJS.Timeout | null;
  setWatcherPromptTimer(timer: NodeJS.Timeout | null): void;
  getTrayPinTipWin(): BrowserWindow | null;
  isTrayPinTipAutomatic(): boolean;

  // Main-process functions the domains call.
  showShelf(cursor?: Electron.Point): void;
  saveConfig(newConfig: Partial<CyberTrayConfig>, options?: { broadcastReload?: boolean }): boolean;
  hideWatcherPrompt(): void;
  hideTrayPinTip(): void;
  trayPinTipBounds(height?: number): Electron.Rectangle;
  addShortcutsToLibrary(items: LibraryCandidate[], requestedFolderId: string): { added: number; folderId: string; keys: string[] };
  resolveFullFileInfo(filePath: string): Promise<ResolvedFileInfo | null>;
  refreshShortcutIcon(targetPath: string, shortcutName: string): Promise<{ success: boolean; iconPath?: string; error?: string }>;
}