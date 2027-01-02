import { githubStarLabel } from './useGitHubStar';
import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { translate, translatePlural, setLocale, getLocale } from './locales';
import { resolveLanguage } from './shared/languages';
import { motion, AnimatePresence } from 'motion/react';
import ProcessMatrixModal from './components/ProcessMatrixModal';
import ShortcutFormModal, { ShortcutDraft } from './components/ShortcutFormModal';
import CyberTrayLogo, { CyberTrayWordmark } from './components/CyberTrayLogo';
import ShortcutGrid from './components/ShortcutGrid';
import TelemetryBar from './components/TelemetryBar';
import ToastStack from './components/ToastStack';
import SettingsPanel, { type SettingsTab } from './components/SettingsPanel';
import AboutModal from './components/AboutModal';
import UpdateNotice from './components/UpdateNotice';
import ShelfOverlays from './components/ShelfOverlays';
import TextFieldContextMenu from './components/TextFieldContextMenu';
import KeyboardShortcutsModal from './components/KeyboardShortcutsModal';

import ImportSyncModal from './components/ImportSyncModal';
import OnboardingModal from './components/OnboardingModal';
import BootLoader from './components/BootLoader';
import FolderTree from './components/FolderTree';
import NotificationCenter from './components/NotificationCenter';
import TypeFilterMenu from './components/TypeFilterMenu';
import { classifyShortcut, countShortcutKinds, isStoreAppId, type ShortcutKindFilter } from './lib/shortcutKind';
import { isDeadZoneClick } from './lib/deadZoneClick';
import { resolveHelpFlyoutKey } from './lib/helpFlyoutKeyboard';
import { formatDiagnosticInfo } from './lib/diagnostics';
import { WIKI_URL, FAQ_URL, CHANGELOG_URL, ISSUES_URL, WEBSITE_URL, DONATE_URL } from './lib/helpLinks';
import { emptyNotificationState, type NotificationState } from './lib/notificationCenter';
import type { PendingUpdate } from './lib/update';
import {
  isElectron,
  getDefaultCategories,
  FOLDER_SCHEMA_VERSION,
  normalizeCategoriesList,
  normalizeShortcutsList,
  createFolderId,
  getDescendantFolderIds,
  getFolderPath,
  densityFromIconSize,
  FOLDER_COLOR_PRESETS,
  UNCATEGORIZED_ID,
  ICON_SIZE_MIN,
  ICON_SIZE_MAX,
  type CyberFolder,
  type LibraryShortcut,
} from './lib/appUtils';
import { useTelemetryPolling, type TelemetryFetchers } from './lib/useTelemetryPolling';
import { useTooltipManager } from './lib/useTooltipManager';
import { useStableCallback } from './lib/useStableCallback';
import { buildBackupPayload, parseBackupImport } from './lib/backupTransfer';
import { dropTargetCategory, ingestDroppedFiles, resolveDropOutcome, type ResolvedDrop } from './lib/dropIngest';
import { canSaveShortcut, computeSaveMode, saveShortcut } from './lib/shortcutSave';
import { useAppSounds } from './lib/useAppSounds';
import { lassoIntersects } from './lib/gridSelection';
import type { DiskInfo, MonitorInfo, SystemInfo } from './lib/systemInfo';
import { createDefaultConfig, normalizeSurfaceTheme, resolveIconOnly, type CyberTrayConfig } from './lib/configDefaults';
import { brandCssVars, normalizeAccentTint } from './lib/accentTints';
import { normalizeLoadedConfig } from './lib/loadedConfig';
import { localResourceUrl, shortcutIconSrc } from './lib/iconSrc';
import ShortcutGlyph from './components/ShortcutGlyph';
import { useBundledAssetUrl } from './lib/useBundledAsset';
import {
  Search, Plus, Settings, X, Trash2, Info,
  Pin, Play, ArrowDown, Shrink, MoreHorizontal, Power,
  Check, Activity,
  CheckSquare, Star, ChevronRight, Heart, BookOpen, HelpCircle, Tag, Gem, Sliders, History,
  LayoutGrid, List, Grid2X2, Download, Eye, EyeOff, Keyboard, Bug, ClipboardCopy, RefreshCw
} from 'lucide-react';

const SKIPPED_UPDATE_KEY = 'cybertray_skipped_update_version';
const HELP_ITEM_CLASS = 'group flex items-center gap-2.5 w-full px-2.5 py-1.5 rounded-lg text-xs font-medium text-[var(--ct-text-2)] hover:text-[var(--ct-text)] hover:bg-[var(--ct-fill-2)] transition-colors text-left cursor-pointer whitespace-nowrap';
const HELP_ICON_CLASS = 'w-3.5 h-3.5 text-[var(--ct-text-3)] group-hover:text-[var(--ct-info-400)] transition-colors shrink-0';

async function copyDiagnosticInfoToClipboard(): Promise<void> {
  try {
    const api = window.electronAPI;
    const versions = await api?.getAppVersions?.();
    if (!api || !versions) return;
    let configPath: string | undefined;
    try {
      configPath = await api.getConfigPath?.();
    } catch { /* ignore */ }
    const text = formatDiagnosticInfo(versions, { locale: getLocale(), configPath });
    await api.copyToClipboard?.(text);
  } catch (error) {
    console.error('[Help] Could not copy diagnostic info:', error);
  }
}

/**
 * Punto de corte después de cada separador de ruta o URL.
 *
 * Una ruta como `C:\Users\...\Antigravity IDE\Antigravity IDE.exe` no tiene
 * espacios suficientes: el navegador solo puede partirla por cualquier letra y
 * el resultado parece un error. Con un `<wbr>` detrás de cada `\` o `/` la
 * línea se corta donde se espera, y `overflow-wrap: anywhere` queda solo como
 * último recurso.
 */
const withPathBreaks = (text: string) =>
  text.split(/(?<=[\\/])/).map((chunk, index) => (
    <React.Fragment key={index}>{chunk}<wbr /></React.Fragment>
  ));

// PIN que usaba CyberTray antes de hashearlo. Solo se usa para derivar el
// hash de instalaciones antiguas que nunca tocaron el PIN.
// Tiempo mínimo que se muestra la pantalla de arranque. La carga de config es
// instantánea y sin este margen el loader se va antes de que se vea. La
// secuencia espera 180 ms a que el icono termine de aparecer y el último pulso
// (el "+") acaba a los ~2.48 s, así que 2.6 s lo deja terminar justo antes del
// fundido y evita que el ciclo reinicie a media transición.
const BOOT_MIN_DURATION_MS = 2600;
// Con movimiento reducido no hay animación que mirar: esperar lo mismo solo
// estorba.
const BOOT_MIN_DURATION_REDUCED_MS = 900;
// Ajustes que se guardan con retardo (controles deslizantes).
const DEBOUNCED_CONFIG_KEYS = new Set(['iconSize', 'opacity', 'blurLevel', 'hotspotDelay']);

export default function App() {
  // Configuración de la App (defaults compartidos con el proceso main)
  const [config, setConfig] = useState<CyberTrayConfig>(createDefaultConfig());


  // Base de datos de Accesos Directos y Categorías
  const [categories, setCategories] = useState<any[]>(getDefaultCategories());
  const [shortcuts, setShortcuts] = useState<any[]>([]);
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [kindFilter, setKindFilter] = useState<ShortcutKindFilter>('all');
  
  // UI States
  const [isPinned, setIsPinned] = useState<boolean>(true);
  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [showImportSync, setShowImportSync] = useState<boolean>(false);
  const [showOnboarding, setShowOnboarding] = useState<boolean>(false);
  const [configLoaded, setConfigLoaded] = useState<boolean>(false);
  const [booting, setBooting] = useState<boolean>(true);
  const bootStartedAtRef = useRef<number>(0);
  const onboardingCheckedRef = useRef<boolean>(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general');
  const [iconSortOrder, setIconSortOrder] = useState<'alpha' | 'recent' | 'added'>(
    () => (localStorage.getItem('cybertray_icon_sort') as 'alpha' | 'recent' | 'added') || 'alpha'
  );
  const [settingsSaved, setSettingsSaved] = useState<boolean>(false);
  const settingsSavedTimerRef = useRef<NodeJS.Timeout | null>(null);
  const [showProcessMatrixModal, setShowProcessMatrixModal] = useState<boolean>(false);
  const [processSortOrder, setProcessSortOrder] = useState<'memory-desc' | 'memory-asc' | 'name-asc' | 'name-desc' | 'pid-asc' | 'pid-desc'>('memory-desc');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>(() => (localStorage.getItem('cybertray_view_mode') as 'grid' | 'list') || 'grid');

  // About & Updates States
  const [showAboutModal, setShowAboutModal] = useState<boolean>(false);
  const [showKeyboardShortcuts, setShowKeyboardShortcuts] = useState<boolean>(false);
  const [aboutAutoCheckSeq, setAboutAutoCheckSeq] = useState(0);
  const [updateStatus, setUpdateStatus] = useState<PendingUpdate | null>(null);
  // Installed version for the notice header (installed → available).
  const [installedVersion, setInstalledVersion] = useState('');
  useEffect(() => {
    if (!isElectron) return;
    let active = true;
    void window.electronAPI?.getAppVersions?.().then(versions => {
      if (active && versions?.app) setInstalledVersion(versions.app);
    }).catch(() => {});
    return () => { active = false; };
  }, []);
  const [manualUpdateVersion, setManualUpdateVersion] = useState<string | null>(null);
  const [hiddenUpdateStage, setHiddenUpdateStage] = useState<string | null>(null);
  const [skippedUpdateVersion, setSkippedUpdateVersion] = useState(() => {
    try { return localStorage.getItem(SKIPPED_UPDATE_KEY); }
    catch { return null; }
  });
  const updateNoticeRef = useRef<HTMLDivElement | null>(null);
  const focusNextUpdateNotice = useRef(false);
  const updateNoticeTrigger = useRef<HTMLElement | null>(null);
  const updateVersion = updateStatus?.release.version;
  const updateNoticeStatus = updateVersion && (
    manualUpdateVersion === updateVersion ||
    (configLoaded && config.autoUpdate !== false && skippedUpdateVersion !== updateVersion)
  ) ? updateStatus : null;
  const updateStage = updateNoticeStatus
    ? `${updateVersion}:${updateNoticeStatus.state === 'installing' ? 'downloaded' : updateNoticeStatus.state}`
    : null;
  const attachUpdateNotice = useCallback((element: HTMLDivElement | null) => {
    updateNoticeRef.current = element;
    if (element && focusNextUpdateNotice.current) {
      focusNextUpdateNotice.current = false;
      element.focus();
    }
  }, []);
  const openUpdateNotice = useCallback((version?: string) => {
    if (version) setManualUpdateVersion(version);
    setHiddenUpdateStage(null);
    const active = document.activeElement;
    if (active instanceof HTMLElement && !updateNoticeRef.current?.contains(active)) {
      updateNoticeTrigger.current = active;
    }
    if (updateNoticeRef.current) updateNoticeRef.current.focus();
    else focusNextUpdateNotice.current = true;
  }, []);
  const dismissUpdateNotice = () => {
    setHiddenUpdateStage(updateStage);
    updateNoticeTrigger.current?.focus();
    updateNoticeTrigger.current = null;
  };
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [helpMenuOpen, setHelpMenuOpen] = useState(false);
  // The help submenu only exists inside the More menu; deriving it hides it
  // in the same render instead of one effect later.
  const helpMenuVisible = isMoreMenuOpen && helpMenuOpen;
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const moreMenuPanelRef = useRef<HTMLDivElement>(null);
  const moreMenuButtonRef = useRef<HTMLButtonElement>(null);
  const helpTriggerRef = useRef<HTMLButtonElement>(null);
  const helpFlyoutRef = useRef<HTMLDivElement>(null);
  const helpFlyoutTimersRef = useRef<{ open: number | null; close: number | null }>({ open: null, close: null });
  const focusHelpItemOnOpenRef = useRef(false);
  const [notifications, setNotifications] = useState<NotificationState>(emptyNotificationState);
  const [isNotificationCenterOpen, setIsNotificationCenterOpen] = useState(false);

  useEffect(() => {
    localStorage.setItem('cybertray_view_mode', viewMode);
  }, [viewMode]);

  const applyLoadedConfig = useCallback(async (loadedConfig: CyberTrayConfig | null) => {
    const applied = normalizeLoadedConfig(loadedConfig, appliedConfigRevRef.current);
    if (!applied || !loadedConfig) return;
    if (applied.revision) appliedConfigRevRef.current = applied.revision;

    setConfig(applied.effectiveConfig);
    if (loadedConfig.alwaysOnTop !== undefined) {
      setIsPinned(loadedConfig.alwaysOnTop);
    }
    if (loadedConfig.language) {
      // Store the resolved bare code, not the raw setting: the UI compares
      // against registry codes, so a legacy value such as "pt-BR" or "es-ES"
      // would otherwise render translated but highlight nothing.
      setLocale(resolveLanguage(loadedConfig.language));
    }
    setCategories(applied.sanitizedCategories);
    setShortcuts(applied.sanitizedShortcuts);
    // shortcutsRef se sincroniza con el estado en su efecto espejo: mutarlo
    // aquí, dentro de un callback pasado a un hook, lo congela para el
    // compilador de React y marca toda mutación posterior.

    // La config migrada se devuelve al disco, sin rebotar la recarga al
    // resto de ventanas.
    if (applied.needsSchemaUpgrade || applied.needsLegacyDefaults) {
      await window.electronAPI!.saveConfig({
        ...applied.effectiveConfig,
        folderSchemaVersion: FOLDER_SCHEMA_VERSION,
        categoriesList: applied.sanitizedCategories,
        shortcutsList: applied.sanitizedShortcuts,
      }, { broadcastReload: false });
    }
  }, []);
  useEffect(() => {
    localStorage.setItem('cybertray_icon_sort', iconSortOrder);
  }, [iconSortOrder]);
  
  // El estado y las decisiones del tooltip viven en useTooltipManager.
  const { tooltip: globalTooltip, tooltipNodeRef, showTooltip, hideTooltip } = useTooltipManager();

  // The Help menu item unmounts with the More menu, so focus moves to the
  // persistent More button before the sheet opens; the shared modal hook then
  // captures that button as the restore target. The same fallback applies when
  // the sheet is opened from the tray or the local shortcut while the menu is
  // focused.
  const openKeyboardShortcuts = useCallback((opener?: HTMLElement | null) => {
    hideTooltip();
    const active = document.activeElement;
    const menuHasFocus = moreMenuRef.current !== null
      && active instanceof Node
      && moreMenuRef.current.contains(active);
    const target = opener ?? (menuHasFocus ? moreMenuButtonRef.current : null);
    if (target && target.isConnected) target.focus();
    setIsMoreMenuOpen(false);
    setHelpMenuOpen(false);
    setIsNotificationCenterOpen(false);
    setShowKeyboardShortcuts(true);
  }, [hideTooltip]);
  const closeKeyboardShortcuts = useCallback(() => setShowKeyboardShortcuts(false), []);

  const [confirmModal, setConfirmModal] = useState<{
    open: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
    danger?: boolean;
    isAlert?: boolean;
  }>({
    open: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  const showConfirm = (title: string, message: string, onConfirm: () => void, danger = false) => {
    setConfirmModal({
      open: true,
      title,
      message,
      onConfirm,
      danger,
      isAlert: false,
    });
  };

  const handleTabClick = (tabId: string) => {
    setActiveCategory(tabId);
    playFolderSound();
  };


  const showAlert = (title: string, message: string, onConfirm?: () => void) => {
    setConfirmModal({
      open: true,
      title,
      message,
      onConfirm: onConfirm || (() => {}),
      danger: false,
      isAlert: true,
    });
  };
  
  // Modales
  const [shortcutModal, setShortcutModal] = useState<{ open: boolean; item?: LibraryShortcut; batchItems?: ShortcutDraft[] }>({ open: false });
  const [newCatModal, setNewCatModal] = useState<boolean>(false);
  const [renameCatModal, setRenameCatModal] = useState<{ open: boolean; category?: CyberFolder }>({ open: false });
  const [renameCatName, setRenameCatName] = useState<string>('');
  const [tempBgPath, setTempBgPath] = useState<string>('');
  const [categoryMenu, setCategoryMenu] = useState<{
    visible: boolean;
    x: number;
    y: number;
    category: CyberFolder;
  } | null>(null);

  const [dragOverCategoryId, setDragOverCategoryId] = useState<string | null>(null);
  const [draggingCategoryId, setDraggingCategoryId] = useState<string | null>(null);

  // ── Sistema de toasts (avisos de acciones del sistema) ──
  type ToastType = 'success' | 'error' | 'info';
  type Toast = {
    id: number;
    type: ToastType;
    message: string;
    actionLabel?: string;
    onAction?: () => void;
    duration: number;
    detail?: string;
    onBodyClick?: () => void;
    secondaryActionLabel?: string;
    onSecondaryAction?: () => void;
  };
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastSeq = useRef<number>(0);
  const toastTimers = useRef<Record<number, ReturnType<typeof setTimeout>>>({});
  const toastDeadlines = useRef<Record<number, number>>({});
  const toastRemaining = useRef<Record<number, number>>({});

  const dismissToast = useCallback((id: number) => {
    setToasts(prev => prev.filter(t => t.id !== id));
    const tm = toastTimers.current[id];
    if (tm) { clearTimeout(tm); delete toastTimers.current[id]; }
    delete toastDeadlines.current[id];
    delete toastRemaining.current[id];
  }, []);

  // Hovering or focusing a toast pauses its countdown so action buttons stay
  // reachable; leaving resumes with whatever time was left.
  const pauseToast = useCallback((id: number) => {
    const tm = toastTimers.current[id];
    if (!tm) return;
    clearTimeout(tm);
    delete toastTimers.current[id];
    const deadline = toastDeadlines.current[id];
    if (deadline !== undefined) {
      toastRemaining.current[id] = Math.max(0, deadline - Date.now());
      delete toastDeadlines.current[id];
    }
  }, []);

  const resumeToast = useCallback((id: number) => {
    if (toastTimers.current[id]) return;
    const remaining = toastRemaining.current[id];
    if (remaining === undefined) return;
    delete toastRemaining.current[id];
    if (remaining <= 0) {
      dismissToast(id);
      return;
    }
    toastDeadlines.current[id] = Date.now() + remaining;
    toastTimers.current[id] = setTimeout(() => dismissToast(id), remaining);
  }, [dismissToast]);

  const pushToast = useCallback((
    type: ToastType,
    message: string,
    opts?: {
      actionLabel?: string;
      onAction?: () => void;
      duration?: number;
      detail?: string;
      onBodyClick?: () => void;
      secondaryActionLabel?: string;
      onSecondaryAction?: () => void;
    }
  ) => {
    const id = ++toastSeq.current;
    const duration = opts?.duration ?? (opts?.onAction || opts?.onBodyClick ? 8000 : 3000);
    // Mantener como máximo 3 visibles para no saturar el panel.
    setToasts(prev => [...prev.slice(-2), {
      id,
      type,
      message,
      actionLabel: opts?.actionLabel,
      onAction: opts?.onAction,
      duration,
      detail: opts?.detail,
      onBodyClick: opts?.onBodyClick,
      secondaryActionLabel: opts?.secondaryActionLabel,
      onSecondaryAction: opts?.onSecondaryAction,
    }]);
    toastDeadlines.current[id] = Date.now() + duration;
    toastTimers.current[id] = setTimeout(() => dismissToast(id), duration);
  }, [dismissToast]);

  const closeImportSync = useCallback(() => setShowImportSync(false), []);
  const openImportSync = useCallback(() => {
    setShowSettings(false);
    setShowImportSync(true);
  }, []);
  // Importar se aplica en el proceso main; el renderer conserva en memoria su
  // propia copia. Recargarla por el mismo camino que el arranque (defaults,
  // migraciones y PIN incluidos) hace que el estante muestre lo importado sin
  // reiniciar la ventana: el onboarding importa antes de que exista panel.
  const refreshListsFromDisk = useCallback(async () => {
    if (!isElectron) return;
    try {
      await applyLoadedConfig(await window.electronAPI!.loadConfig());
    } catch {
      // Sin recarga, la próxima apertura de la app sí verá los cambios.
    }
  }, [applyLoadedConfig]);

  // Deshacer también desde el aviso posterior: el panel del importador se cierra
  // al aplicar, así que si el botón solo viviera ahí habría que reabrirlo y
  // volver a escanear para poder arrepentirse.
  const handleUndoLastImport = useCallback(async () => {
    if (!isElectron) return;
    try {
      const res = await window.electronAPI!.undoLastImport();
      if (!res?.success) throw new Error(res?.error || '');
      await refreshListsFromDisk();
      pushToast('success', translate('import_undone'));
    } catch {
      pushToast('error', translate('import_undo_error'));
    }
  }, [refreshListsFromDisk, pushToast]);

  const handleImportApplied = useCallback(async (result: { created?: number; updated?: number; removed?: number; undone?: boolean }) => {
    await refreshListsFromDisk();
    if (result.undone) {
      pushToast('success', translate('import_undone'));
      return;
    }
    pushToast('success', translate('import_applied', {
      created: String(result.created || 0),
      updated: String(result.updated || 0),
      removed: String(result.removed || 0),
    }), {
      actionLabel: translate('import_undo_short'),
      onAction: () => { void handleUndoLastImport(); },
    });
  }, [refreshListsFromDisk, handleUndoLastImport, pushToast]);

  // ── Selección múltiple / borrado en masa ──
  const [selectionMode, setSelectionMode] = useState<boolean>(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [lassoRect, setLassoRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const lassoStart = useRef<{ x: number; y: number } | null>(null);
  const lassoAdditive = useRef<boolean>(false);
  const lastSelectedIndex = useRef<number | null>(null);
  const gridScrollRef = useRef<HTMLElement | null>(null);

  const [shortcutMenu, setShortcutMenu] = useState<{
    visible: boolean;
    x: number;
    y: number;
    item: LibraryShortcut;
  } | null>(null);

  // Refs
  const configRef = useRef<CyberTrayConfig>(config);
  const usagePersistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const configSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Última revisión de configuración aplicada. Permite descartar recargas
  // obsoletas que habrían revertido un cambio más reciente.
  const appliedConfigRevRef = useRef(0);
  const pendingUsageRef = useRef<{ shortcuts: LibraryShortcut[]; totalLaunches: number } | null>(null);
  const shortcutsRef = useRef<any[]>(shortcuts);
  const pendingLaunchTimersRef = useRef<Set<ReturnType<typeof setInterval>>>(new Set());
  const handleTogglePinRef = useRef<(() => void | Promise<void>) | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isMoreMenuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (helpFlyoutRef.current?.contains(event.target as Node)) return;
      if (moreMenuRef.current && !moreMenuRef.current.contains(event.target as Node)) {
        setIsMoreMenuOpen(false);
        setHelpMenuOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsMoreMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [isMoreMenuOpen]);

  // The More Help flyout portals to document.body so the titlebar's stacking
  // context and the dropdown's transform never trap or push its rows.
  const clearHelpFlyoutTimers = useCallback(() => {
    if (helpFlyoutTimersRef.current.open !== null) window.clearTimeout(helpFlyoutTimersRef.current.open);
    if (helpFlyoutTimersRef.current.close !== null) window.clearTimeout(helpFlyoutTimersRef.current.close);
    helpFlyoutTimersRef.current = { open: null, close: null };
  }, []);

  useEffect(() => () => clearHelpFlyoutTimers(), [clearHelpFlyoutTimers]);

  const positionHelpFlyout = useCallback(() => {
    const flyout = helpFlyoutRef.current;
    const menuEl = moreMenuPanelRef.current;
    const trigger = helpTriggerRef.current;
    if (!flyout || !menuEl || !trigger) return;
    const margin = 8;
    const gap = 6;
    const menuRect = menuEl.getBoundingClientRect();
    const triggerRect = trigger.getBoundingClientRect();
    flyout.style.removeProperty('max-height');
    const width = flyout.offsetWidth;
    const naturalHeight = flyout.offsetHeight;
    const bottomLimit = window.innerHeight - margin;
    const spaceLeft = menuRect.left - gap - margin;
    const spaceRight = window.innerWidth - menuRect.right - gap - margin;
    let left: number;
    if (spaceLeft >= width) left = menuRect.left - gap - width;
    else if (spaceRight >= width) left = menuRect.right + gap;
    else left = spaceLeft >= spaceRight ? margin : Math.max(margin, window.innerWidth - margin - width);
    const maxTop = Math.max(margin, bottomLimit - naturalHeight);
    const top = Math.min(Math.max(margin, triggerRect.top - 6), maxTop);
    flyout.style.left = `${left}px`;
    flyout.style.top = `${top}px`;
    flyout.style.maxHeight = `${Math.max(margin, bottomLimit - top)}px`;
    flyout.style.overflowY = 'auto';
    flyout.dataset.side = left + width <= menuRect.left + 1 ? 'left' : 'right';
  }, []);

  useLayoutEffect(() => {
    if (helpMenuVisible) positionHelpFlyout();
  });

  useEffect(() => {
    if (!helpMenuVisible) return;
    const raf = window.requestAnimationFrame(() => positionHelpFlyout());
    const settleTimer = window.setTimeout(() => positionHelpFlyout(), 160);
    window.addEventListener('resize', positionHelpFlyout);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(settleTimer);
      window.removeEventListener('resize', positionHelpFlyout);
    };
  }, [helpMenuVisible, positionHelpFlyout]);

  const openHelpFlyout = useCallback((focusFirst: boolean) => {
    clearHelpFlyoutTimers();
    focusHelpItemOnOpenRef.current = focusFirst;
    setHelpMenuOpen(true);
  }, [clearHelpFlyoutTimers]);

  const closeHelpFlyout = useCallback((refocus: boolean) => {
    clearHelpFlyoutTimers();
    setHelpMenuOpen(false);
    if (refocus) helpTriggerRef.current?.focus();
  }, [clearHelpFlyoutTimers]);

  const scheduleHelpFlyoutOpen = useCallback(() => {
    clearHelpFlyoutTimers();
    if (helpMenuVisible) return;
    helpFlyoutTimersRef.current.open = window.setTimeout(() => {
      helpFlyoutTimersRef.current.open = null;
      focusHelpItemOnOpenRef.current = false;
      setHelpMenuOpen(true);
    }, 120);
  }, [clearHelpFlyoutTimers, helpMenuVisible]);

  const scheduleHelpFlyoutClose = useCallback(() => {
    clearHelpFlyoutTimers();
    helpFlyoutTimersRef.current.close = window.setTimeout(() => {
      helpFlyoutTimersRef.current.close = null;
      setHelpMenuOpen(false);
    }, 220);
  }, [clearHelpFlyoutTimers]);

  const setHelpFlyoutNode = useCallback((node: HTMLDivElement | null) => {
    helpFlyoutRef.current = node;
    if (!node) return;
    positionHelpFlyout();
    if (focusHelpItemOnOpenRef.current) {
      focusHelpItemOnOpenRef.current = false;
      node.querySelector<HTMLButtonElement>('button')?.focus();
    }
  }, [positionHelpFlyout]);

  const focusHelpFlyoutItem = (direction: number | 'first' | 'last') => {
    const flyout = helpFlyoutRef.current;
    if (!flyout) return;
    const items = Array.from(flyout.querySelectorAll<HTMLButtonElement>('button'));
    if (!items.length) return;
    if (direction === 'first') { items[0].focus(); return; }
    if (direction === 'last') { items[items.length - 1].focus(); return; }
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = index < 0 ? 0 : (index + direction + items.length) % items.length;
    items[next].focus();
  };

  const handleHelpFlyoutKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const action = resolveHelpFlyoutKey(event.key);
    if (action?.type === 'focus') {
      event.preventDefault();
      event.stopPropagation();
      focusHelpFlyoutItem(action.direction);
      return;
    }
    if (event.key === 'ArrowLeft' || event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeHelpFlyout(true);
    }
  };

  const handleHelpTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (resolveHelpFlyoutKey(event.key)?.type === 'open') {
      event.preventDefault();
      event.stopPropagation();
      openHelpFlyout(true);
      return;
    }
    if (event.key === 'Escape' && helpMenuOpen) {
      event.preventDefault();
      event.stopPropagation();
      closeHelpFlyout(true);
    }
  };

  // Centro de notificaciones: estado inicial y cambios empujados desde el main.
  useEffect(() => {
    if (!isElectron) return;
    let cancelled = false;
    void window.electronAPI!.notifications.list().then((next) => {
      if (!cancelled) setNotifications(next);
    });
    const offChanged = window.electronAPI!.notifications.onChanged((next) => setNotifications(next));
    const offOpen = window.electronAPI!.notifications.onOpenCenter(() => {
      setIsNotificationCenterOpen(true);
      setIsMoreMenuOpen(false);
      setShowSettings(false);
    });
    return () => {
      cancelled = true;
      offChanged();
      offOpen();
    };
  }, []);

  const handleMarkNotificationsSeen = (ids: string[]) => {
    if (!isElectron || ids.length === 0) return;
    void window.electronAPI!.notifications.markSeen(ids).then(setNotifications);
  };

  const handleRemoveNotifications = (ids: string[]) => {
    if (!isElectron || ids.length === 0) return;
    void window.electronAPI!.notifications.remove(ids).then(setNotifications);
  };

  const handleClearNotifications = () => {
    if (!isElectron) return;
    showConfirm(
      translate('notifications_clear_confirm_title'),
      translate('notifications_clear_confirm_desc'),
      () => {
        void window.electronAPI!.notifications.clear().then(setNotifications);
      },
      true,
    );
  };

  const handleAddNotificationItems = async (keys: string[], folderId: string) => {
    if (!isElectron) return { success: false, added: 0 };
    const result = await window.electronAPI!.notifications.addItems({ keys, categoryId: folderId });
    if (result.added > 0) {
      pushToast('success', translate('notifications_added', { count: String(result.added) }));
    } else {
      pushToast('error', translate('notifications_add_failed'));
    }
    return { success: result.success, added: result.added };
  };

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  useEffect(() => {
    shortcutsRef.current = shortcuts;
  }, [shortcuts]);

  // Temporizadores de los lanzamientos retardados: se limpian al desmontar
  // para que un acceso no se lance cuando la app ya no lo muestra.
  useEffect(() => {
    const timers = pendingLaunchTimersRef.current;
    return () => {
      timers.forEach((timer) => clearInterval(timer));
      timers.clear();
    };
  }, []);

  // ── Selección múltiple / borrado en masa ──
  // Declarado antes del efecto de atajos: ese efecto lo invoca al pulsar Esc.
  const exitSelectionMode = () => {
    setSelectionMode(false);
    setSelectedIds(new Set());
    setLassoRect(null);
    lassoStart.current = null;
    lastSelectedIndex.current = null;
  };

  // Form de Accesos Directos
  const [formName, setFormName] = useState<string>('');
  const [formPath, setFormPath] = useState<string>('');
  const [formArgs, setFormArgs] = useState<string>('');
  const [formCwd, setFormCwd] = useState<string>('');
  const [formDelay, setFormDelay] = useState<number>(0);
  const [formCategory, setFormCategory] = useState<string>(UNCATEGORIZED_ID);
  const [formAdmin, setFormAdmin] = useState<boolean>(false);
  const [formHotkey, setFormHotkey] = useState<string>('');
  const [formIconPath, setFormIconPath] = useState<string>('');
  const [formFavorite, setFormFavorite] = useState<boolean>(false);
  const [formPinToTaskbar, setFormPinToTaskbar] = useState<boolean>(false);

  // Form de Nueva Categoría
  const [newCatName, setNewCatName] = useState<string>('');
  const [newCatColor, setNewCatColor] = useState<string>(FOLDER_COLOR_PRESETS[0]);
  const [newCatParentId, setNewCatParentId] = useState<string | null>(null);

  // Neural Telemetry States
  const [systemInfo, setSystemInfo] = useState<SystemInfo>({
    memory: { total: 16, used: 8, percent: 50 },
    cpu: { model: 'AMD Ryzen Core', cores: 8 },
    vram: null as { total: number; name: string } | null,
    uptime: 3600,
  });
  const [disks, setDisks] = useState<DiskInfo[]>([]);
  const [activeTasksCount, setActiveTasksCount] = useState<number>(0);
  const [runningProcesses, setRunningProcesses] = useState<Array<{ pid: number; name: string; path: string; memory: number }>>([]);
  const [isShelfVisible, setIsShelfVisible] = useState<boolean>(false);
  const [isPinFlashing, setIsPinFlashing] = useState<boolean>(false);
  const [processSearchQuery, setProcessSearchQuery] = useState<string>('');

  // Monitor list. El idioma activo no se duplica en estado: la fuente de
  // verdad es el catálogo (`getLocale()`), que fija `setLocale`.
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);

  // Normaliza y aplica una config cargada. El arranque y las recargas
  // posteriores (importar, deshacer) usan este mismo camino: defaults,
  // migraciones heredadas, PIN en claro y revisiones se resuelven igual.

  // Carga Inicial
  useEffect(() => {
    // Cargar Configuración Central y Atajos
    const fetchConfig = async (providedConfig?: CyberTrayConfig | null) => {
      if (isElectron) {
        // Cargar config general de Electron
        const loadedConfig = providedConfig ?? await window.electronAPI!.loadConfig();
        await applyLoadedConfig(loadedConfig);

        // Obtener Monitores
        const mons = await window.electronAPI!.getMonitors();
        setMonitors(mons);
      } else {
        // Fallback Web Mock
        const mockShortcuts = [
          { id: 1, name: 'VS Code', path: 'C:\\...', category: 'dev', iconPath: '', isAdmin: false, delay: 0, arguments: '', usageCount: 42 },
          { id: 2, name: 'Brave Browser', path: 'C:\\...', category: 'browsers', iconPath: '', isAdmin: false, delay: 0, arguments: '', usageCount: 15 },
          { id: 3, name: 'ChatGPT', path: 'https://chat.openai.com', category: 'ai', iconPath: '', isAdmin: false, delay: 0, arguments: '', usageCount: 22 },
        ];
        setShortcuts(mockShortcuts);
      }
      setConfigLoaded(true);
    };

    fetchConfig();

    // Listener para recarga de configuración
    if (isElectron) {
      const unsub = window.electronAPI!.onReloadConfig((nextConfig) => {
        // El proceso main envía la config ya normalizada: no hace falta releer el disco.
        if (nextConfig) {
          void fetchConfig(nextConfig);
        } else {
          void fetchConfig();
        }
      });
      return () => unsub();
    }
  }, [applyLoadedConfig]);

  // La pantalla de arranque se queda un instante mínimo aunque la config
  // cargue al instante: sin eso se ve un parpadeo en lugar de una transición.
  // El instante de arranque se captura aquí, en un efecto, y no al crear el
  // ref: el argumento de useRef se evalúa en cada render.
  useEffect(() => {
    bootStartedAtRef.current = typeof performance !== 'undefined' ? performance.now() : Date.now();
  }, []);
  useEffect(() => {
    if (!configLoaded) {
      // Red de seguridad: si la carga se atasca, no se deja la ventana tapada.
      const failsafe = setTimeout(() => setBooting(false), 8000);
      return () => clearTimeout(failsafe);
    }
    const reduceMotion =
      typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const minDuration = reduceMotion ? BOOT_MIN_DURATION_REDUCED_MS : BOOT_MIN_DURATION_MS;
    const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - bootStartedAtRef.current;
    const remaining = Math.max(0, minDuration - elapsed);
    const timer = setTimeout(() => setBooting(false), remaining);
    return () => clearTimeout(timer);
  }, [configLoaded]);

  // El asistente de primer inicio solo aparece en instalaciones nuevas: sin
  // accesos guardados y sin haberlo completado antes. Nunca se repite.
  useEffect(() => {
    if (!isElectron || !configLoaded || onboardingCheckedRef.current) return;
    onboardingCheckedRef.current = true;
    if (configRef.current?.onboardingDone !== true && (shortcutsRef.current || []).length === 0) {
      setShowOnboarding(true);
    }
  }, [configLoaded]);

  // Listen to shelf visibility change to suspend/resume process monitoring.
  // Al ocultarse el panel se cierran los menús y el tooltip: el árbol ya no se
  // desmonta, así que sin esto reaparecerían abiertos en la siguiente apertura.
  // Es una reacción al evento, así que se hace aquí y no en un efecto sobre
  // `isShelfVisible`.
  useEffect(() => {
    if (isElectron) {
      const unsub = window.electronAPI!.onShelfStateChange((visible) => {
        setIsShelfVisible(visible);
        if (!visible) {
          setIsMoreMenuOpen(false);
          setIsNotificationCenterOpen(false);
          hideTooltip();
        }
      });
      return () => unsub();
    }
  }, [hideTooltip]);

  // El modal de importación guarda en memoria el plan escaneado. Si el panel se
  // ocultara al perder el foco, React desmontaría el árbol entero (ver el
  // `if (!isShelfVisible)` del render) y ese trabajo se perdería. Mientras el
  // modal está abierto se retiene el panel: solo se cierra de forma manual.
  useEffect(() => {
    if (!isElectron) return;
    const api = window.electronAPI;
    if (!api?.setShelfHold) return;
    // Al ocultarse el panel la retención se libera; si vuelve a mostrarse con
    // el modal todavía abierto se vuelve a pedir.
    if (!showImportSync || !isShelfVisible) return;
    void api.setShelfHold('import-sync', true);
    return () => {
      void api.setShelfHold('import-sync', false);
    };
  }, [showImportSync, isShelfVisible]);

  const [isScanningProcesses, setIsScanningProcesses] = useState<boolean>(false);

  // Los sonidos, sus preload y el listener de lanzamiento viven en useAppSounds.
  // Se declara antes de sus primeros consumidores para no leer valores antes
  // de su declaración.
  const { playCyberBeep, playFolderSound, playLaunchSound, playBlockedSound } = useAppSounds(config);

  const handleScanProcesses = async () => {
    if (!isElectron) return;
    setIsScanningProcesses(true);
    playCyberBeep();
    try {
      const list = await window.electronAPI!.getRunningProcesses();
      if (Array.isArray(list)) {
        setRunningProcesses(list);
      }
    } catch (err) {
      console.error('Error fetching running processes:', err);
    } finally {
      setIsScanningProcesses(false);
    }
  };

  // Release the process list as soon as the matrix modal closes.
  const setProcessMatrixOpen = (open: boolean) => {
    setShowProcessMatrixModal(open);
    if (!open) setRunningProcesses([]);
  };

  // Auto-focus search input when shelf becomes visible
  useEffect(() => {
    if (isShelfVisible && searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [isShelfVisible]);

  // El shelf está anclado: no se oculta al perder el foco. Se avisa (con sonido
  // y destello) y se ofrece desanclarlo, en lugar de dejar al usuario sin
  // explicación de por qué el panel sigue encima.
  const playBlockedSoundRef = useRef(playBlockedSound);
  useEffect(() => {
    playBlockedSoundRef.current = playBlockedSound;
  });
  useEffect(() => {
    const api = window.electronAPI;
    if (!isElectron || !api?.onAlwaysOnTopBlurAttempt) return;
    const unsub = api.onAlwaysOnTopBlurAttempt(() => {
      playBlockedSoundRef.current();
      setIsPinFlashing(true);
      setTimeout(() => setIsPinFlashing(false), 1200);
      pushToast('info', translate('toast_pinned_stays'), {
        actionLabel: translate('toast_pinned_unpin'),
        onAction: () => {
          void handleTogglePinRef.current?.();
        },
      });
    });
    return () => unsub();
  }, [pushToast]);


  // Helper to get active process info for a shortcut
  const getShortcutProcess = useCallback((item: LibraryShortcut) => {
    if (!item.path || item.path.startsWith('http://') || item.path.startsWith('https://')) {
      return null;
    }
    try {
      const normalizedPath = item.path.replace(/\\/g, '/');
      const exeName = normalizedPath.split('/').pop()?.toLowerCase();
      if (!exeName) return null;

      return runningProcesses.find(p => {
        const pName = p.name.toLowerCase();
        if (pName === exeName) return true;
        if (p.path && p.path.replace(/\\/g, '/').toLowerCase() === normalizedPath.toLowerCase()) return true;
        return false;
      });
    } catch {
      return null;
    }
  }, [runningProcesses]);



  // Listener para abrir el panel de configuración desde el menú contextual
  useEffect(() => {
    const api = window.electronAPI;
    if (isElectron && api?.onOpenSettings) {
      const unsub = api.onOpenSettings(() => {
        setShowSettings(true);
        setSettingsTab('general');
      });
      return () => unsub();
    }
  }, []);

  useEffect(() => {
    if (!isElectron || !window.electronAPI?.onOpenAddShortcut) return;
    const unsub = window.electronAPI.onOpenAddShortcut(() => {
      setFormName('');
      setFormPath('');
    setFormArgs('');
    setFormCwd('');
      setFormDelay(0);
      setFormCategory(UNCATEGORIZED_ID);
      setFormAdmin(false);
      setFormHotkey('');
      setFormIconPath('');
      setShortcutModal({ open: true });
    });
    return () => unsub();
  }, []);

  const scheduleUsagePersist = useCallback((newShortcuts: LibraryShortcut[], totalLaunches: number) => {
    pendingUsageRef.current = { shortcuts: newShortcuts, totalLaunches };
    if (usagePersistTimerRef.current) {
      clearTimeout(usagePersistTimerRef.current);
    }
    usagePersistTimerRef.current = setTimeout(async () => {
      const pending = pendingUsageRef.current;
      pendingUsageRef.current = null;
      usagePersistTimerRef.current = null;
      if (!pending || !isElectron) return;
      try {
        await window.electronAPI!.saveConfig(
          {
            ...configRef.current,
            shortcutsList: pending.shortcuts,
            totalLaunches: Math.max(pending.totalLaunches, configRef.current?.totalLaunches || 0),
          },
          { broadcastReload: false }
        );
      } catch (err) {
        console.error('Error persisting usage stats:', err);
      }
    }, 2000);
  }, []);
  useEffect(() => {
    if (!isElectron || !window.electronAPI?.onShortcutLaunched) return;
    const unsub = window.electronAPI.onShortcutLaunched((payload) => {
      const now = Date.now();
      const updated = shortcutsRef.current.map(s =>
        s.path === payload.path ? { ...s, usageCount: (s.usageCount || 0) + 1, lastLaunchAt: now } : s
      );
      setShortcuts(updated);
      shortcutsRef.current = updated;
      const nextTotal = (configRef.current?.totalLaunches || 0) + 1;
      configRef.current = {
        ...configRef.current,
        totalLaunches: nextTotal,
        shortcutsList: updated,
      };
      setConfig(configRef.current);
      scheduleUsagePersist(updated, nextTotal);
    });
    return () => unsub();
  }, [scheduleUsagePersist]);

  // Un atajo por acceso directo no se pudo registrar (ya está en uso).
  useEffect(() => {
    if (!isElectron || !window.electronAPI?.onHotkeyConflict) return;
    const unsub = window.electronAPI.onHotkeyConflict((payload) => {
      pushToast('error', translate('toast_hotkey_conflict', {
        name: payload.name || translate('toast_hotkey_conflict_generic'),
        hotkey: payload.hotkey,
      }));
    });
    return () => unsub();
  }, [pushToast]);

  useEffect(() => {
    if (!isElectron || !window.electronAPI?.setTrayRecents) return;
    const recents = [...shortcuts]
      .filter(s => s.lastLaunchAt)
      .sort((a, b) => (b.lastLaunchAt || 0) - (a.lastLaunchAt || 0))
      .slice(0, 10)
      .map(s => ({
        name: String(s.name || ''),
        path: String(s.path || ''),
        isAdmin: !!s.isAdmin,
        iconPath: typeof s.iconPath === 'string' ? s.iconPath : '',
        arguments: typeof s.arguments === 'string' ? s.arguments : '',
        cwd: typeof s.cwd === 'string' ? s.cwd : '',
      }));
    void window.electronAPI.setTrayRecents(recents);
  }, [shortcuts]);

  useEffect(() => {
    if (!isElectron || !window.electronAPI?.onOpenAbout) return;
    const unsub = window.electronAPI.onOpenAbout((opts) => {
      setShowAboutModal(true);
      if (opts?.checkUpdates) {
        setAboutAutoCheckSeq((n) => n + 1);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!isElectron || !window.electronAPI?.onOpenKeyboardShortcuts) return;
    const unsub = window.electronAPI.onOpenKeyboardShortcuts(() => {
      openKeyboardShortcuts();
    });
    return () => unsub();
  }, [openKeyboardShortcuts]);

  // Local shortcut for the reference sheet: one modifier plus a key, ignored
  // while typing and while another modal owns the keyboard.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      if (event.key !== '/') return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      event.preventDefault();
      openKeyboardShortcuts();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openKeyboardShortcuts]);

  useEffect(() => {
    if (!isElectron || !window.electronAPI) return;
    let active = true;
    let receivedEvent = false;
    const unsubscribe = window.electronAPI.onUpdateStatus(status => {
      receivedEvent = true;
      setUpdateStatus(status);
      setManualUpdateVersion(version => version === status?.release.version ? version : null);
      if (!status) setHiddenUpdateStage(null);
    });
    void window.electronAPI.getUpdateStatus().then(snapshot => {
      if (active && !receivedEvent) setUpdateStatus(snapshot);
    }).catch(error => console.warn('[Updater] Could not read the update status:', error));
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const osUptimeMockRef = useRef(7200);
  // Los fetchers viven aquí y el schedule en useTelemetryPolling (testeado).
  const telemetryFetchers: TelemetryFetchers = {
    light: async () => {
      if (isElectron) {
        const info = await window.electronAPI!.getSystemInfo();
        setSystemInfo(info);
      } else {
        // Web fallback telemetry
        setSystemInfo({
          memory: { total: 16, used: 7.5 + Math.random(), percent: 45 + Math.random() * 5 },
          cpu: { model: 'Intel i9-14900K', cores: 24 },
          vram: null,
          uptime: (osUptimeMockRef.current += 5),
        });
      }
    },
    heavy: async () => {
      if (isElectron) {
        const diskInfo = await window.electronAPI!.getDiskInfo();
        setDisks(diskInfo);
      }
    },
  };
  useTelemetryPolling(isShelfVisible, telemetryFetchers);

  // Sincronizar el borrador de la ruta de fondo cuando cambie en la configuración.
  // Ajustar el estado durante el render es la alternativa documentada al efecto,
  // y evita un render extra con el valor viejo.
  const [syncedBgCustomPath, setSyncedBgCustomPath] = useState(config.bgCustomPath);
  if (syncedBgCustomPath !== config.bgCustomPath) {
    setSyncedBgCustomPath(config.bgCustomPath);
    setTempBgPath(config.bgCustomPath || '');
  }

  // El menú contextual de los campos de texto lo gestiona TextFieldContextMenu
  // (componente montado más abajo): escucha el documento y cubre todos los
  // campos editables, incluidos los que agregue la app en el futuro.

  // Efecto global para sincronizar el estado de drag-and-drop con Electron
  useEffect(() => {
    if (!isElectron) return;

    const handleWindowDragEnter = () => {
      window.electronAPI!.setDragActive(true);
    };

    const handleWindowDragLeave = (e: DragEvent) => {
      // dragleave se dispara al moverse entre elementos hijos, validamos si realmente abandonó la ventana
      if (!e.relatedTarget || (e.relatedTarget as HTMLElement).nodeName === "HTML") {
        window.electronAPI!.setDragActive(false);
      }
    };

    const handleWindowDrop = () => {
      window.electronAPI!.setDragActive(false);
    };

    const handleWindowDragEnd = () => {
      window.electronAPI!.setDragActive(false);
    };

    window.addEventListener('dragenter', handleWindowDragEnter);
    window.addEventListener('dragleave', handleWindowDragLeave);
    window.addEventListener('drop', handleWindowDrop);
    window.addEventListener('dragend', handleWindowDragEnd);

    return () => {
      window.removeEventListener('dragenter', handleWindowDragEnter);
      window.removeEventListener('dragleave', handleWindowDragLeave);
      window.removeEventListener('drop', handleWindowDrop);
      window.removeEventListener('dragend', handleWindowDragEnd);
    };
  }, []);

  const cancelPendingUsagePersist = useCallback(() => {
    if (usagePersistTimerRef.current) {
      clearTimeout(usagePersistTimerRef.current);
      usagePersistTimerRef.current = null;
    }
    pendingUsageRef.current = null;
  }, []);


  // Persistencia de Atajos y Categorías
  const saveDataToConfig = async (newShortcuts: LibraryShortcut[], newCategories: CyberFolder[]) => {
    const normalizedCategories = normalizeCategoriesList(newCategories);
    const normalizedShortcuts = normalizeShortcutsList(newShortcuts, normalizedCategories);

    cancelPendingUsagePersist();
    setShortcuts(normalizedShortcuts);
    // El ref es la autoridad: se actualiza de forma síncrona para que un
    // mutation concurrente (un lanzamiento, por ejemplo) parta del estado real.
    shortcutsRef.current = normalizedShortcuts;
    setCategories(normalizedCategories);

    const prevTaskbar = Array.isArray(configRef.current.taskbarIds) ? configRef.current.taskbarIds : [];
    const taskbarIds = prevTaskbar.filter((id: number) => normalizedShortcuts.some((s: LibraryShortcut) => s.id === id));
    const nextCfg = {
      ...configRef.current,
      shortcutsList: normalizedShortcuts,
      categoriesList: normalizedCategories,
      folderSchemaVersion: FOLDER_SCHEMA_VERSION,
      taskbarIds,
    };
    configRef.current = nextCfg;
    setConfig(nextCfg);

    if (isElectron) {
      await window.electronAPI!.saveConfig(nextCfg);
    }
  };

  // Drag and Drop Handler
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleShortcutDragStart = (e: React.DragEvent, item: LibraryShortcut) => {
    e.dataTransfer.setData('text/plain', `shortcut:${item.id}`);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleCategoryDragStart = (e: React.DragEvent, cat: CyberFolder) => {
    if (cat.id === 'all') {
      e.preventDefault();
      return;
    }

    e.dataTransfer.setData('text/plain', `category:${cat.id}`);
    e.dataTransfer.effectAllowed = 'move';
    setDraggingCategoryId(cat.id);
  };

  const handleCategoryDragEnd = () => {
    setDragOverCategoryId(null);
    setDraggingCategoryId(null);
  };

  // Importa archivos del sistema (uno o varios) a una categoría concreta.
  // Reutilizado por el drop sobre el panel, sobre cualquier pestaña y sobre Favoritos.
  const importDroppedFiles = async (
    fileList: FileList,
    targetCategory: string,
    options?: { markFavorite?: boolean }
  ) => {
    if (!isElectron || !fileList || fileList.length === 0) return;

    // Extraer TODAS las rutas de forma síncrona antes de cualquier 'await' para
    // evitar que Chromium limpie/invalide el objeto dataTransfer por seguridad.
    const filePaths: string[] = [];
    for (let i = 0; i < fileList.length; i++) {
      const filePath = window.electronAPI!.getPathForFile(fileList[i]);
      if (filePath) {
        filePaths.push(filePath);
      }
    }
    if (filePaths.length === 0) return;

    // Resolve every dropped path first; a failure is counted, never added.
    const resolved: ResolvedDrop[] = [];
    let resolveFailures = 0;
    for (let i = 0; i < filePaths.length; i++) {
      const r = await window.electronAPI!.resolveFilePath(filePaths[i]);
      if (!r) { resolveFailures++; continue; }
      resolved.push({ path: r.path, name: r.name, iconPath: r.iconPath, arguments: r.arguments, cwd: r.cwd });
    }

    const ingest = ingestDroppedFiles({
      resolved,
      existing: shortcutsRef.current || [],
      targetCategory,
      markFavorite: options?.markFavorite,
      now: Date.now(),
    });

    if (ingest.added > 0 || ingest.updated > 0) {
      await saveDataToConfig(ingest.shortcuts, categories);
      playCyberBeep();
    }

    // Feedback de la acción del sistema vía toast.
    const outcome = resolveDropOutcome({ ...ingest, resolveFailures });
    if (outcome === 'added') {
      const addedMsg = translatePlural('toast_added', ingest.added);
      const extra = ingest.updated > 0 ? ` · ${translatePlural('toast_updated', ingest.updated)}` : '';
      pushToast('success', addedMsg + extra);
    } else if (outcome === 'updated') {
      pushToast('success', translatePlural('toast_updated', ingest.updated));
    } else if (outcome === 'duplicates') {
      pushToast('info', translate('toast_none_added'));
    } else if (outcome === 'resolve-error') {
      pushToast('error', translate('toast_resolve_error'));
    }
  };

  const handleFavoriteDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverCategoryId !== 'favorites') {
      setDragOverCategoryId('favorites');
    }
  };

  const handleFavoriteDragLeave = () => {
    if (dragOverCategoryId === 'favorites') {
      setDragOverCategoryId(null);
    }
  };

  const handleFavoriteDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverCategoryId(null);

    // Archivos del sistema soltados sobre Favoritos: importar a la categoría
    // visible (Favoritos no es una categoría real, sino el flag isFavorite).
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const targetCategory = dropTargetCategory(activeCategory);
      await importDroppedFiles(e.dataTransfer.files, targetCategory, { markFavorite: true });
      return;
    }

    const data = e.dataTransfer.getData('text/plain');
    if (data && data.startsWith('shortcut:')) {
      const shortcutId = parseInt(data.replace('shortcut:', ''), 10);
      if (!isNaN(shortcutId)) {
        const updatedShortcuts = (shortcutsRef.current || []).map(s => {
          if (s.id === shortcutId) {
            return { ...s, isFavorite: true };
          }
          return s;
        });
        await saveDataToConfig(updatedShortcuts, categories);
        playCyberBeep();
      }
    }
  };

  const handleCategoryDrop = async (e: React.DragEvent, cat: CyberFolder) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverCategoryId(null);
    setDraggingCategoryId(null);

    // Archivos del sistema soltados directamente sobre una pestaña/categoría:
    // importarlos (uno o varios) asignándolos a esa categoría concreta.
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await importDroppedFiles(e.dataTransfer.files, dropTargetCategory(cat.id));
      return;
    }

    const data = e.dataTransfer.getData('text/plain');
    if (data && data.startsWith('category:')) {
      const movingCategoryId = data.replace('category:', '');
      if (!movingCategoryId || movingCategoryId === 'all' || movingCategoryId === cat.id) return;

      const currentCategories = normalizeCategoriesList(categories);
      const movingCategory = currentCategories.find(folder => folder.id === movingCategoryId);
      if (!movingCategory) return;

      const descendants = getDescendantFolderIds(currentCategories, movingCategoryId);
      if (cat.id !== 'all' && descendants.includes(cat.id)) {
        showAlert(
          translate('folder_move_invalid_title'),
          translate('folder_move_invalid_desc')
        );
        return;
      }

      const parentId = cat.id === 'all' ? null : cat.id;
      const siblingOrders = currentCategories
        .filter(folder => folder.id !== movingCategoryId && folder.parentId === parentId)
        .map(folder => folder.order);
      const nextOrder = siblingOrders.length > 0 ? Math.max(...siblingOrders) + 1 : 0;
      const movedCategories = currentCategories.map(folder =>
        folder.id === movingCategoryId ? { ...folder, parentId, order: nextOrder } : folder
      );

      await saveDataToConfig(shortcutsRef.current || [], movedCategories);
      if (activeCategory === movingCategoryId) setActiveCategory(movingCategoryId);
      playCyberBeep();
      return;
    }

    if (data && data.startsWith('shortcut:')) {
      const shortcutId = parseInt(data.replace('shortcut:', ''), 10);
      if (!isNaN(shortcutId)) {
        const targetShortcut = (shortcutsRef.current || []).find(s => s.id === shortcutId);
        if (targetShortcut) {
          const finalPath = targetShortcut.path;
          const finalIconPath = targetShortcut.iconPath;
          const finalName = targetShortcut.name;

          const updatedShortcuts = (shortcutsRef.current || []).map(s => {
            if (s.id === shortcutId) {
              return {
                ...s,
                category: cat.id === 'all' ? UNCATEGORIZED_ID : cat.id,
                path: finalPath,
                iconPath: finalIconPath,
                name: finalName,
              };
            }
            return s;
          });
          await saveDataToConfig(updatedShortcuts, categories);
          playCyberBeep();
        }
      }
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    if (!isElectron) return;

    if (e.dataTransfer.files.length === 0) return;

    // Soltado sobre el cuerpo del panel: agregar a la categoría activa
    // (o la bandeja sin categoría cuando estamos en "Todos"/"Favoritos").
    const targetCategory = dropTargetCategory(activeCategory);
    await importDroppedFiles(e.dataTransfer.files, targetCategory);
  };

  // Lanzar Acceso Directo
  const handleLaunch = async (item: LibraryShortcut) => {
    if (item.delay && item.delay > 0) {
      // Lanzamiento retardado con temporizador visual
      let delayLeft = item.delay;
      setActiveTasksCount(prev => prev + 1);

      const timer = setInterval(() => {
        delayLeft--;
        if (delayLeft <= 0) {
          clearInterval(timer);
          pendingLaunchTimersRef.current.delete(timer);
          void executeLaunch(item);
          setActiveTasksCount(prev => Math.max(0, prev - 1));
        }
      }, 1000);
      pendingLaunchTimersRef.current.add(timer);
    } else {
      void executeLaunch(item);
    }
  };

  const executeLaunch = async (item: LibraryShortcut) => {
    let launched = true;

    if (isElectron) {
      // Lanzamiento nativo (con argumentos y directorio de trabajo del acceso).
      const res = await window.electronAPI!.launchApp(item.path, item.isAdmin, item.arguments, item.cwd);
      if (res && res.success === false) {
        launched = false;
        pushToast('error', translate('toast_launch_error', { name: item.name }));
      }
    } else {
      // Browser preview has no native launcher: keep the simulated launch going silently.
      console.info(`[mock] Launching ${item.name} (${item.path})`);
    }

    // Solo se contabilizan los lanzamientos que realmente salieron.
    if (launched) {
      // Incrementar contador de uso.
      // Se parte de shortcutsRef (no del estado de render) para que varios
      // lanzamientos seguidos —p. ej. el lanzamiento en grupo— no se pisen entre sí.
      const base = shortcutsRef.current || [];
      const updated = base.map(s => {
        if (s.id === item.id) {
          return { ...s, usageCount: (s.usageCount || 0) + 1, lastLaunchAt: Date.now() };
        }
        return s;
      });
      setShortcuts(updated);
      shortcutsRef.current = updated;

      // Incrementar launches global
      const nextTotalLaunches = (configRef.current?.totalLaunches || 0) + 1;
      const updatedConfig = {
        ...configRef.current,
        totalLaunches: nextTotalLaunches,
        // Mantener shortcutsList sincronizado para que un guardado de configuración
        // posterior no sobrescriba los contadores recién incrementados.
        shortcutsList: updated,
      };
      setConfig(updatedConfig);
      configRef.current = updatedConfig;

      scheduleUsagePersist(updated, nextTotalLaunches);
    }

    // Auto-ocultar shelf al lanzar si no está anclada.
    // Anclado (`alwaysOnTop`) significa "mantener visible": ocultarlo al lanzar
    // contradiría el estado del pin.
    const currentConfig = configRef.current || {};
    if (isElectron && currentConfig.hideOnBlur && !currentConfig.alwaysOnTop) {
      await window.electronAPI!.windowHideToTray();
    }
    playCyberBeep();
  };

  // Lista visible (búsqueda, categoría y tipo) antes de sus consumidores.
  const scopedShortcuts = useMemo(() => {
    return shortcuts.filter(s => {
      const matchSearch = s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          s.path.toLowerCase().includes(searchQuery.toLowerCase());
      if (!matchSearch) return false;
      if (activeCategory === 'favorites') return s.isFavorite === true;
      if (activeCategory === 'all') return true;
      return s.category === activeCategory;
    });
  }, [shortcuts, searchQuery, activeCategory]);

  const filteredShortcutsList = useMemo(() => {
    let list = kindFilter === 'all'
      ? scopedShortcuts
      : scopedShortcuts.filter(s => classifyShortcut(s) === kindFilter);

    if (iconSortOrder === 'alpha') {
      list = [...list].sort((a, b) => a.name.localeCompare(b.name));
    } else if (iconSortOrder === 'recent') {
      list = [...list].sort((a, b) => (b.usageCount || 0) - (a.usageCount || 0));
    } else if (iconSortOrder === 'added') {
      list = [...list].sort((a, b) => (b.addedTimestamp || 0) - (a.addedTimestamp || 0));
    }
    return list;
  }, [scopedShortcuts, kindFilter, iconSortOrder]);

  const getFilteredShortcuts = () => filteredShortcutsList;

  // Lanzar Todos en la Categoría (Lanzamiento en Grupo)
  const handleLaunchAll = async () => {
    const list = getFilteredShortcuts();
    if (list.length === 0) return;

    showConfirm(
      translate('group_launch_title'),
      translate('group_launch_desc', { count: String(list.length) }),
      async () => {
        for (const item of list) {
          handleLaunch(item);
          // Pequeño delay de 300ms entre lanzamientos para no saturar
          await new Promise(r => setTimeout(r, 300));
        }
      }
    );
  };

  const taskbarIds: number[] = Array.isArray(config.taskbarIds) ? config.taskbarIds : [];

  const defaultShortcutFolder = () => (
    activeCategory === 'all' || activeCategory === 'favorites'
      ? UNCATEGORIZED_ID
      : activeCategory
  );

  const resetShortcutForm = (opts?: { pinToTaskbar?: boolean; favorite?: boolean }) => {
    setFormName('');
    setFormPath('');
    setFormArgs('');
    setFormCwd('');
    setFormDelay(0);
    setFormCategory(defaultShortcutFolder());
    setFormAdmin(false);
    setFormHotkey('');
    setFormIconPath('');
    setFormFavorite(opts?.favorite ?? (activeCategory === 'favorites'));
    setFormPinToTaskbar(!!opts?.pinToTaskbar);
  };

  const handleOpenAddToTaskbar = () => {
    resetShortcutForm({ pinToTaskbar: true });
    setShortcutModal({ open: true });
  };

  // Ready for drop-opens-drawer; current drop still adds instantly via importDroppedFiles.
  const openAddModalForFiles = (drafts: ShortcutDraft[], opts?: { pinToTaskbar?: boolean; favorite?: boolean }) => {
    if (!drafts.length) return;
    resetShortcutForm(opts);
    if (drafts.length === 1) {
      setFormName(drafts[0].name);
      setFormPath(drafts[0].path);
      setFormIconPath(drafts[0].iconPath || '');
    }
    setShortcutModal({ open: true, batchItems: drafts });
  };
  void openAddModalForFiles;

  const pinShortcutToTaskbar = (id: number) => {
    if (!id || taskbarIds.includes(id)) return;
    handleUpdateConfigSetting('taskbarIds', [...taskbarIds, id]);
    playCyberBeep();
  };

  const toggleTaskbarPin = (id: number) => {
    if (taskbarIds.includes(id)) {
      handleUpdateConfigSetting('taskbarIds', taskbarIds.filter((x) => x !== id));
    } else {
      handleUpdateConfigSetting('taskbarIds', [...taskbarIds, id]);
    }
    playCyberBeep();
  };

  const reorderTaskbar = (fromId: number, toId: number) => {
    if (fromId === toId) return;
    const ids = [...taskbarIds];
    const from = ids.indexOf(fromId);
    const to = ids.indexOf(toId);
    if (from < 0 || to < 0) return;
    ids.splice(from, 1);
    ids.splice(to, 0, fromId);
    handleUpdateConfigSetting('taskbarIds', ids);
  };

  const handleOpenAddModal = () => {
    resetShortcutForm();
    setShortcutModal({ open: true });
  };

  const handleOpenEditModal = (item: LibraryShortcut, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setFormName(item.name);
    setFormPath(item.path);
    setFormArgs(item.arguments || '');
    setFormCwd(item.cwd || '');
    setFormDelay(item.delay || 0);
    setFormCategory(item.category ?? '');
    setFormAdmin(!!item.isAdmin);
    setFormHotkey(item.hotkey || '');
    setFormIconPath(item.iconPath || '');
    setFormFavorite(!!item.isFavorite);
    setFormPinToTaskbar(taskbarIds.includes(item.id));
    setShortcutModal({ open: true, item });
  };

  const handleBrowseFile = async () => {
    if (!isElectron) return;
    const resolved = await window.electronAPI!.selectFile();
    if (resolved) {
      setFormName(resolved.name);
      setFormPath(resolved.path);
      setFormArgs(resolved.arguments || '');
      setFormCwd(resolved.cwd || '');
      if (resolved.iconPath) setFormIconPath(resolved.iconPath);
    }
  };

  const handleBrowseIcon = async () => {
    if (!isElectron) return;
    const path = await window.electronAPI!.selectImage();
    if (!path) return;
    const data = await window.electronAPI!.getImageData(path);
    setFormIconPath(data || path);
  };

  const mergeTaskbarIds = (idsToAdd: number[], idsToRemove: number[] = []) => {
    const current: number[] = Array.isArray(configRef.current.taskbarIds) ? configRef.current.taskbarIds : [];
    const removeSet = new Set(idsToRemove);
    const next = current.filter((id) => !removeSet.has(id));
    for (const id of idsToAdd) {
      if (!next.includes(id)) next.push(id);
    }
    configRef.current = { ...configRef.current, taskbarIds: next };
  };

  const handleSaveShortcut = async () => {
    const drafts = shortcutModal.batchItems || [];
    const mode = computeSaveMode(Boolean(shortcutModal.item), drafts.length);
    if (!canSaveShortcut(mode, { name: formName, path: formPath }, drafts.length)) return;

    // Las decisiones (modo, duplicados, bandeja) viven en shortcutSave.
    const result = saveShortcut({
      mode,
      values: {
        name: formName,
        path: formPath,
        iconPath: formIconPath,
        category: formCategory,
        args: formArgs,
        cwd: formCwd,
        delay: formDelay,
        isAdmin: formAdmin,
        hotkey: formHotkey,
        favorite: formFavorite,
        pinToTaskbar: formPinToTaskbar,
      },
      existing: shortcutsRef.current || [],
      editedId: shortcutModal.item?.id,
      drafts,
      now: Date.now(),
    });

    if (result.taskbar.addIds.length > 0) mergeTaskbarIds(result.taskbar.addIds);
    if (result.taskbar.removeIds.length > 0) mergeTaskbarIds([], result.taskbar.removeIds);
    await saveDataToConfig(result.shortcuts, categories);
    setShortcutModal({ open: false });
    playCyberBeep();
  };

  const handleDeleteShortcut = async (id: number) => {
    const updated = (shortcutsRef.current || []).filter(s => s.id !== id);
    await saveDataToConfig(updated, categories);
    setShortcutModal({ open: false });
    playCyberBeep();
  };

  // Borrado desde la rejilla (tecla Supr): pide confirmación, no borra en seco.
  const handleRequestDeleteShortcut = (id: number) => {
    const item = (shortcutsRef.current || []).find(s => s.id === id);
    if (!item) return;
    showConfirm(
      translate('delete_one_confirm_title'),
      translate('delete_one_confirm_desc', { name: String(item.name || '') }),
      async () => {
        await handleDeleteShortcut(id);
        pushToast('success', translatePlural('toast_deleted', 1));
      },
      true
    );
  };

  // ── Selección múltiple / borrado en masa ──
  const toggleSelectionMode = () => {
    if (selectionMode) {
      exitSelectionMode();
    } else {
      setSelectionMode(true);
    }
    playCyberBeep();
  };

  const handleSelectAll = () => {
    setSelectedIds(new Set(getFilteredShortcuts().map((s: LibraryShortcut) => s.id)));
  };

  const handleClearSelection = () => {
    setSelectedIds(new Set());
    lastSelectedIndex.current = null;
  };

  // Gallery-style: click toggles, Shift-click fills the range from the last item.
  const handleItemSelect = (item: LibraryShortcut, index: number, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const list = getFilteredShortcuts();
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (e.shiftKey && lastSelectedIndex.current !== null) {
        const a = Math.min(lastSelectedIndex.current, index);
        const b = Math.max(lastSelectedIndex.current, index);
        for (let i = a; i <= b; i++) { if (list[i]) next.add(list[i].id); }
      } else if (next.has(item.id)) {
        next.delete(item.id);
      } else {
        next.add(item.id);
      }
      return next;
    });
    lastSelectedIndex.current = index;
  };

  const handleDeleteSelected = () => {
    const ids = new Set(selectedIds);
    const count = ids.size;
    if (count === 0) return;
    showConfirm(
      translate('delete_selected_confirm_title'),
      translate('delete_selected_confirm_desc', { count: String(count) }),
      async () => {
        const removed = (shortcutsRef.current || []).filter(s => ids.has(s.id));
        const remaining = (shortcutsRef.current || []).filter(s => !ids.has(s.id));
        await saveDataToConfig(remaining, categories);
        exitSelectionMode();
        playCyberBeep();
        const msg = translatePlural('toast_deleted', count);
        pushToast('success', msg, {
          actionLabel: translate('toast_undo'),
          onAction: async () => {
            // Restaurar usando el estado MÁS reciente (ref), no el del closure.
            const current = shortcutsRef.current || [];
            const presentIds = new Set(current.map((s: LibraryShortcut) => s.id));
            const toRestore = removed.filter(s => !presentIds.has(s.id));
            if (toRestore.length > 0) {
              await saveDataToConfig([...current, ...toRestore], categories);
            }
          },
        });
      },
      true
    );
  };

  // Latest-value ref: the shortcut listener registers once.
  const selectionActionsRef = useRef({ handleSelectAll, handleDeleteSelected });
  // Se actualiza en un efecto, no en render: asignar refs durante el render
  // está prohibido por el compilador de React.
  useEffect(() => {
    selectionActionsRef.current = { handleSelectAll, handleDeleteSelected };
  });

  // ── Lasso (selección por arrastre) ──
  const handleLassoMouseDown = (e: React.MouseEvent) => {
    if (!selectionMode || e.button !== 0) return;
    // Solo iniciar si el arrastre empieza en el fondo del contenedor, no sobre un ítem.
    if ((e.target as HTMLElement).closest('[data-shortcut-id]')) return;
    const container = gridScrollRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    lassoStart.current = {
      x: e.clientX - rect.left + container.scrollLeft,
      y: e.clientY - rect.top + container.scrollTop,
    };
    lassoAdditive.current = e.shiftKey || e.ctrlKey || e.metaKey;
  };

  const handleLassoMouseMove = (e: React.MouseEvent) => {
    if (!lassoStart.current) return;
    const container = gridScrollRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const curX = e.clientX - rect.left + container.scrollLeft;
    const curY = e.clientY - rect.top + container.scrollTop;
    const x = Math.min(lassoStart.current.x, curX);
    const y = Math.min(lassoStart.current.y, curY);
    const w = Math.abs(curX - lassoStart.current.x);
    const h = Math.abs(curY - lassoStart.current.y);
    if (w < 8 && h < 8) return;
    setLassoRect({ x, y, w, h });

    // Hit-test contra los ítems visibles.
    const hits = new Set<number>();
    const nodes = container.querySelectorAll('[data-shortcut-id]');
    nodes.forEach(node => {
      const nr = (node as HTMLElement).getBoundingClientRect();
      const nx = nr.left - rect.left + container.scrollLeft;
      const ny = nr.top - rect.top + container.scrollTop;
      const intersects = lassoIntersects({ x: nx, y: ny, width: nr.width, height: nr.height }, { x, y, w, h });
      if (intersects) {
        const id = Number((node as HTMLElement).dataset.shortcutId);
        if (!isNaN(id)) hits.add(id);
      }
    });
    setSelectedIds(prev => {
      if (lassoAdditive.current) {
        const next = new Set(prev);
        hits.forEach(id => next.add(id));
        return next;
      }
      return hits;
    });
  };

  const handleLassoMouseUp = () => {
    if (!lassoStart.current) return;
    lassoStart.current = null;
    setLassoRect(null);
  };

  // Gestor de Categorías
  const handleAddCategory = async () => {
    if (!newCatName.trim()) return;
    const parentId = newCatParentId && newCatParentId !== 'all' ? newCatParentId : null;
    const folderName = newCatName.trim().toUpperCase();
    const siblingExists = categories.some(
      folder => folder.parentId === parentId && folder.name.trim().toLowerCase() === folderName.toLowerCase()
    );
    if (siblingExists) {
      showAlert(
        translate('folder_exists_title'),
        translate('folder_exists_desc')
      );
      return;
    }

    const siblingOrders = categories
      .filter(folder => folder.id !== 'all' && folder.parentId === parentId)
      .map(folder => folder.order);
    const nextOrder = siblingOrders.length > 0 ? Math.max(...siblingOrders) + 1 : 0;
    const newId = createFolderId();
    const updated = [
      ...categories,
      { id: newId, name: folderName, color: newCatColor, parentId, order: nextOrder },
    ];
    await saveDataToConfig(shortcutsRef.current || [], updated);
    setNewCatName('');
    setNewCatModal(false);
    setNewCatParentId(null);
    setActiveCategory(newId);
    playCyberBeep();
  };

  const handleDeleteCategory = async (id: string) => {
    if (id === 'all') return; // "Todos" es una vista, no una carpeta
    const targetFolder = categories.find(folder => folder.id === id);
    if (!targetFolder) return;

    const removedIds = new Set([id, ...getDescendantFolderIds(categories, id)]);
    const destination = targetFolder.parentId || UNCATEGORIZED_ID;
    showConfirm(
      translate('folder_delete_confirm_title'),
      translate('folder_delete_confirm_desc'),
      async () => {
        const updatedCats = categories.filter(folder => !removedIds.has(folder.id));
        const updatedShortcuts = (shortcutsRef.current || []).map(shortcut =>
          removedIds.has(shortcut.category) ? { ...shortcut, category: destination } : shortcut
        );

        await saveDataToConfig(updatedShortcuts, updatedCats);
        if (removedIds.has(activeCategory)) setActiveCategory(destination);
        playCyberBeep();
      },
      true
    );
  };

  // Menú contextual de categorías
  const handleCategoryContextMenu = (e: React.MouseEvent, cat: CyberFolder) => {
    e.preventDefault();
    setCategoryMenu({
      visible: true,
      x: e.clientX,
      y: e.clientY,
      category: cat
    });
  };

  // Atajos del modo selección: Esc sale, Ctrl/Cmd+A selecciona todo, Delete borra.
  // Se declara después del ref que consume y de exitSelectionMode.
  useEffect(() => {
    if (!selectionMode) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (e.key === 'Escape') {
        exitSelectionMode();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        selectionActionsRef.current.handleSelectAll();
      } else if (!typing && (e.key === 'Delete' || e.key === 'Backspace') && selectedIds.size > 0) {
        e.preventDefault();
        selectionActionsRef.current.handleDeleteSelected();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectionMode, selectedIds]);

  const handleCreateFolder = (parentId: string | null) => {
    setNewCatName('');
    setNewCatColor(FOLDER_COLOR_PRESETS[0]);
    setNewCatParentId(parentId);
    setNewCatModal(true);
    playCyberBeep();
  };

  // Renombrar categoría
  const handleRenameCategory = async () => {
    const category = renameCatModal.category;
    if (!renameCatName.trim() || !category) return;
    const catId = category.id;
    const newName = renameCatName.trim().toUpperCase();

    if (categories.some(
      folder => folder.id !== catId
        && folder.parentId === category.parentId
        && folder.name.trim().toLowerCase() === newName.toLowerCase()
    )) {
      showAlert(
        translate('folder_exists_title'),
        translate('folder_exists_desc')
      );
      return;
    }

    const updatedCats = categories.map(c => {
      if (c.id === catId) {
        return { ...c, name: newName };
      }
      return c;
    });

    await saveDataToConfig(shortcutsRef.current || [], updatedCats);
    setRenameCatModal({ open: false });
    playCyberBeep();
  };

  // Menú contextual para accesos directos
  const handleShortcutContextMenu = (e: React.MouseEvent, item: LibraryShortcut) => {
    e.preventDefault();
    e.stopPropagation();
    setShortcutMenu({
      visible: true,
      x: e.clientX,
      y: e.clientY,
      item
    });
  };

  const handleBackgroundClick = (e: React.MouseEvent) => {
    // En modo selección, los clics/lassos en zona vacía son para seleccionar,
    // no deben ocultar el panel.
    if (selectionMode) return;
    if (!config.hideOnDeadZoneClick) return;

    // Chrome, controls, overlays and scrollbars are not dead zone; the
    // predicate lives in lib/deadZoneClick so the rules stay unit-tested.
    if (!isDeadZoneClick(e.target as HTMLElement, { clientX: e.clientX, clientY: e.clientY })) {
      return;
    }

    // Check if any overlays/menus/settings are currently open
    if (showSettings || showKeyboardShortcuts || shortcutModal.open || newCatModal || renameCatModal.open || categoryMenu?.visible || isMoreMenuOpen) {
      return;
    }

    // If pinned, flash the pin instead of hiding
    if (isPinned) {
      playBlockedSound();
      setIsPinFlashing(true);
      setTimeout(() => setIsPinFlashing(false), 1200);
      return;
    }

    // Close the shelf window
    if (isElectron) {
      window.electronAPI!.windowHideToTray();
    }
  };

  // Modificar e interactuar con Config General
  // Siempre leer configRef.current para evitar perder propiedades por closures desactualizados
  const handleUpdateConfigSetting = async (keyOrUpdates: string | Record<string, unknown>, value?: unknown) => {
    const current = configRef.current;
    let updated: CyberTrayConfig;
    if (typeof keyOrUpdates === 'string') {
      updated = { ...current, [keyOrUpdates]: value };
    } else {
      updated = { ...current, ...keyOrUpdates };
    }
    configRef.current = updated;
    setConfig(updated);

    // Los controles deslizantes actualizan la UI al instante, pero se guardan
    // con retardo: arrastrar un slider no debe escribir el disco en cada tick.
    if (typeof keyOrUpdates === 'string' && DEBOUNCED_CONFIG_KEYS.has(keyOrUpdates)) {
      if (configSaveTimerRef.current) clearTimeout(configSaveTimerRef.current);
      configSaveTimerRef.current = setTimeout(() => {
        configSaveTimerRef.current = null;
        if (isElectron) void window.electronAPI!.saveConfig(configRef.current);
      }, 300);
      return;
    }

    if (isElectron) {
      await window.electronAPI!.saveConfig(updated);
    }
    // Trigger saved indicator
    setSettingsSaved(true);
    if (settingsSavedTimerRef.current) clearTimeout(settingsSavedTimerRef.current);
    settingsSavedTimerRef.current = setTimeout(() => setSettingsSaved(false), 2000);
  };

  const handleAutoUpdateChange = (enabled: boolean) => {
    handleUpdateConfigSetting('autoUpdate', enabled);
    if (isElectron) {
      window.electronAPI?.setAutoUpdate?.(enabled);
    }
  };

  const handleBrowseBgImage = async () => {
    if (!isElectron) return;
    const path = await window.electronAPI!.selectImage();
    if (path) {
      setTempBgPath(path);
      handleUpdateConfigSetting({
        bgCustomPath: path,
        bgImage: 'custom',
        bgType: 'image'
      });
      playCyberBeep();
    }
  };

  const handleApplyCustomBg = () => {
    handleUpdateConfigSetting({
      bgCustomPath: tempBgPath,
      bgImage: 'custom',
      bgType: 'image'
    });
    playCyberBeep();
  };

  const handleTogglePin = async () => {
    const nextPin = !isPinned;
    setIsPinned(nextPin);
    handleUpdateConfigSetting('alwaysOnTop', nextPin);
    if (isElectron) {
      await window.electronAPI!.setAlwaysOnTop(nextPin);
    }
    playCyberBeep();
  };

  // Referencia siempre actualizada: los listeners de IPC se registran una sola
  // vez y no deben capturar un estado obsoleto. Se asigna en un efecto, no en
  // render.
  useEffect(() => {
    handleTogglePinRef.current = handleTogglePin;
  });

  const handleChangeLanguage = (lang: string) => {
    setLocale(lang);
    handleUpdateConfigSetting('language', lang);
    playCyberBeep();
  };

  // Cerrar u omitir el asistente lo da por completado: no vuelve a aparecer
  // salvo que se abra a propósito desde Ajustes.
  const handleFinishOnboarding = async () => {
    setShowOnboarding(false);
    if (configRef.current?.onboardingDone !== true) {
      await handleUpdateConfigSetting('onboardingDone', true);
    }
  };

  // Backup y Diagnóstico
  const handleExportBackup = async () => {
    if (!isElectron) return;
    const backupData = buildBackupPayload({
      config: configRef.current,
      shortcuts: shortcutsRef.current || [],
      categories,
      schemaVersion: FOLDER_SCHEMA_VERSION,
    });
    const path = await window.electronAPI!.exportConfig(backupData);
    if (path) {
      showAlert(
        translate('backup_exported_title'),
        translate('notif_backup_exported')
      );
    }
  };

  // Restablecer a fábrica: destructivo, siempre con confirmación explícita.
  // El proceso main guarda antes una copia del estado actual.
  const handleFactoryReset = () => {
    if (!isElectron) return;
    showConfirm(
      translate('reset_confirm_title'),
      translate('reset_confirm_desc'),
      async () => {
        const result = await window.electronAPI!.resetConfig();
        if (!result?.success) {
          showAlert(translate('reset_failed_title'), result?.error || translate('reset_failed_desc'));
          return;
        }
        // El renderer es el único que conoce el idioma activo: se guardan las
        // carpetas por defecto ya traducidas para que main y UI no diverjan.
        await window.electronAPI!.saveConfig({ categoriesList: getDefaultCategories() }, { broadcastReload: false });
        setActiveCategory('all');
        setSearchQuery('');
        setKindFilter('all');
        setSelectedIds(new Set());
        setShowSettings(false);
        showAlert(translate('reset_done_title'), translate('reset_done_desc'));
      },
      true
    );
  };

  const handleImportBackup = async () => {
    if (!isElectron) return;
    const raw = await window.electronAPI!.importConfig();
    if (!raw) return;
    try {
      const data = parseBackupImport(raw);
      if (!data) throw new Error('Invalid backup structure');
      const importedCategories = normalizeCategoriesList(data.categories);
      const importedShortcuts = normalizeShortcutsList(data.shortcuts, importedCategories);
      const importedConfig: CyberTrayConfig = {
        ...configRef.current,
        ...data.config,
        folderSchemaVersion: FOLDER_SCHEMA_VERSION,
      };
      setConfig(importedConfig);
      await saveDataToConfig(importedShortcuts, importedCategories);
      await window.electronAPI!.saveConfig({
        ...importedConfig,
        shortcutsList: importedShortcuts,
        categoriesList: importedCategories,
      });

      showAlert(
        translate('backup_imported_title'),
        translate('notif_backup_imported'),
        () => {
          window.location.reload();
        }
      );
    } catch {
      showAlert(
        translate('backup_import_error_title'),
        translate('backup_import_error_desc')
      );
    }
  };
  // Accesos usados hace poco, para la tira de "Recientes".
  const recentShortcuts = useMemo(() => {
    return shortcuts
      .filter(s => s && s.lastLaunchAt)
      .sort((a, b) => (b.lastLaunchAt || 0) - (a.lastLaunchAt || 0))
      .slice(0, 8);
  }, [shortcuts]);

  // Accesos del alcance actual (carpeta + búsqueda) definidos arriba; los
  // recuentos por tipo se calculan aquí porque solo los usa el menú de tipos.
  const kindCounts = useMemo(() => countShortcutKinds(scopedShortcuts), [scopedShortcuts]);

  // Variables defensivas contra configuraciones anteriores (fallback defaults)
  const bgType = config.bgType === 'image' ? 'image' : 'gradient';
  const surfaceTheme = normalizeSurfaceTheme(config.surfaceTheme);
  // Solo-iconos se recuerda por superficie: cada tema mantiene su propio estado.
  const iconOnly = resolveIconOnly(config);
  const setIconOnlyForSurface = useCallback((next: boolean) => {
    const current = configRef.current;
    const surface = normalizeSurfaceTheme(current.surfaceTheme);
    void handleUpdateConfigSetting({
      iconOnly: next,
      iconOnlyBySurface: { ...(current.iconOnlyBySurface || {}), [surface]: next },
    });
  }, []);

  // Local shortcut for the compact icon-only view (Ctrl+I): same guards as the
  // reference sheet shortcut above.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'i') {
        const target = event.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
        if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
        event.preventDefault();
        setIconOnlyForSurface(!resolveIconOnly(configRef.current));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setIconOnlyForSurface]);

  const brandVars = useMemo(() => brandCssVars(config.theme, surfaceTheme), [config.theme, surfaceTheme]);
  useEffect(() => {
    const rootStyle = document.documentElement.style;
    for (const [key, value] of Object.entries(brandVars)) {
      rootStyle.setProperty(key, value);
    }
  }, [brandVars]);
  // Gradient and image presets have Light variants. Custom images get the
  // paler filter treatment under Light instead of being ignored.
  const gradientClasses: Record<string, string> = {
    'preset-1': 'preset-gradient-1',
    'preset-2': 'preset-gradient-2',
    'preset-3': 'preset-gradient-3',
    'preset-4': 'preset-gradient-4',
  };
  const bgGradient = config.bgGradient || 'preset-1';
  const bgImage = config.bgImage || 'preset-1';
  const bgCustomPath = config.bgCustomPath || '';
  const opacityVal = config.opacity !== undefined ? config.opacity : 85;
  const blurLevel = config.blurLevel !== undefined ? config.blurLevel : 20;

  // Los fondos empaquetados se resuelven por el protocolo propio: bajo file://
  // una ruta absoluta ("/backgrounds/...") apuntaría a la raíz de la unidad.
  const presetBackgroundPath = bgImage.startsWith('preset-')
    ? `backgrounds/cyber_bg_${surfaceTheme === 'light' ? 'light_' : ''}${bgImage.replace('preset-', '')}.png`
    : '';
  const presetBackgroundUrl = useBundledAssetUrl(presetBackgroundPath);
  const fallbackBackgroundUrl = useBundledAssetUrl('backgrounds/cyber_bg_1.png');
  const activeFolderPath = getFolderPath(categories, activeCategory);
  const density = densityFromIconSize(config.iconSize);

  // Accesos por carpeta: las tarjetas de subcarpeta muestran su contenido real,
  // no el de la vista filtrada que se está pintando.
  const folderShortcutCounts = useMemo(() => {
    const counts = new Map<string, number>();
    (shortcuts || []).forEach((item: LibraryShortcut) => {
      if (!item?.category) return;
      counts.set(item.category, (counts.get(item.category) || 0) + 1);
    });
    return counts;
  }, [shortcuts]);

  // Stable identities for the grid boundary: profiling showed telemetry polls
  // and tooltips re-rendering every mounted ShortcutCard. The grid and its
  // cards are memoized, so these wrappers keep their closures fresh without
  // changing props on unrelated App renders.
  const stableTabClick = useStableCallback(handleTabClick);
  const stableCategoryContextMenu = useStableCallback(handleCategoryContextMenu);
  const stableCategoryDragStart = useStableCallback(handleCategoryDragStart);
  const stableCategoryDragEnd = useStableCallback(handleCategoryDragEnd);
  const stableCategoryDrop = useStableCallback(handleCategoryDrop);
  const stableOpenAddModal = useStableCallback(handleOpenAddModal);
  const stableLassoMouseDown = useStableCallback(handleLassoMouseDown);
  const stableLassoMouseMove = useStableCallback(handleLassoMouseMove);
  const stableLassoMouseUp = useStableCallback(handleLassoMouseUp);
  const stableItemSelect = useStableCallback(handleItemSelect);
  const stableLaunch = useStableCallback(handleLaunch);
  const stableShortcutContextMenu = useStableCallback(handleShortcutContextMenu);
  const stableShortcutDragStart = useStableCallback(handleShortcutDragStart);
  const stableOpenEditModal = useStableCallback(handleOpenEditModal);
  const stableRequestDeleteShortcut = useStableCallback(handleRequestDeleteShortcut);
  const clearKindFilter = useCallback(() => setKindFilter('all'), []);
  const clearSearch = useCallback(() => setSearchQuery(''), []);

  // El árbol se mantiene montado aunque el panel esté oculto: desmontarlo
  // obligaba a React a reconstruir toda la UI (iconos incluidos) en cada
  // apertura, y el panel se veía vacío durante los primeros fotogramas.
  // `isShelfVisible` sigue gobernando el trabajo en segundo plano (telemetría,
  // procesos) y los efectos que deben correr solo con el panel a la vista.
  return (
    <div 
      data-surface={surfaceTheme}
      style={brandVars as React.CSSProperties}
      className={`theme-${normalizeAccentTint(config.theme)} ${isShelfVisible && bgType !== 'image' ? 'cyber-scanlines' : ''} w-full h-screen bg-[var(--ct-bg-app)] flex flex-col justify-between ct-modal overflow-hidden shadow-[var(--ct-modal-shadow)] relative select-none`}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      onClick={handleBackgroundClick}
    >
      <ToastStack toasts={toasts} dismissToast={dismissToast} pauseToast={pauseToast} resumeToast={resumeToast} />

      <AnimatePresence>{booting && <BootLoader />}</AnimatePresence>

      {/* ── CAPA DE FONDO PERSONALIZADO (Gradient / Image) ── */}
      <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden select-none">
        {bgType === 'gradient' && (
          <div data-app-background="gradient" className={`w-full h-full transition-all duration-300 ${gradientClasses[bgGradient] ?? gradientClasses['preset-1']}`} />
        )}
        {bgType === 'image' && (
          <div
            className="w-full h-full relative transition-all duration-300"
            style={{
              filter: `blur(${blurLevel}px)${surfaceTheme === 'light' && bgImage === 'custom' ? ' brightness(1.65) saturate(0.55) contrast(0.92)' : ''}`,
            }}
          >
            <img
              src={
                bgImage === 'custom'
                  ? (bgCustomPath.startsWith('http') || bgCustomPath.startsWith('data:')
                    ? bgCustomPath
                    : localResourceUrl(bgCustomPath))
                  : (presetBackgroundUrl || presetBackgroundPath)
              }
              alt={translate('app_bg_type')}
              className="w-full h-full object-cover transition-opacity duration-300"
              style={{
                opacity: surfaceTheme === 'light' && bgImage === 'custom' ? (opacityVal / 100) * 0.55 : opacityVal / 100
              }}
              onError={(e) => {
                const fallback = fallbackBackgroundUrl || 'backgrounds/cyber_bg_1.png';
                const img = e.target as HTMLImageElement;
                if (img.src !== fallback) img.src = fallback;
              }}
            />
          </div>
        )}
        {/* Grano de superficie: vive dentro de la capa de fondo, así queda por
            debajo del contenido y las tarjetas lo difuminan con su propio blur.
            No se aplica sobre fotos, donde ya hay textura propia. */}
        {bgType !== 'image' && (
          <div className="absolute inset-0 cyber-grain" aria-hidden="true" />
        )}
      </div>

      {/* ── BARRA SUPERIOR ── */}
      <header data-no-dead-zone className="ct-heading h-12 shrink-0 border-b border-[var(--neon-glow-border)] flex items-center gap-2 sm:gap-3 px-2 sm:px-4 bg-[var(--ct-bg-deep-75)] backdrop-blur-md z-20">
        <button
          type="button"
          onClick={() => { setShowAboutModal(true); playCyberBeep(); hideTooltip(); }}
          onMouseEnter={(e) => showTooltip(e, translate('tooltip_about'))}
          onMouseLeave={hideTooltip}
          className="flex items-center gap-2 shrink-0 rounded-lg px-1.5 py-0.5 -ml-1.5 hover:bg-[var(--ct-fill-1)] transition-colors cursor-pointer"
          aria-label={translate('tooltip_about')}
        >
          <CyberTrayLogo className="w-6 h-6 shrink-0" animated={activeTasksCount > 0} alt="" />
          <span className="hidden sm:inline-flex">
            <CyberTrayWordmark />
          </span>
        </button>

        {/* La búsqueda ya no vive aquí: comparte barra con el contenido que
            filtra (migas de pan), justo debajo. */}
        <div
          className="ml-auto hidden lg:flex items-center gap-2 h-8 px-2.5 rounded-lg border border-[var(--ct-border-raised-80)] bg-[var(--ct-bg-deep-50)] shrink-0"
          onMouseEnter={(e) => showTooltip(e, translate('tooltip_size_slider'))}
          onMouseLeave={hideTooltip}
        >
          <Sliders className="w-3.5 h-3.5 text-[var(--ct-text-4)] shrink-0" />
          <input
            type="range"
            min={ICON_SIZE_MIN}
            max={ICON_SIZE_MAX}
            value={config.iconSize ?? 60}
            onChange={(e) => handleUpdateConfigSetting('iconSize', parseInt(e.target.value, 10))}
            onMouseDown={hideTooltip}
            className="w-24 accent-[var(--neon-glow-color)] h-1 bg-[var(--ct-bg-elevated)] rounded-full cursor-pointer"
            aria-label={translate('tooltip_size_slider')}
          />
        </div>

        {/* Vista: cuadrícula o lista, sin salir de la barra */}
        <div className="flex items-center gap-1 shrink-0">
          <div
            className="flex items-center gap-0.5 h-8 px-1 rounded-lg border border-[var(--ct-border-raised-80)] bg-[var(--ct-bg-deep-50)]"
            role="radiogroup"
            aria-label={translate('app_view_mode')}
          >
            <button
              type="button"
              onClick={() => { setViewMode('grid'); playCyberBeep(); }}
              onMouseEnter={(e) => showTooltip(e, translate('view_mode_grid'))}
              onMouseLeave={hideTooltip}
              role="radio"
              aria-checked={viewMode === 'grid'}
              aria-label={translate('view_mode_grid')}
              className={`h-6 w-7 rounded-md flex items-center justify-center transition-all cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-[var(--neon-glow-color-raw)]/15 border border-[var(--neon-glow-border)] text-[var(--neon-glow-color)]'
                  : 'border border-transparent text-[var(--ct-text-4)] hover:text-[var(--ct-text-strong)] hover:bg-[var(--ct-fill-1)]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => { setViewMode('list'); playCyberBeep(); }}
              onMouseEnter={(e) => showTooltip(e, translate('view_mode_list'))}
              onMouseLeave={hideTooltip}
              role="radio"
              aria-checked={viewMode === 'list'}
              aria-label={translate('view_mode_list')}
              className={`h-6 w-7 rounded-md flex items-center justify-center transition-all cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-[var(--neon-glow-color-raw)]/15 border border-[var(--neon-glow-border)] text-[var(--neon-glow-color)]'
                  : 'border border-transparent text-[var(--ct-text-4)] hover:text-[var(--ct-text-strong)] hover:bg-[var(--ct-fill-1)]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>
          {/* Modo compacto: interruptor aparte del selector de vista, para que
              no se lean dos modos de vista activos a la vez. */}
          <button
            type="button"
            onClick={() => { setIconOnlyForSurface(!iconOnly); playCyberBeep(); }}
            onMouseEnter={(e) => showTooltip(
              e,
              translate('view_mode_icons'),
              `${translate('view_mode_icons_tooltip')} (Ctrl+I)`,
            )}
            onMouseLeave={hideTooltip}
            aria-pressed={iconOnly}
            aria-label={translate('view_mode_icons')}
            aria-keyshortcuts="Control+I"
            className={`h-8 w-8 rounded-lg border flex items-center justify-center transition-all cursor-pointer ${
              iconOnly
                ? 'border-[var(--neon-glow-border)] bg-[var(--ct-bg-raised-40)] text-[var(--neon-glow-color)]'
                : 'border-[var(--ct-border-raised-80)] bg-[var(--ct-bg-deep-50)] text-[var(--ct-text-4)] hover:text-[var(--ct-text-strong)] hover:border-[var(--ct-border-control-50)]'
            }`}
          >
            <Grid2X2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => { handleUpdateConfigSetting('watcherEnabled', !config.watcherEnabled); playCyberBeep(); }}
          onMouseEnter={(e) => showTooltip(
            e,
            translate('watcher_title'),
            translate('watcher_desc'),
            config.watcherEnabled ? 'rgba(16,185,129,0.5)' : 'rgba(100,116,139,0.5)'
          )}
          onMouseLeave={hideTooltip}
          aria-pressed={!!config.watcherEnabled}
          aria-label={translate('watcher_title')}
          className={`h-8 w-8 rounded-lg border hidden md:flex items-center justify-center transition-all cursor-pointer ${
            config.watcherEnabled
              ? 'bg-[var(--ct-success-500)]/10 border-[var(--ct-success-500)]/30 text-[var(--ct-success-400)] hover:border-[var(--ct-success-border-400)] hover:bg-[var(--ct-success-500)]/20 ct-glow shadow-[0_0_8px_rgba(16,185,129,0.25)]'
              : 'bg-[var(--ct-bg-raised-40)] border-[var(--ct-border-control-50)] text-[var(--ct-text-4)] hover:text-[var(--ct-text-2)] hover:border-[var(--ct-border-soft-hover)]'
          }`}
        >
          {config.watcherEnabled ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={() => { openImportSync(); hideTooltip(); }}
          onMouseEnter={(e) => showTooltip(e, translate('import_open_title'), translate('import_open_desc'), 'rgba(6,182,212,0.5)')}
          onMouseLeave={hideTooltip}
          aria-label={translate('import_open_title')}
          className="h-8 w-8 bg-[var(--ct-info-500)]/10 border border-[var(--ct-info-500)]/30 hover:border-[var(--ct-info-border-400)] hover:bg-[var(--ct-info-500)]/20 text-[var(--ct-info-400)] hover:text-[var(--ct-info-300)] rounded-lg hidden lg:flex items-center justify-center transition-all cursor-pointer"
        >
          <Download className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2 shrink-0 overflow-visible">
          {selectionMode && (
            <>
              <button
                type="button"
                onClick={handleSelectAll}
                onMouseEnter={(e) => showTooltip(e, translate('select_all'), '', 'rgba(56,189,248,0.5)')}
                onMouseLeave={hideTooltip}
                className="h-8 w-8 bg-[var(--ct-bg-raised-40)] border border-[var(--ct-border-control-50)] hover:border-[var(--neon-glow-border)] text-[var(--ct-text-2)] hover:text-[var(--neon-glow-color)] rounded-lg flex items-center justify-center transition-all cursor-pointer"
                aria-label={translate('select_all')}
              >
                <Check className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleClearSelection}
                onMouseEnter={(e) => showTooltip(e, translate('unselect_all'), '', 'rgba(148,163,184,0.5)')}
                onMouseLeave={hideTooltip}
                className="h-8 w-8 bg-[var(--ct-bg-raised-40)] border border-[var(--ct-border-control-50)] hover:border-[var(--ct-border-soft-hover)] text-[var(--ct-text-2)] hover:text-[var(--ct-text)] rounded-lg flex items-center justify-center transition-all cursor-pointer"
                aria-label={translate('unselect_all')}
              >
                <X className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleDeleteSelected}
                disabled={selectedIds.size === 0}
                onMouseEnter={(e) => showTooltip(
                  e,
                  selectedIds.size > 0
                    ? translate('delete_selected_n', { count: String(selectedIds.size) })
                    : translate('delete_selected_none'),
                  '',
                  'rgba(244,63,94,0.5)'
                )}
                onMouseLeave={hideTooltip}
                className="relative h-8 w-8 bg-[var(--ct-rose-500)]/10 border border-[var(--ct-rose-500)]/40 hover:border-[var(--ct-rose-400)] hover:bg-[var(--ct-rose-500)]/20 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:border-[var(--ct-rose-500)]/40 disabled:hover:bg-[var(--ct-rose-500)]/10 text-[var(--ct-rose-300)] hover:text-[var(--ct-rose-200)] rounded-lg flex items-center justify-center transition-all cursor-pointer"
                aria-label={
                  selectedIds.size > 0
                    ? translate('delete_selected_n', { count: String(selectedIds.size) })
                    : translate('delete_selected')
                }
              >
                <Trash2 className="w-4 h-4" />
                {selectedIds.size > 0 && (
                  <span className="absolute -bottom-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-[var(--ct-rose-solid)] text-[var(--ct-on-accent)] text-[9px] font-bold leading-4 text-center ct-badge ct-glow shadow-[0_0_6px_rgba(244,63,94,0.55)]">
                    {selectedIds.size}
                  </span>
                )}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={toggleSelectionMode}
            onMouseEnter={(e) => showTooltip(
              e,
              selectionMode ? translate('selection_exit') : translate('selection_mode'),
              translate('selection_mode_hint'),
              'rgba(56,189,248,0.5)'
            )}
            onMouseLeave={hideTooltip}
            className={`h-8 w-8 rounded-lg flex items-center justify-center border transition-all cursor-pointer ${
              selectionMode
                ? 'bg-[var(--neon-glow-color-raw)]/15 border-[var(--neon-glow-border)] text-[var(--neon-glow-color)] ct-glow shadow-[0_0_8px_var(--neon-glow-color-raw)]'
                : 'bg-[var(--ct-bg-raised-40)] border-[var(--ct-border-control-50)] text-[var(--ct-text-3)] hover:text-[var(--ct-text-strong)] hover:border-[var(--ct-border-soft-hover)]'
            }`}
            aria-label={selectionMode ? translate('selection_exit') : translate('selection_mode')}
            aria-pressed={selectionMode}
          >
            <CheckSquare className="w-4 h-4" />
          </button>

          <button
            onClick={handleLaunchAll}
            onMouseEnter={(e) => showTooltip(e, translate('toolbar_group_launch'), translate('tooltip_launch_all'), 'rgba(16,185,129,0.5)')}
            onMouseLeave={hideTooltip}
            disabled={filteredShortcutsList.length === 0}
            aria-label={translate('toolbar_group_launch')}
            className="h-8 w-8 bg-[var(--ct-success-500)]/15 border border-[var(--ct-success-500)]/30 hover:border-[var(--ct-success-border-400)] hover:bg-[var(--ct-success-500)]/25 disabled:opacity-40 text-[var(--ct-success-400)] hover:text-[var(--ct-success-300)] rounded-lg flex items-center justify-center transition-all cursor-pointer"
          >
            <Play className="w-4 h-4" />
          </button>

          <button
            onClick={() => { setProcessMatrixOpen(true); playCyberBeep(); }}
            onMouseEnter={(e) => showTooltip(e, translate('tab_process_matrix'), translate('tooltip_process_matrix'), 'rgba(239,68,68,0.5)')}
            onMouseLeave={hideTooltip}
            className="h-8 w-8 bg-[var(--ct-danger-500)]/10 border border-[var(--ct-danger-500)]/30 hover:border-[var(--ct-danger-400)] hover:bg-[var(--ct-danger-500)]/20 text-[var(--ct-danger-400)] hover:text-[var(--ct-danger-300)] rounded-lg hidden lg:flex items-center justify-center transition-all cursor-pointer"
            aria-label={translate('tab_process_matrix')}
          >
            <Activity className="w-4 h-4" />
          </button>

          <button
            onClick={handleOpenAddModal}
            onMouseEnter={(e) => showTooltip(e, translate('app_add_title'), translate('tooltip_add_shortcut'))}
            onMouseLeave={hideTooltip}
            aria-label={translate('add_btn')}
            className="h-8 px-3 bg-[var(--neon-glow-color-raw)] hover:bg-[var(--neon-glow-color)] text-[var(--neon-glow-color)] hover:text-[var(--ct-on-neon)] font-cyber font-bold tracking-widest text-[10px] rounded-lg border border-[var(--neon-glow-border)] ct-glow-hover hover:shadow-[0_0_10px_var(--neon-glow-color)] transition-all flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{translate('add_btn')}</span>
          </button>

          <div className="w-px h-3.5 bg-[var(--ct-fill-2)] mx-1" />

          {updateNoticeStatus && (
            <button
              type="button"
              onClick={() => { openUpdateNotice(); playCyberBeep(); hideTooltip(); }}
              onMouseEnter={(e) => showTooltip(e, translate('update_titlebar_button', { version: updateNoticeStatus.release.version }))}
              onMouseLeave={hideTooltip}
              aria-label={translate('update_titlebar_button', { version: updateNoticeStatus.release.version })}
              className="group relative flex items-center justify-center w-7 h-7 rounded-md bg-[var(--neon-glow-color-raw)] hover:bg-[var(--neon-glow-border)] border border-[var(--neon-glow-border)] text-[var(--neon-glow-color)] transition-colors cursor-pointer"
            >
              <ArrowDown className={`w-4 h-4 transition-transform duration-200 motion-safe:group-hover:scale-110 motion-safe:group-focus-visible:scale-110 ${updateNoticeStatus.state === 'downloading' ? 'motion-safe:animate-bounce' : ''}`} aria-hidden="true" />
            </button>
          )}

          <NotificationCenter
            open={isNotificationCenterOpen}
            onToggle={() => {
              setIsNotificationCenterOpen(prev => !prev);
              setIsMoreMenuOpen(false);
              playCyberBeep();
              hideTooltip();
            }}
            onClose={() => setIsNotificationCenterOpen(false)}
            state={notifications}
            folders={categories}
            watcherEnabled={!!config.watcherEnabled}
            onMarkSeen={handleMarkNotificationsSeen}
            onRemove={handleRemoveNotifications}
            onClear={handleClearNotifications}
            onAdd={handleAddNotificationItems}
            onOpenSettings={() => {
              setIsNotificationCenterOpen(false);
              setShowSettings(true);
            }}
          />

          <button
            type="button"
            onClick={handleTogglePin}
            aria-label={isPinned ? translate('tooltip_pin_on') : translate('tooltip_pin_off')}
            aria-pressed={isPinned}
            onMouseEnter={(e) => showTooltip(e, isPinned ? translate('tooltip_pin_on') : translate('tooltip_pin_off'))}
            onMouseLeave={hideTooltip}
            className={`hidden sm:flex items-center justify-center w-7 h-7 rounded-md transition-all group cursor-pointer ${
              isPinFlashing
                ? 'bg-[var(--ct-danger-500)]/30 text-[var(--ct-danger-400)] border border-[var(--ct-danger-500)]/50 ct-glow shadow-[0_0_15px_rgba(239,68,68,0.7)] animate-bounce'
                : isPinned
                  ? 'bg-[var(--ct-info-500)]/20 text-[var(--ct-info-400)] border border-[var(--ct-info-500)]/30 ct-glow shadow-[0_0_8px_rgba(34,211,238,0.4)]'
                  : 'hover:bg-[var(--ct-fill-2)] text-[var(--ct-text-3)] hover:text-[var(--ct-text)]'
            }`}
          >
            <Pin className={`w-3.5 h-3.5 transition-transform duration-300 ${
              isPinFlashing
                ? 'scale-125 text-[var(--ct-danger-400)]'
                : isPinned
                  ? 'fill-[var(--ct-info-400)]'
                  : 'rotate-45'
            }`} />
          </button>

          <button
            type="button"
            onClick={() => { setShowSettings(!showSettings); playCyberBeep(); hideTooltip(); }}
            aria-label={translate('tooltip_settings')}
            aria-expanded={showSettings}
            onMouseEnter={(e) => showTooltip(e, translate('tooltip_settings'))}
            onMouseLeave={hideTooltip}
            className={`flex items-center justify-center w-7 h-7 rounded-md transition-colors group cursor-pointer ${
              showSettings ? 'bg-[var(--ct-fill-3)] text-[var(--ct-text)]' : 'hover:bg-[var(--ct-fill-2)] text-[var(--ct-text-3)] hover:text-[var(--ct-text)]'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
          </button>

          <div className="relative" ref={moreMenuRef}>
            <button
              ref={moreMenuButtonRef}
              type="button"
              onClick={() => { setHelpMenuOpen(false); setIsMoreMenuOpen(prev => !prev); playCyberBeep(); hideTooltip(); }}
              onMouseEnter={(e) => showTooltip(e, translate('tooltip_more'))}
              onMouseLeave={hideTooltip}
              aria-label={translate('tooltip_more')}
              aria-haspopup="true"
              aria-expanded={isMoreMenuOpen}
              className={`relative flex items-center justify-center w-7 h-7 rounded-md transition-colors group cursor-pointer ${
                isMoreMenuOpen ? 'bg-[var(--ct-fill-3)] text-[var(--ct-text)]' : 'hover:bg-[var(--ct-fill-2)] text-[var(--ct-text-3)] hover:text-[var(--ct-text)]'
              }`}
            >
              <MoreHorizontal className="w-3.5 h-3.5" />
              {updateNoticeStatus && (
                <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-[var(--neon-glow-color)] motion-safe:animate-pulse" />
              )}
            </button>

            <AnimatePresence>
              {isMoreMenuOpen && (
                <motion.div
                  ref={moreMenuPanelRef}
                  initial={{ opacity: 0, scale: 0.95, y: -4 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: -4 }}
                  transition={{ duration: 0.12 }}
                  className="absolute right-0 top-full mt-1.5 z-50 ct-menu w-[224px] p-1.5 rounded-xl bg-[var(--ct-bg-panel)] backdrop-blur-xl border border-[var(--ct-border-2)] shadow-[var(--ct-menu-shadow)] flex flex-col gap-0.5 select-none"
                  role="menu"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      if (window.electronAPI?.openExternal) {
                        window.electronAPI.openExternal(DONATE_URL);
                      }
                    }}
                    className="group flex items-center gap-2.5 w-full px-2.5 py-1.5 rounded-lg text-xs font-medium text-[var(--ct-text-strong)] hover:text-[var(--ct-text)] hover:bg-[var(--ct-info-500)]/10 transition-colors text-left cursor-pointer"
                  >
                    <Heart className="w-3.5 h-3.5 text-[var(--ct-info-400)] group-hover:scale-110 ct-icon-glow group-hover:drop-shadow-[0_0_6px_var(--neon-glow-color-raw)] transition-transform shrink-0" fill="currentColor" fillOpacity={0.2} />
                    <span className="font-semibold text-[var(--ct-info-400)]">{translate('more_menu_donate')}</span>
                  </button>

                  <div className="h-px bg-[var(--ct-fill-2)] my-1 mx-1.5" />

                  <button
                    ref={helpTriggerRef}
                    type="button"
                    role="menuitem"
                    className="group flex items-center gap-2.5 w-full px-2.5 py-1.5 rounded-lg text-xs font-medium text-[var(--ct-text-2)] hover:text-[var(--ct-text)] hover:bg-[var(--ct-fill-2)] transition-colors text-left cursor-pointer"
                    aria-haspopup="menu"
                    aria-expanded={helpMenuVisible}
                    onClick={() => { if (helpMenuVisible) closeHelpFlyout(false); else openHelpFlyout(false); }}
                    onMouseEnter={scheduleHelpFlyoutOpen}
                    onMouseLeave={scheduleHelpFlyoutClose}
                    onKeyDown={handleHelpTriggerKeyDown}
                  >
                    <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{translate('menu_help')}</span>
                    <ChevronRight className="w-3.5 h-3.5 ml-auto" />
                  </button>
                  <div className="h-px bg-[var(--ct-fill-2)] my-1 mx-1.5" />

                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      window.electronAPI?.quitApp?.();
                    }}
                    className="group flex items-center gap-2.5 w-full px-2.5 py-1.5 rounded-lg text-xs font-medium text-[var(--ct-text-2)] hover:text-[var(--ct-text)] hover:bg-[var(--ct-fill-2)] transition-colors text-left cursor-pointer"
                  >
                    <Power className="w-3.5 h-3.5 text-[var(--ct-rose-400)] shrink-0" />
                    <span className="flex-1">{translate('more_menu_exit')}</span>
                    <kbd className="px-1.5 py-0.5 text-[9px] font-mono font-semibold bg-[var(--ct-fill-2)] text-[var(--ct-info-300)] rounded border border-[var(--ct-border-3)] shadow-sm">Alt+F4</kbd>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
            {helpMenuVisible && createPortal(
              <div
                ref={setHelpFlyoutNode}
                role="menu"
                aria-label={translate('menu_help')}
                data-surface={surfaceTheme}
                data-side="left"
                className="cybertray-help-flyout ct-menu w-max min-w-[224px] p-1.5 rounded-xl bg-[var(--ct-bg-panel)] backdrop-blur-xl border border-[var(--ct-border-2)] shadow-[var(--ct-menu-shadow)] flex flex-col gap-0.5 select-none"
                style={{ position: 'fixed', left: 0, top: 0, zIndex: 1000 }}
                onMouseEnter={clearHelpFlyoutTimers}
                onMouseLeave={scheduleHelpFlyoutClose}
                onKeyDown={handleHelpFlyoutKeyDown}
              >
                <button
                  type="button"
                  role="menuitem"
                  data-help-action="shortcuts"
                  aria-keyshortcuts="Control+/"
                  className={HELP_ITEM_CLASS}
                  onClick={() => {
                    openKeyboardShortcuts(moreMenuButtonRef.current);
                    playCyberBeep();
                  }}
                >
                  <Keyboard className={HELP_ICON_CLASS} />
                  <span>{translate('more_menu_shortcuts')}</span>
                  <kbd className="ml-auto px-1.5 py-0.5 text-[9px] font-mono font-semibold bg-[var(--ct-fill-2)] text-[var(--ct-info-300)] rounded border border-[var(--ct-border-3)] shadow-sm">Ctrl+/</kbd>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-help-action="docs"
                  className={HELP_ITEM_CLASS}
                  onClick={() => {
                    setHelpMenuOpen(false);
                    setIsMoreMenuOpen(false);
                    window.electronAPI?.openExternal?.(WIKI_URL);
                  }}
                >
                  <BookOpen className={HELP_ICON_CLASS} />
                  <span>{translate('more_menu_docs')}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-help-action="faq"
                  className={HELP_ITEM_CLASS}
                  onClick={() => {
                    setHelpMenuOpen(false);
                    setIsMoreMenuOpen(false);
                    window.electronAPI?.openExternal?.(FAQ_URL);
                  }}
                >
                  <HelpCircle className={HELP_ICON_CLASS} />
                  <span>{translate('more_menu_faq')}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-help-action="changelog"
                  className={HELP_ITEM_CLASS}
                  onClick={() => {
                    setHelpMenuOpen(false);
                    setIsMoreMenuOpen(false);
                    window.electronAPI?.openExternal?.(CHANGELOG_URL);
                  }}
                >
                  <Tag className={HELP_ICON_CLASS} />
                  <span>{translate('more_menu_changelog')}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-help-action="report-issue"
                  className={HELP_ITEM_CLASS}
                  onClick={() => {
                    setHelpMenuOpen(false);
                    setIsMoreMenuOpen(false);
                    window.electronAPI?.openExternal?.(ISSUES_URL);
                  }}
                >
                  <Bug className={HELP_ICON_CLASS} />
                  <span>{translate('more_menu_report_issue')}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-help-action="copy-diagnostics"
                  className={HELP_ITEM_CLASS}
                  onClick={() => {
                    setHelpMenuOpen(false);
                    setIsMoreMenuOpen(false);
                    void copyDiagnosticInfoToClipboard();
                  }}
                >
                  <ClipboardCopy className={HELP_ICON_CLASS} />
                  <span>{translate('about_copy_diagnostics')}</span>
                </button>
                <div role="separator" className="h-px bg-[var(--ct-fill-2)] my-1 mx-1.5" />
                <button
                  type="button"
                  role="menuitem"
                  data-help-action="star"
                  className={HELP_ITEM_CLASS}
                  onClick={() => {
                    setHelpMenuOpen(false);
                    setIsMoreMenuOpen(false);
                    void window.electronAPI?.starRepository?.().catch(console.error);
                  }}
                >
                  <Star className={HELP_ICON_CLASS} />
                  <span>{githubStarLabel('idle')}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-help-action="website"
                  className={HELP_ITEM_CLASS}
                  onClick={() => {
                    setHelpMenuOpen(false);
                    setIsMoreMenuOpen(false);
                    window.electronAPI?.openExternal?.(WEBSITE_URL);
                  }}
                >
                  <Gem className={HELP_ICON_CLASS} />
                  <span>{translate('more_menu_website')}</span>
                </button>
                <div role="separator" className="h-px bg-[var(--ct-fill-2)] my-1 mx-1.5" />
                <button
                  type="button"
                  role="menuitem"
                  data-help-action="pin-tray"
                  className={HELP_ITEM_CLASS}
                  onClick={() => {
                    setHelpMenuOpen(false);
                    setIsMoreMenuOpen(false);
                    window.electronAPI?.showTrayPinTip?.();
                  }}
                >
                  <Pin className={HELP_ICON_CLASS} />
                  <span>{translate('more_menu_pin_tray')}</span>
                </button>
                <div role="separator" className="h-px bg-[var(--ct-fill-2)] my-1 mx-1.5" />
                <button
                  type="button"
                  role="menuitem"
                  data-help-action="check-updates"
                  className={HELP_ITEM_CLASS}
                  onClick={() => {
                    setHelpMenuOpen(false);
                    setIsMoreMenuOpen(false);
                    setShowAboutModal(true);
                    setAboutAutoCheckSeq((n) => n + 1);
                    playCyberBeep();
                  }}
                >
                  <RefreshCw className={HELP_ICON_CLASS} />
                  <span>{translate('more_menu_check_updates')}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-help-action="about"
                  className={HELP_ITEM_CLASS}
                  onClick={() => {
                    setHelpMenuOpen(false);
                    setIsMoreMenuOpen(false);
                    setShowAboutModal(true);
                    playCyberBeep();
                  }}
                >
                  <Info className={HELP_ICON_CLASS} />
                  <span className="flex-1">{translate('more_menu_about')}</span>
                </button>
              </div>,
              document.body
            )}
          </div>

          <div className="w-px h-3.5 bg-[var(--ct-fill-2)] mx-0.5" />

          <button
            type="button"
            onClick={() => {
              hideTooltip();
              if (isPinned) {
                playBlockedSound();
                setIsPinFlashing(true);
                setTimeout(() => setIsPinFlashing(false), 1200);
                return;
              }
              if (isElectron) window.electronAPI!.windowHideToTray();
            }}
            onMouseEnter={(e) => showTooltip(e, translate('tooltip_minimize'))}
            onMouseLeave={hideTooltip}
            aria-label={translate('tooltip_minimize')}
            className="flex items-center justify-center w-7 h-7 hover:bg-[var(--ct-fill-2)] rounded-md transition-colors group cursor-pointer"
          >
            <Shrink className="w-3.5 h-3.5 text-[var(--ct-text-3)] group-hover:text-[var(--ct-text)]" />
          </button>
        </div>
      </header>

      {/* `relative z-10` es obligatorio: la capa de fondo es `absolute`, y un
          elemento posicionado se pinta por encima de los hermanos en flujo
          normal. Sin esto la barra lateral y las migas quedan tapadas. */}
      <div className="relative z-10 flex-1 min-h-0 flex overflow-hidden">
        <FolderTree
          folders={categories}
          activeFolderId={activeCategory}
          density={density}
          onSelect={handleTabClick}
          onContextMenu={handleCategoryContextMenu}
          onCreateFolder={handleCreateFolder}
          onDragStart={handleCategoryDragStart}
          onFolderDrop={handleCategoryDrop}
          onFavoriteDrop={handleFavoriteDrop}
          onFavoriteDragOver={handleFavoriteDragOver}
          onFavoriteDragLeave={handleFavoriteDragLeave}
          onDragEnd={handleCategoryDragEnd}
          draggingFolderId={draggingCategoryId}
          dropFolderId={dragOverCategoryId}
          onDropFolderChange={setDragOverCategoryId}
          showTooltip={showTooltip}
          hideTooltip={hideTooltip}
          collapsed={config.sidebarCollapsed === true}
          onToggleCollapsed={() => {
            hideTooltip();
            playCyberBeep();
            handleUpdateConfigSetting('sidebarCollapsed', config.sidebarCollapsed !== true);
          }}
        />

        <main className="min-w-0 flex-1 min-h-0 flex flex-col">
          <div data-no-dead-zone className="h-11 shrink-0 flex items-center gap-3 px-5 border-b border-[var(--ct-border-elevated-80)] bg-[var(--ct-bg-deep-25)]">
            <nav className="flex items-center gap-1.5 min-w-0 flex-1 overflow-x-auto custom-scrollbar" aria-label={translate('explorer_folder_contents')}>
            <span
              className="hidden md:inline text-[var(--ct-text-5)] font-mono uppercase tracking-wider shrink-0"
              style={{ fontSize: `${density.breadcrumbPx}px` }}
            >
              {translate('explorer_folder_contents')}:
            </span>
            {(activeFolderPath.length > 0
              ? activeFolderPath
              : [{ id: activeCategory, name: activeCategory === 'favorites' ? translate('explorer_favorites') : translate('explorer_all'), color: '', parentId: null, order: 0 }]
            ).map((folder, index, path) => (
              <React.Fragment key={folder.id}>
                {index > 0 && <span className="text-[var(--ct-text-5)]" style={{ fontSize: `${density.breadcrumbPx}px` }}>/</span>}
                <button
                  type="button"
                  onClick={() => handleTabClick(folder.id)}
                  className={`font-ui tracking-wide uppercase truncate max-w-24 sm:max-w-44 cursor-pointer ${
                    index === path.length - 1 ? 'text-[var(--neon-glow-color)]' : 'text-[var(--ct-text-4)] hover:text-[var(--ct-text-strong)]'
                  }`}
                  style={{ fontSize: `${density.breadcrumbPx}px` }}
                >
                  {folder.id === 'all' ? translate('explorer_all') : folder.name}
                </button>
              </React.Fragment>
            ))}
            </nav>

            {/* Búsqueda: comparte barra con las migas de pan, es decir con el
                contenido al que filtra. El foco no dibuja una caja: el borde se
                desvanece, la superficie sube un punto y el acento lo lleva un
                subrayado que se abre desde el centro. */}
            <div className="group relative flex items-center shrink-0 h-8 w-[clamp(150px,24vw,300px)] focus-within:w-[min(220px,42vw)] sm:focus-within:w-[clamp(200px,27vw,340px)] rounded-lg bg-[var(--ct-fill-subtle)] border border-[var(--ct-border-1)] transition-[width,background-color,border-color,box-shadow] duration-300 ease-out hover:border-[var(--ct-border-3)] hover:bg-[var(--ct-fill-soft)] focus-within:border-[var(--ct-border-2)] focus-within:bg-[var(--ct-fill-soft)] ct-glow focus-within:shadow-[inset_0_1px_0_rgba(255,255,255,0.045)]">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--ct-text-4)] pointer-events-none transition-colors duration-200 group-focus-within:text-[var(--neon-glow-color)]" />
              <input
                ref={searchInputRef}
                type="text"
                data-focus-ring="none"
                placeholder={translate('search_placeholder')}
                aria-label={translate('search_placeholder')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  // Esc o la flecha abajo llevan el foco a la rejilla de accesos.
                  if (e.key === 'Escape' || e.key === 'ArrowDown') {
                    const first = document.querySelector<HTMLElement>('[data-shortcut-id][tabindex="0"]');
                    if (first) {
                      e.preventDefault();
                      first.focus();
                    }
                  }
                }}
                className="w-full h-full bg-transparent rounded-lg pl-8 pr-7 text-[11px] font-sans tracking-wide text-[var(--ct-text)] placeholder:text-[var(--ct-text-4)] caret-[var(--neon-glow-color)] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    playCyberBeep();
                    hideTooltip();
                  }}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={(e) => showTooltip(e, translate('clear_search'))}
                  onMouseLeave={hideTooltip}
                  aria-label={translate('clear_search')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 flex h-6 w-6 -mr-1 items-center justify-center rounded text-[var(--ct-text-4)] hover:text-[var(--ct-text)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <span
                aria-hidden
                className="search-underline pointer-events-none absolute -bottom-px left-2 right-2 h-[2px] rounded-full bg-[linear-gradient(90deg,transparent,var(--neon-glow-color)_14%,var(--neon-glow-color)_86%,transparent)] opacity-0 scale-x-0 ct-glow shadow-[0_2px_12px_-2px_var(--neon-glow-color)] transition-all duration-300 ease-out group-focus-within:opacity-100 group-focus-within:scale-x-100"
              />
            </div>

            <TypeFilterMenu
              value={kindFilter}
              counts={kindCounts}
              total={scopedShortcuts.length}
              onChange={(next) => { setKindFilter(next); playCyberBeep(); }}
              showTooltip={showTooltip}
              hideTooltip={hideTooltip}
            />
          </div>

          {recentShortcuts.length > 0 && activeCategory === 'all' && !searchQuery.trim() && (
            <div className="shrink-0 flex items-center gap-2 px-5 py-2 border-b border-[var(--ct-border-elevated-60)] overflow-x-auto">
              <span className="flex items-center gap-1.5 text-[var(--ct-text-4)] shrink-0">
                <History className="w-3.5 h-3.5" />
                <span className="font-ui tracking-wide uppercase" style={{ fontSize: `${density.childChipPx}px` }}>
                  {translate('recent_shortcuts')}
                </span>
              </span>
              {recentShortcuts.map((item: LibraryShortcut) => (
                <button
                  key={`recent-${item.id}`}
                  type="button"
                  onClick={() => handleLaunch(item)}
                  onContextMenu={(e) => handleShortcutContextMenu(e, item)}
                  onMouseEnter={(e) => showTooltip(e, item.name, isStoreAppId(item.path) ? translate('store_app_location') : item.path)}
                  onMouseLeave={hideTooltip}
                  className="flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-md border border-[var(--ct-border-raised)] bg-[var(--ct-bg-deep-40)] hover:border-[var(--neon-glow-border)] hover:bg-[var(--ct-bg-elevated-80-hover)] text-[var(--ct-text-3)] hover:text-[var(--ct-text)] transition-all cursor-pointer shrink-0"
                >
                  <span className="w-5 h-5 rounded bg-[var(--ct-bg-elevated-80)] border border-[var(--ct-border-1)] flex items-center justify-center overflow-hidden shrink-0">
                    {item.iconPath ? (
                      <img src={shortcutIconSrc(item.iconPath)} alt="" className="w-3.5 h-3.5 object-contain" draggable={false} />
                    ) : (
                      <ShortcutGlyph className="w-3 h-3 text-[var(--neon-glow-color)]" />
                    )}
                  </span>
                  <span className="font-ui tracking-wide truncate max-w-28" style={{ fontSize: `${density.childChipPx}px` }}>
                    {item.name}
                  </span>
                </button>
              ))}
            </div>
          )}

          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <ShortcutGrid
              gridScrollRef={gridScrollRef}
              selectionMode={selectionMode}
              lassoRect={lassoRect}
              filteredShortcutsList={filteredShortcutsList}
              searchQuery={searchQuery}
              kindFilter={kindFilter}
              onClearKindFilter={clearKindFilter}
              onClearSearch={clearSearch}
              viewMode={viewMode}
              iconSortOrder={iconSortOrder}
              config={config}
              categories={categories}
              activeCategory={activeCategory}
              folderShortcutCounts={folderShortcutCounts}
              onOpenFolder={stableTabClick}
              onFolderContextMenu={stableCategoryContextMenu}
              onFolderDragStart={stableCategoryDragStart}
              onFolderDragEnd={stableCategoryDragEnd}
              onFolderDrop={stableCategoryDrop}
              draggingFolderId={draggingCategoryId}
              dropFolderId={dragOverCategoryId}
              onDropFolderChange={setDragOverCategoryId}
              onCreateShortcut={stableOpenAddModal}
              selectedIds={selectedIds}
              handleLassoMouseDown={stableLassoMouseDown}
              handleLassoMouseMove={stableLassoMouseMove}
              handleLassoMouseUp={stableLassoMouseUp}
              handleItemSelect={stableItemSelect}
              handleLaunch={stableLaunch}
              handleShortcutContextMenu={stableShortcutContextMenu}
              handleShortcutDragStart={stableShortcutDragStart}
              handleOpenEditModal={stableOpenEditModal}
              handleDeleteShortcut={stableRequestDeleteShortcut}
              showTooltip={showTooltip}
              hideTooltip={hideTooltip}
            />
          </div>
        </main>
      </div>

      <TelemetryBar
        categoriesCount={categories.length - 1}
        shortcutsCount={shortcuts.length}
        totalLaunches={config.totalLaunches || 0}
        systemInfo={systemInfo}
        disks={disks}
        shortcuts={shortcuts}
        taskbarIds={taskbarIds}
        onLaunch={handleLaunch}
        onOpenAdd={handleOpenAddToTaskbar}
        onPinShortcut={pinShortcutToTaskbar}
        onReorderTaskbar={reorderTaskbar}
        onShortcutContextMenu={handleShortcutContextMenu}
        showTooltip={showTooltip}
        hideTooltip={hideTooltip}
      />

      <SettingsPanel
        showSettings={showSettings}
        setShowSettings={setShowSettings}
        settingsTab={settingsTab}
        setSettingsTab={setSettingsTab}
        settingsSaved={settingsSaved}
        config={config}
        monitors={monitors}
        shortcuts={shortcuts}
        tempBgPath={tempBgPath}
        setTempBgPath={setTempBgPath}
        handleChangeLanguage={handleChangeLanguage}
        handleUpdateConfigSetting={handleUpdateConfigSetting}
        handleBrowseBgImage={handleBrowseBgImage}
        handleApplyCustomBg={handleApplyCustomBg}
        handleExportBackup={handleExportBackup}
        handleImportBackup={handleImportBackup}
        onFactoryReset={handleFactoryReset}
        onOpenImportSync={openImportSync}
        playFolderSound={playFolderSound}
        playLaunchSound={playLaunchSound}
        playCyberBeep={playCyberBeep}
        showAlert={showAlert}
        showConfirm={showConfirm}
        saveDataToConfig={saveDataToConfig}
        viewMode={viewMode}
        setViewMode={setViewMode}
        iconSortOrder={iconSortOrder}
        setIconSortOrder={setIconSortOrder}
        handleTogglePin={handleTogglePin}
        onAutoUpdateChange={handleAutoUpdateChange}
        onOpenOnboarding={() => {
          setShowSettings(false);
          setShowOnboarding(true);
        }}
        showTooltip={showTooltip}
        hideTooltip={hideTooltip}
      />

      <ImportSyncModal
        open={showImportSync}
        onClose={closeImportSync}
        categories={categories}
        initialSources={config.importSources || []}
        onApplied={handleImportApplied}
        showTooltip={showTooltip}
        hideTooltip={hideTooltip}
      />

      <OnboardingModal
        open={showOnboarding}
        shortcut={config.shortcut || ''}
        onSelectLanguage={handleChangeLanguage}
        onShortcutChange={(combo) => handleUpdateConfigSetting('shortcut', combo)}
        onFinish={handleFinishOnboarding}
        onImported={refreshListsFromDisk}
        playCyberBeep={playCyberBeep}
      />

      <ProcessMatrixModal
        showProcessMatrixModal={showProcessMatrixModal}
        setShowProcessMatrixModal={setProcessMatrixOpen}
        runningProcesses={runningProcesses}
        setRunningProcesses={setRunningProcesses}
        processSearchQuery={processSearchQuery}
        setProcessSearchQuery={setProcessSearchQuery}
        processSortOrder={processSortOrder}
        setProcessSortOrder={setProcessSortOrder}
        isScanningProcesses={isScanningProcesses}
        handleScanProcesses={handleScanProcesses}
        showConfirm={showConfirm}
        playCyberBeep={playCyberBeep}
        systemInfo={systemInfo}
        showTooltip={showTooltip}
        hideTooltip={hideTooltip}
      />

      <ShortcutFormModal
        shortcutModal={shortcutModal}
        setShortcutModal={setShortcutModal}
        categories={categories}
        formName={formName}
        setFormName={setFormName}
        formPath={formPath}
        setFormPath={setFormPath}
        formArgs={formArgs}
        setFormArgs={setFormArgs}
        formCwd={formCwd}
        setFormCwd={setFormCwd}
        formDelay={formDelay}
        setFormDelay={setFormDelay}
        formCategory={formCategory}
        setFormCategory={setFormCategory}
        formAdmin={formAdmin}
        setFormAdmin={setFormAdmin}
        formHotkey={formHotkey}
        setFormHotkey={setFormHotkey}
        formIconPath={formIconPath}
        setFormIconPath={setFormIconPath}
        formFavorite={formFavorite}
        setFormFavorite={setFormFavorite}
        formPinToTaskbar={formPinToTaskbar}
        setFormPinToTaskbar={setFormPinToTaskbar}
        handleSaveShortcut={handleSaveShortcut}
        handleBrowseFile={handleBrowseFile}
        handleBrowseIcon={handleBrowseIcon}
        handleDeleteShortcut={handleDeleteShortcut}
        showTooltip={showTooltip}
        hideTooltip={hideTooltip}
      />

      <ShelfOverlays
        shortcuts={shortcuts}
        categories={categories}
        playCyberBeep={playCyberBeep}
        showToast={(message: string) => pushToast('success', message)}
        showConfirm={showConfirm}
        saveDataToConfig={saveDataToConfig}
        newCatModal={newCatModal}
        setNewCatModal={setNewCatModal}
        newCatName={newCatName}
        setNewCatName={setNewCatName}
        newCatColor={newCatColor}
        setNewCatColor={setNewCatColor}
        handleAddCategory={handleAddCategory}
        categoryMenu={categoryMenu}
        setCategoryMenu={setCategoryMenu}
        renameCatModal={renameCatModal}
        setRenameCatModal={setRenameCatModal}
        renameCatName={renameCatName}
        setRenameCatName={setRenameCatName}
        handleRenameCategory={handleRenameCategory}
        handleDeleteCategory={handleDeleteCategory}
        handleDeleteShortcut={handleDeleteShortcut}
        getShortcutProcess={getShortcutProcess}
        shortcutMenu={shortcutMenu}
        setShortcutMenu={setShortcutMenu}
        handleLaunch={handleLaunch}
        executeLaunch={executeLaunch}
        handleOpenEditModal={handleOpenEditModal}
        taskbarIds={taskbarIds}
        onToggleTaskbarPin={toggleTaskbarPin}
        confirmModal={confirmModal}
        setConfirmModal={setConfirmModal}
      />

      <TextFieldContextMenu />

      <KeyboardShortcutsModal
        open={showKeyboardShortcuts}
        onClose={closeKeyboardShortcuts}
        globalShortcut={config.shortcut || ''}
        shortcuts={shortcuts}
      />

      <AboutModal
        showAboutModal={showAboutModal}
        setShowAboutModal={setShowAboutModal}
        onUpdateAvailable={openUpdateNotice}
        updateNoticeRef={updateNoticeRef}
        playCyberBeep={playCyberBeep}
        autoCheckSeq={aboutAutoCheckSeq}
        showTooltip={showTooltip}
        hideTooltip={hideTooltip}
      />

      {updateNoticeStatus && updateStage !== hiddenUpdateStage && (
        <UpdateNotice
          key={updateNoticeStatus.release.version}
          status={updateNoticeStatus}
          installed={installedVersion}
          noticeRef={attachUpdateNotice}
          onDismiss={dismissUpdateNotice}
          onSkip={version => {
            try { localStorage.setItem(SKIPPED_UPDATE_KEY, version); }
            catch (error) { console.warn('[Updater] Could not save the skipped version:', error); }
            setSkippedUpdateVersion(version);
            setManualUpdateVersion(null);
            dismissUpdateNotice();
          }}
          onDownload={async version => {
            if (skippedUpdateVersion === version) {
              try { localStorage.removeItem(SKIPPED_UPDATE_KEY); }
              catch (error) { console.warn('[Updater] Could not clear the skipped version:', error); }
              setSkippedUpdateVersion(null);
            }
            setManualUpdateVersion(version);
            await window.electronAPI?.downloadUpdate(version);
          }}
          showTooltip={showTooltip}
          hideTooltip={hideTooltip}
        />
      )}

      {/* Root-Level Global Tooltip */}
      {globalTooltip.visible && (
        <div
          ref={tooltipNodeRef}
          className="fixed bg-[var(--ct-bg-deep)] text-[var(--ct-text-2)] text-[10px] font-mono ct-modal rounded-lg p-2 shadow-[var(--ct-modal-shadow)] z-[999999] pointer-events-none flex flex-col gap-0.5 border w-max text-center"
          style={{
            borderColor: globalTooltip.borderColor,
            left: `${globalTooltip.x}px`,
            top: `${globalTooltip.y}px`,
            // Sin `right` ni `width` el navegador usa shrink-to-fit, y el
            // "espacio disponible" se mide desde `left` hasta el borde derecho:
            // en un control pegado a ese borde quedaban ~30 px y, con
            // `overflow-wrap:anywhere`, el texto se partía a un carácter por
            // línea. `w-max` fija el ancho intrínseco y este tope lo acota.
            maxWidth: 'min(240px, calc(100vw - 16px))',
            transform: globalTooltip.placement === 'bottom'
              ? `translate(calc(-50% + ${globalTooltip.shiftX}px), ${globalTooltip.shiftY}px)`
              : `translate(calc(-50% + ${globalTooltip.shiftX}px), calc(-100% + ${globalTooltip.shiftY}px))`,
          }}
        >
          <div className="font-bold text-[var(--ct-text)] uppercase tracking-wider leading-snug [overflow-wrap:anywhere]">{globalTooltip.text}</div>
          {globalTooltip.subText && (
            <div className="text-[var(--ct-text-3)] text-[9px] leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]">
              {withPathBreaks(globalTooltip.subText)}
            </div>
          )}
        </div>
      )}

    </div>
  );
}
