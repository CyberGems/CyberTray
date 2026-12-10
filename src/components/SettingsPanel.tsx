import React, { useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertTriangle, Archive, Download, Eye, FileJson, FolderOpen, Globe,
  HardDrive, Keyboard, LayoutGrid,
  Lock, Monitor, MousePointer2, Palette, Pin, Power, Radar, RefreshCw, RotateCcw, Settings, Shield, Sparkles, Store, Terminal,
  Timer, Trash2, Upload, Volume2, X,
} from 'lucide-react';
import { getLocale, translate } from '../locales';
import { LANGUAGE_OPTIONS } from '../shared/languages';
import { isElectron, getDefaultCategories, type CyberFolder, type LibraryShortcut } from '../lib/appUtils';
import type { CyberTrayConfig } from '../lib/configDefaults';
import type { MonitorInfo } from '../lib/systemInfo';
import {
  DEFAULT_WATCHER_PROMPT_SECONDS,
  WATCHER_MAX_PROMPT_SECONDS,
  WATCHER_MIN_PROMPT_SECONDS,
} from '../lib/desktopWatcher';
import HotkeyInput from './HotkeyInput';
import { hashPin, verifyPin } from '../lib/pin';
import {
  ActionRow,
  BadgeIcon,
  SectionHead,
  ToggleCard,
} from './SettingsPrimitives';
import SettingsAppearanceTab from './SettingsAppearanceTab';
import { useModalAccessibility } from '../lib/useModalAccessibility';
import Toggle from './Toggle';
import BackupPanel from './BackupPanel';

export type SettingsTab = 'general' | 'appearance' | 'shortcuts' | 'backups';

export interface SettingsPanelProps {
  showSettings: boolean;
  setShowSettings: (v: boolean) => void;
  settingsTab: SettingsTab;
  setSettingsTab: (v: SettingsTab) => void;
  settingsSaved: boolean;
  config: CyberTrayConfig;
  monitors: MonitorInfo[];
  shortcuts: LibraryShortcut[];
  tempBgPath: string;
  setTempBgPath: (v: string) => void;
  handleChangeLanguage: (lang: string) => void;
  handleUpdateConfigSetting: (keyOrUpdates: string | Record<string, unknown>, value?: unknown) => void | Promise<void>;
  handleBrowseBgImage: () => void;
  handleApplyCustomBg: () => void;
  handleExportBackup: () => void;
  handleImportBackup: () => void;
  onFactoryReset: () => void;
  onOpenImportSync: () => void;
  onOpenOnboarding: () => void;
  playFolderSound: () => void;
  playLaunchSound: () => void;
  playCyberBeep: () => void;
  playPinBlockSound: () => void;
  showAlert: (title: string, message: string, onConfirm?: () => void) => void;
  showConfirm: (title: string, message: string, onConfirm: () => void, danger?: boolean) => void;
  saveDataToConfig: (nextShortcuts: LibraryShortcut[], nextCategories: CyberFolder[]) => Promise<void> | void;
  showChangePinForm: boolean;
  setShowChangePinForm: (v: boolean) => void;
  currentPinInput: string;
  setCurrentPinInput: (v: string) => void;
  newPinInput: string;
  setNewPinInput: (v: string) => void;
  confirmPinInput: string;
  setConfirmPinInput: (v: string) => void;
  changePinError: string;
  setChangePinError: (v: string) => void;
  changePinSuccess: boolean;
  setChangePinSuccess: (v: boolean) => void;
  showDisablePinPrompt: boolean;
  setShowDisablePinPrompt: (v: boolean) => void;
  disablePinInput: string;
  setDisablePinInput: (v: string) => void;
  disablePinError: string;
  setDisablePinError: (v: string) => void;
  showEnablePinPrompt: boolean;
  setShowEnablePinPrompt: (v: boolean) => void;
  enablePinInput: string;
  setEnablePinInput: (v: string) => void;
  enableConfirmPinInput: string;
  setEnableConfirmPinInput: (v: string) => void;
  enablePinError: string;
  setEnablePinError: (v: string) => void;
  viewMode: 'grid' | 'list';
  setViewMode: (v: 'grid' | 'list') => void;
  iconSortOrder: 'alpha' | 'recent' | 'added';
  setIconSortOrder: (v: 'alpha' | 'recent' | 'added') => void;
  handleTogglePin: () => void | Promise<void>;
  onAutoUpdateChange: (enabled: boolean) => void;
}

export default function SettingsPanel({
  showSettings,
  setShowSettings,
  settingsTab,
  setSettingsTab,
  settingsSaved,
  config,
  monitors,
  shortcuts,
  tempBgPath,
  setTempBgPath,
  handleChangeLanguage,
  handleUpdateConfigSetting,
  handleBrowseBgImage,
  handleApplyCustomBg,
  handleExportBackup,
  handleImportBackup,
  onFactoryReset,
  onOpenImportSync,
  onOpenOnboarding,
  playFolderSound,
  playLaunchSound,
  playCyberBeep,
  playPinBlockSound,
  showAlert,
  showConfirm,
  saveDataToConfig,
  showChangePinForm,
  setShowChangePinForm,
  currentPinInput,
  setCurrentPinInput,
  newPinInput,
  setNewPinInput,
  confirmPinInput,
  setConfirmPinInput,
  changePinError,
  setChangePinError,
  changePinSuccess,
  setChangePinSuccess,
  showDisablePinPrompt,
  setShowDisablePinPrompt,
  disablePinInput,
  setDisablePinInput,
  disablePinError,
  setDisablePinError,
  showEnablePinPrompt,
  setShowEnablePinPrompt,
  enablePinInput,
  setEnablePinInput,
  enableConfirmPinInput,
  setEnableConfirmPinInput,
  enablePinError,
  setEnablePinError,
  viewMode,
  setViewMode,
  iconSortOrder,
  setIconSortOrder,
  handleTogglePin,
  onAutoUpdateChange,
}: SettingsPanelProps) {
  const [supportsUpdateNotifications, setSupportsUpdateNotifications] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    if (isElectron) void window.electronAPI?.getAppVersions?.().then(versions => {
      if (active) setSupportsUpdateNotifications(!versions.portable);
    }).catch(() => {});
    return () => { active = false; };
  }, []);
  const hotspotDelayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settingsPanelRef = useRef<HTMLDivElement>(null);

  useModalAccessibility(settingsPanelRef, showSettings, () => setShowSettings(false));

  React.useEffect(() => () => {
    if (hotspotDelayTimerRef.current) clearTimeout(hotspotDelayTimerRef.current);
  }, []);

  return (
    <>
{/* ── MODAL: PANEL DE CONFIGURACIÓN NEURAL ── */}
      <AnimatePresence>
        {showSettings && (
          <>
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowSettings(false)}
              className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
            />
            <motion.div
              ref={settingsPanelRef}
              role="dialog"
              aria-modal="true"
              aria-label={translate('settings_title')}
              initial={{ x: '100%', opacity: 0.9 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: '100%', opacity: 0.9 }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="fixed right-0 top-0 bottom-0 w-[700px] max-w-[100vw] z-50 bg-[#070b13]/95 backdrop-blur-2xl border-l border-[var(--neon-glow-border)] shadow-2xl flex flex-col select-none overflow-hidden font-sans"
            >
              {/* Cabecera: mismo patrón que CyberLauncher */}
              <div className="px-6 py-4 border-b border-[var(--neon-glow-border)] flex items-center justify-between shrink-0">
                <div className="flex items-center gap-3">
                  <Settings className="w-5 h-5 text-[var(--neon-glow-color)]" />
                  <h2 className="text-sm font-cyber font-bold text-white tracking-widest text-left">{translate('settings_title')}</h2>
                </div>
                <button
                  onClick={() => setShowSettings(false)}
                  aria-label={translate('close_btn')}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors focus:outline-none cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex flex-1 min-h-0">
                {/* Raíl de pestañas */}
                <div className="w-48 border-r border-white/5 bg-black/20 flex flex-col py-3 shrink-0 select-none">
                  <div className="flex flex-col flex-1 min-h-0 overflow-y-auto custom-scrollbar">

                    {([
                      ['general', translate('tab_general'), Keyboard],
                      ['appearance', translate('tab_appearance'), Palette],
                      ['shortcuts', translate('tab_shortcuts'), HardDrive],
                      ['backups', translate('tab_backups'), Archive],
                    ] as const).map(([id, label, IconComponent]) => (
                      <button
                        key={id}
                        onClick={() => { setSettingsTab(id); playFolderSound(); }}
                        aria-current={settingsTab === id ? 'page' : undefined}
                        className={`flex items-center gap-2.5 px-4 py-3.5 text-[11px] font-cyber font-bold transition-all text-left border-l-2 shrink-0 group cursor-pointer ${
                          settingsTab === id
                            ? 'border-[var(--neon-glow-color)] text-[var(--neon-glow-color)] bg-[var(--neon-glow-color-raw)]/10'
                            : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-white/[0.01]'
                        }`}
                      >
                        <IconComponent className={`w-4 h-4 shrink-0 transition-colors ${settingsTab === id ? 'text-[var(--neon-glow-color)]' : 'text-slate-500 group-hover:text-slate-300'}`} />
                        <span>{label.toUpperCase()}</span>
                      </button>
                    ))}
                  </div>

                  <div className="mt-auto pt-3 px-3 shrink-0 border-t border-white/5 space-y-2">
                    {/* Auto-save indicator */}
                  <AnimatePresence>
                    {settingsSaved && (
                      <motion.div
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.2 }}
                        className="flex items-center justify-center gap-1.5 py-1.5 text-[10px] font-cyber font-bold tracking-widest text-emerald-400"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]" />
                        {translate('settings_saved')}
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <button
                    onClick={() => { setShowSettings(false); playCyberBeep(); }}
                    className="w-full py-2.5 rounded-xl text-[11px] font-cyber font-bold tracking-widest text-slate-400 hover:text-slate-200 bg-black/30 hover:bg-white/[0.04] border border-white/10 hover:border-white/15 transition-all inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>{translate('close_btn').toUpperCase()}</span>
                    <kbd className="text-[9px] font-mono font-bold leading-none px-1.5 py-1 rounded border border-white/10 bg-white/5 text-slate-400">Esc</kbd>
                  </button>
                </div>
              </div>

              {/* Contenido de la pestaña */}
              <div className="p-6 custom-scrollbar flex-1 text-slate-300 text-left overflow-y-auto space-y-8">
                
                {/* 1. GENERAL SYSTEM SETTINGS */}
                {settingsTab === 'general' && (
                  <div className="space-y-8 text-xs">
                    
                    {/* Idioma */}
                    <div className="bg-black/40 p-4 rounded-xl border border-white/5">
                      <SectionHead icon={Globe} title={translate('general_language')} desc={translate('general_language_desc')} />
                      <div className="flex flex-wrap gap-2">
                        {LANGUAGE_OPTIONS.map((option) => {
                          const active = getLocale() === option.value;
                          return (
                            <button
                              key={option.value}
                              onClick={() => handleChangeLanguage(option.value)}
                              aria-pressed={active}
                              className={`px-4 py-1.5 border rounded-lg transition-all text-xs font-cyber font-bold uppercase cursor-pointer ${active ? 'border-[var(--neon-glow-color)] text-[var(--neon-glow-color)] bg-[var(--neon-glow-color-raw)]/10' : 'border-slate-800 text-slate-400 hover:border-slate-700'}`}
                            >
                              {option.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Monitor de Despliegue */}
                    <div className="bg-black/40 p-4 rounded-xl border border-white/5">
                      <SectionHead icon={Monitor} title={translate('general_monitor')} desc={translate('general_monitor_desc')} />
                      
                      <div className="space-y-1.5">
                        <button
                          onClick={() => isElectron && window.electronAPI!.setMonitor('follow-cursor')}
                          className={`w-full py-2 px-4 border rounded-lg text-left text-xs font-mono flex items-center justify-between cursor-pointer ${config.monitorId === 'follow-cursor' ? 'border-[var(--neon-glow-color)] text-white bg-slate-900' : 'border-slate-900 text-slate-400 hover:border-slate-800'}`}
                        >
                          <span>{translate('general_monitor_follow')}</span>
                          <span className="text-[8.5px] font-cyber bg-cyan-500/10 text-cyan-400 px-1 py-0.2 rounded">{translate('general_monitor_follow_tag')}</span>
                        </button>
                        {monitors.length === 0 ? (
                          <span className="text-slate-600 text-xs italic">{translate('general_monitor_loading')}</span>
                        ) : (
                          monitors.map((mon) => (
                            <button
                              key={mon.id}
                              onClick={() => isElectron && window.electronAPI!.setMonitor(mon.id)}
                              className={`w-full py-2 px-4 border rounded-lg text-left text-xs font-mono flex items-center justify-between cursor-pointer ${config.monitorId === mon.id || (mon.isPrimary && !config.monitorId) ? 'border-[var(--neon-glow-color)] text-white bg-slate-900' : 'border-slate-900 text-slate-400 hover:border-slate-800'}`}
                            >
                              <span>{mon.label}</span>
                              {mon.isPrimary && <span className="text-[8.5px] font-cyber bg-cyan-500/10 text-cyan-400 px-1 py-0.2 rounded">{translate('general_monitor_primary')}</span>}
                            </button>
                          ))
                        )}
                      </div>
                    </div>

                    {/* Atajo de Activación Global */}
                    <div className="bg-black/40 p-4 rounded-xl border border-white/5">
                      <SectionHead icon={Keyboard} title={translate('general_shortcut')} desc={translate('general_shortcut_desc')} />
                      
                      <HotkeyInput
                        value={config.shortcut || ''}
                        label={translate('general_shortcut')}
                        onChange={(combo) => handleUpdateConfigSetting('shortcut', combo)}
                        playBeep={playCyberBeep}
                      />
                    </div>

                    {/* Introducción de primer inicio */}
                    <ActionRow
                      icon={Sparkles}
                      tone="slate"
                      title={translate('onboarding_replay')}
                      desc={translate('onboarding_replay_desc')}
                    >
                      <button
                        onClick={onOpenOnboarding}
                        className="flex items-center gap-2 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-slate-200 rounded-lg transition-colors text-sm font-medium border border-slate-800 shrink-0 cursor-pointer"
                      >
                        <Sparkles className="w-4 h-4" />
                        {translate('onboarding_replay_btn')}
                      </button>
                    </ActionRow>

                    {/* Toggles Rápidos */}
                    <div className="space-y-2">
                      <ToggleCard
                        icon={Eye}
                        tone="cyan"
                        title={translate('general_hide_on_blur')}
                        desc={translate('general_hide_on_blur_desc')}
                        on={!!config.hideOnBlur}
                        onClick={() => {
                          const next = !config.hideOnBlur;
                          handleUpdateConfigSetting('hideOnBlur', next);
                          if (isElectron) window.electronAPI!.setHideOnBlur(next);
                        }}
                      >
                        {!!config.alwaysOnTop && (
                          <p className="text-[10px] text-amber-400/90 font-mono tracking-wide">
                            {translate('general_hide_on_blur_pinned_note')}
                          </p>
                        )}
                      </ToggleCard>
                      <ToggleCard
                        icon={Pin}
                        tone="purple"
                        title={translate('general_always_on_top')}
                        desc={translate('general_always_on_top_desc')}
                        on={!!config.alwaysOnTop}
                        onClick={() => {
                          void handleTogglePin();
                        }}
                      />
                      <ToggleCard
                        icon={MousePointer2}
                        tone="amber"
                        title={translate('general_hide_on_dead_zone')}
                        desc={translate('general_hide_on_dead_zone_desc')}
                        on={!!config.hideOnDeadZoneClick}
                        onClick={() => {
                          handleUpdateConfigSetting('hideOnDeadZoneClick', !config.hideOnDeadZoneClick);
                        }}
                      />
                      <ToggleCard
                        icon={Monitor}
                        tone="slate"
                        title={translate('general_show_taskbar')}
                        desc={translate('general_show_taskbar_desc')}
                        on={!!config.showTaskbarIcon}
                        onClick={() => {
                          const next = !config.showTaskbarIcon;
                          handleUpdateConfigSetting('showTaskbarIcon', next);
                          if (isElectron) window.electronAPI!.setShowTaskbarIcon(next);
                        }}
                      />
                      <ToggleCard
                        icon={Power}
                        tone="blue"
                        title={translate('sys_startup')}
                        desc={translate('sys_startup_desc')}
                        on={!!config.autoLaunch}
                        onClick={() => {
                          const next = !config.autoLaunch;
                          handleUpdateConfigSetting('autoLaunch', next);
                          if (isElectron) window.electronAPI!.setAutoLaunch(next);
                        }}
                      />
                    </div>

                    {supportsUpdateNotifications && (
                      <ToggleCard
                        icon={RefreshCw}
                        tone="cyan"
                        title={translate('about_auto_updates')}
                        desc={translate('about_auto_updates_desc')}
                        on={config.autoUpdate !== false}
                        onClick={() => onAutoUpdateChange(config.autoUpdate === false)}
                      />
                    )}

                    {/* Vigilante de escritorio */}
                    <div className="space-y-2">
                      <ToggleCard
                        icon={Radar}
                        tone="cyan"
                        title={translate('watcher_title')}
                        desc={translate('watcher_desc')}
                        on={!!config.watcherEnabled}
                        onClick={() => handleUpdateConfigSetting('watcherEnabled', !config.watcherEnabled)}
                      />
                      {!!config.watcherEnabled && (
                        <div className="ml-3 pl-3 border-l border-slate-800 space-y-2">
                          <ToggleCard
                            icon={Monitor}
                            tone="slate"
                            title={translate('watcher_desktop')}
                            desc={translate('watcher_desktop_desc')}
                            on={config.watcherWatchDesktop !== false}
                            onClick={() => handleUpdateConfigSetting('watcherWatchDesktop', config.watcherWatchDesktop === false)}
                          />
                          <ToggleCard
                            icon={LayoutGrid}
                            tone="slate"
                            title={translate('watcher_start_menu')}
                            desc={translate('watcher_start_menu_desc')}
                            on={config.watcherWatchStartMenu !== false}
                            onClick={() => handleUpdateConfigSetting('watcherWatchStartMenu', config.watcherWatchStartMenu === false)}
                          />
                          <ToggleCard
                            icon={Store}
                            tone="slate"
                            title={translate('watcher_store')}
                            desc={translate('watcher_store_desc')}
                            on={config.watcherWatchStore !== false}
                            onClick={() => handleUpdateConfigSetting('watcherWatchStore', config.watcherWatchStore === false)}
                          />
                          <div className="flex items-center gap-3 px-3 py-2.5 rounded-xl border border-slate-800 bg-slate-900/40">
                            <Timer className="w-4 h-4 text-slate-400 shrink-0" />
                            <div className="min-w-0 flex-1">
                              <p className="text-sm text-slate-200">{translate('watcher_prompt_seconds')}</p>
                              <p className="text-[11px] text-slate-500">{translate('watcher_prompt_seconds_desc')}</p>
                            </div>
                            <input
                              type="range"
                              min={WATCHER_MIN_PROMPT_SECONDS}
                              max={WATCHER_MAX_PROMPT_SECONDS}
                              step={1}
                              value={config.watcherPromptSeconds ?? DEFAULT_WATCHER_PROMPT_SECONDS}
                              onChange={(e) => handleUpdateConfigSetting('watcherPromptSeconds', parseInt(e.target.value, 10))}
                              className="w-24 accent-cyan-400 h-1 bg-slate-800 rounded-full cursor-pointer shrink-0"
                              aria-label={translate('watcher_prompt_seconds')}
                            />
                            <span className="w-8 text-right text-xs font-mono text-cyan-300 shrink-0">
                              {config.watcherPromptSeconds ?? DEFAULT_WATCHER_PROMPT_SECONDS}s
                            </span>
                          </div>
                          <p className="px-1 text-[11px] text-slate-500 leading-relaxed">
                            {translate('watcher_restart_note')}
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Hotspot Corners */}
                    <div className="space-y-4">
                      <label className="text-xs font-cyber font-bold text-slate-400 tracking-widest drop-shadow-sm flex items-center gap-2">
                        <MousePointer2 className="w-4 h-4 text-[var(--neon-glow-color)]" />
                        {translate('general_hotspots')}
                      </label>

                      <div className="flex flex-col gap-4 bg-black/40 p-4 rounded-xl border border-white/5">
                        <div className="flex flex-col md:flex-row gap-6 items-center">
                          <div className="relative w-48 h-32 bg-black/40 border-2 border-white/10 rounded-lg overflow-hidden shrink-0 flex items-center justify-center">
                            <Monitor className="absolute text-slate-700 w-16 h-16 opacity-50" />
                            {(['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const).map((corner) => {
                              const isActive = config.hotspotCorners?.includes(corner) || false;
                              return (
                                <button
                                  key={corner}
                                  type="button"
                                  onClick={() => {
                                    const current = config.hotspotCorners || [];
                                    const next = isActive
                                      ? current.filter((c: string) => c !== corner)
                                      : [...current, corner];
                                    handleUpdateConfigSetting('hotspotCorners', next);
                                    if (isElectron) window.electronAPI!.setHotspots(next, config.hotspotDelay || 300);
                                  }}
                                  className={`absolute w-10 h-10 flex items-center justify-center transition-all focus:outline-none cursor-pointer ${
                                    isActive
                                      ? 'bg-[var(--neon-glow-color-raw)]/30 border-[var(--neon-glow-color)] shadow-[0_0_15px_rgba(34,211,238,0.5)] z-10'
                                      : 'bg-white/5 border-white/20 hover:bg-white/10'
                                  } ${
                                    corner === 'top-left' ? 'top-0 left-0 rounded-br-2xl border-b border-r' :
                                    corner === 'top-right' ? 'top-0 right-0 rounded-bl-2xl border-b border-l' :
                                    corner === 'bottom-left' ? 'bottom-0 left-0 rounded-tr-2xl border-t border-r' :
                                    'bottom-0 right-0 rounded-tl-2xl border-t border-l'
                                  }`}
                                  aria-pressed={isActive}
                                  aria-label={corner}
                                >
                                  <div className={`w-2.5 h-2.5 rounded-full ${
                                    isActive
                                      ? 'bg-[var(--neon-glow-color)] shadow-[0_0_8px_var(--neon-glow-color)]'
                                      : 'bg-slate-500'
                                  }`} />
                                </button>
                              );
                            })}
                          </div>

                          <div className="flex-1 space-y-4 w-full">
                            <div>
                              <h4 className="text-sm font-medium text-slate-200 mb-1">{translate('general_hotspots_corners')}</h4>
                              <p className="text-xs text-slate-500 leading-relaxed">{translate('general_hotspots_corners_desc')}</p>
                            </div>

                            <div className="space-y-2 pt-2 border-t border-white/5">
                              <div className="flex justify-between items-center">
                                <span className="text-sm font-medium text-slate-300">{translate('general_hotspots_delay')}</span>
                                <span className="text-xs font-mono text-[var(--neon-glow-color)] bg-[var(--neon-glow-color-raw)]/10 px-2 py-0.5 rounded border border-[var(--neon-glow-border)]">
                                  {config.hotspotDelay ?? 300}ms
                                </span>
                              </div>
                              <input
                                type="range"
                                min="0"
                                max="1000"
                                step="50"
                                value={config.hotspotDelay ?? 300}
                                onChange={(e) => {
                                  const val = parseInt(e.target.value, 10);
                                  handleUpdateConfigSetting('hotspotDelay', val);
                                  // El IPC reinicia el polling: se difiere para no
                                  // hacerlo en cada tick del deslizador.
                                  if (hotspotDelayTimerRef.current) clearTimeout(hotspotDelayTimerRef.current);
                                  hotspotDelayTimerRef.current = setTimeout(() => {
                                    hotspotDelayTimerRef.current = null;
                                    if (isElectron) {
                                      window.electronAPI!.setHotspots(config.hotspotCorners || [], val);
                                    }
                                  }, 300);
                                }}
                                className="w-full accent-[var(--neon-glow-color)] h-1 bg-white/10 rounded-full appearance-none outline-none [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:bg-[var(--neon-glow-color)] [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:shadow-[0_0_10px_rgba(34,211,238,0.5)] cursor-pointer mt-3"
                              />
                              <p className="text-[10px] text-slate-500 text-right mt-1">{translate('general_hotspots_delay_desc')}</p>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Sonidos del Sistema */}
                    <ToggleCard
                      icon={Volume2}
                      tone="emerald"
                      title={translate('settings_sound_launch_enable')}
                      desc={translate('settings_sound_launch_enable_desc')}
                      on={config.soundEnabled !== false}
                      onClick={() => handleUpdateConfigSetting('soundEnabled', config.soundEnabled !== false ? false : true)}
                    >
                      {config.soundEnabled !== false && (
                        <div className="border-t border-white/5 pt-3 space-y-2">
                          <h5 className="font-cyber font-bold text-white text-xs tracking-wider">{translate('settings_sound_launch_path')}</h5>
                          <p className="text-xs text-slate-500">{translate('settings_sound_launch_path_desc')}</p>
                          <div className="flex flex-nowrap items-center gap-2 min-w-0">
                            <input
                              type="text"
                              readOnly
                              value={config.soundPath ? config.soundPath : translate('settings_sound_default_label')}
                              className="flex-1 min-w-0 bg-slate-950 border border-slate-900 text-slate-300 font-mono text-[10px] rounded-lg px-3 py-1.5 focus:outline-none truncate"
                            />
                            <button
                              type="button"
                              onClick={playLaunchSound}
                              className="shrink-0 whitespace-nowrap px-3 py-1.5 bg-white/5 hover:bg-white/10 border border-white/10 hover:border-[var(--neon-glow-border)] text-[var(--neon-glow-color)] rounded-lg text-[10px] font-bold transition-all cursor-pointer uppercase font-cyber flex items-center gap-1.5"
                            >
                              <Volume2 className="w-3 h-3" />
                              {translate('settings_sound_launch_preview')}
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (isElectron) {
                                  const path = await window.electronAPI!.selectAudio();
                                  if (path) {
                                    handleUpdateConfigSetting('soundPath', path);
                                    playFolderSound();
                                  }
                                }
                              }}
                              className="shrink-0 whitespace-nowrap px-3 py-1.5 bg-white/5 hover:bg-white/10 border border-white/10 text-white rounded-lg text-[10px] font-bold transition-all cursor-pointer uppercase font-cyber"
                            >
                              {translate('settings_sound_launch_browse')}
                            </button>
                            {config.soundPath && (
                              <button
                                type="button"
                                onClick={() => {
                                  handleUpdateConfigSetting('soundPath', '');
                                  playFolderSound();
                                }}
                                className="shrink-0 whitespace-nowrap px-3 py-1.5 bg-red-950/20 hover:bg-red-950/40 border border-red-900/50 hover:border-red-800/80 text-red-400 hover:text-red-300 rounded-lg text-[10px] font-bold transition-all cursor-pointer uppercase font-cyber"
                              >
                                {translate('settings_sound_launch_reset')}
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </ToggleCard>

                    {/* Cyber-Vault Security Options */}
                    <div className="bg-black/40 p-4 rounded-xl border border-white/5 space-y-4">
                      <SectionHead icon={Shield} title={translate('vault_settings_title')} />

                      {/* Enable PIN lock */}
                      <div className="flex items-start gap-3">
                        <BadgeIcon icon={Lock} tone="purple" />
                        <div className="min-w-0 flex-1">
                          <h5 className="text-sm font-medium text-slate-200 leading-tight mb-0.5">{translate('vault_settings_pin_enable')}</h5>
                          <p className="text-xs text-slate-500 leading-snug">{translate('vault_settings_pin_enable_desc')}</p>
                        </div>
                        <Toggle
                          on={!!config.vaultPinEnabled}
                          onClick={async () => {
                            if (config.vaultPinEnabled) {
                              setShowDisablePinPrompt(true);
                              setDisablePinInput('');
                              setDisablePinError('');
                              playCyberBeep();
                            } else {
                              setShowEnablePinPrompt(true);
                              setEnablePinInput('');
                              setEnableConfirmPinInput('');
                              setEnablePinError('');
                              playCyberBeep();
                            }
                          }}
                          colorClass="bg-purple-500"
                          ringClass="focus-visible:ring-purple-500/50"
                          ariaLabel={translate('vault_settings_pin_enable')}
                          className="mt-0.5"
                        />
                      </div>

                      {/* Confirmación para desactivar PIN */}
                      {showDisablePinPrompt && (
                        <div className="bg-slate-950/80 border border-slate-900 rounded-lg p-3 space-y-3 max-w-sm">
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-[10px] text-red-400 font-cyber font-bold">{translate('vault_current_pin')}:</span>
                            <input
                              type="password"
                              maxLength={4}
                              pattern="\d*"
                              value={disablePinInput}
                              onChange={async (e) => {
                                const val = e.target.value.replace(/\D/g, '').substring(0, 4);
                                setDisablePinInput(val);
                                if (val.length === 4) {
                                  const isValid = await verifyPin(
                                    val,
                                    config.vaultPinHash,
                                    config.vaultPinSalt
                                  );
                                  if (isValid) {
                                    await handleUpdateConfigSetting('vaultPinEnabled', false);
                                    setShowDisablePinPrompt(false);
                                    playFolderSound();
                                  } else {
                                    setDisablePinError(translate('vault_pin_wrong_current'));
                                    playPinBlockSound();
                                    setDisablePinInput('');
                                  }
                                }
                              }}
                              placeholder="••••"
                              className="bg-slate-900 border border-slate-800 text-purple-400 font-cyber font-bold text-center tracking-widest rounded px-2 py-1 focus:outline-none w-20 text-xs"
                              autoFocus
                            />
                          </div>
                          {disablePinError && (
                            <div className="text-[9.5px] text-red-500 font-mono text-center font-bold tracking-wide uppercase">
                              {disablePinError}
                            </div>
                          )}
                          <div className="flex justify-end pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setShowDisablePinPrompt(false);
                                playCyberBeep();
                              }}
                              className="py-1 px-3 bg-white/5 hover:bg-white/10 border border-white/10 text-slate-400 hover:text-white text-[10px] font-cyber font-bold tracking-wider rounded transition-all cursor-pointer"
                            >
                              {translate('vault_btn_cancel')}
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Configuración de PIN al activar */}
                      {showEnablePinPrompt && (
                        <div className="bg-slate-950/80 border border-slate-900 rounded-lg p-3 space-y-3 max-w-sm">
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-[10px] text-slate-400 font-cyber font-bold">{translate('vault_new_pin')}:</span>
                            <input
                              type="password"
                              maxLength={4}
                              pattern="\d*"
                              value={enablePinInput}
                              onChange={(e) => setEnablePinInput(e.target.value.replace(/\D/g, '').substring(0, 4))}
                              placeholder="••••"
                              className="bg-slate-900 border border-slate-800 text-purple-400 font-cyber font-bold text-center tracking-widest rounded px-2 py-1 focus:outline-none w-20 text-xs"
                              autoFocus
                            />
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-[10px] text-slate-400 font-cyber font-bold">{translate('vault_confirm_pin')}:</span>
                            <input
                              type="password"
                              maxLength={4}
                              pattern="\d*"
                              value={enableConfirmPinInput}
                              onChange={(e) => setEnableConfirmPinInput(e.target.value.replace(/\D/g, '').substring(0, 4))}
                              placeholder="••••"
                              className="bg-slate-900 border border-slate-800 text-purple-400 font-cyber font-bold text-center tracking-widest rounded px-2 py-1 focus:outline-none w-20 text-xs"
                            />
                          </div>

                          {enablePinError && (
                            <div className="text-[9.5px] text-red-500 font-mono text-center font-bold tracking-wide uppercase">
                              {enablePinError}
                            </div>
                          )}

                          <div className="flex justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setShowEnablePinPrompt(false);
                                playCyberBeep();
                              }}
                              className="py-1 px-3 bg-white/5 hover:bg-white/10 border border-white/10 text-slate-400 hover:text-white text-[10px] font-cyber font-bold tracking-wider rounded transition-all cursor-pointer"
                            >
                              {translate('vault_btn_cancel')}
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (enablePinInput.length !== 4) {
                                  setEnablePinError(translate('vault_pin_digits_error'));
                                  playPinBlockSound();
                                  return;
                                }
                                if (enablePinInput !== enableConfirmPinInput) {
                                  setEnablePinError(translate('vault_pin_mismatch'));
                                  playPinBlockSound();
                                  return;
                                }
                                const derived = await hashPin(enablePinInput);
                                await handleUpdateConfigSetting({
                                  vaultPinHash: derived.hash,
                                  vaultPinSalt: derived.salt,
                                });
                                await handleUpdateConfigSetting('vaultPinEnabled', true);
                                setEnablePinError('');
                                setShowEnablePinPrompt(false);
                                playFolderSound();
                              }}
                              className="py-1 px-3 bg-purple-600 border border-purple-500 hover:bg-purple-500 text-white text-[10px] font-cyber font-bold tracking-wider rounded transition-all cursor-pointer shadow-[0_0_10px_rgba(168,85,247,0.3)] hover:shadow-[0_0_12px_rgba(168,85,247,0.5)]"
                            >
                              {translate('vault_btn_save')}
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Set PIN Code */}
                      {config.vaultPinEnabled && (
                        <div className="border-t border-slate-900 pt-3 space-y-2">
                          <h5 className="font-cyber font-bold text-white text-xs tracking-wider">{translate('vault_settings_pin_code')}</h5>
                          <p className="text-xs text-slate-500 mt-0.5">{translate('vault_settings_pin_code_desc')}</p>
                          
                          {!showChangePinForm ? (
                            <button
                              onClick={() => {
                                setShowChangePinForm(true);
                                setCurrentPinInput('');
                                setNewPinInput('');
                                setConfirmPinInput('');
                                setChangePinError('');
                                setChangePinSuccess(false);
                                playCyberBeep();
                              }}
                              className="py-1.5 px-4 bg-purple-950/20 border border-purple-500/30 hover:border-purple-500/60 text-purple-400 hover:text-purple-300 text-xs font-cyber font-bold tracking-wider rounded-lg transition-all cursor-pointer"
                            >
                              {translate('vault_change_pin_btn')}
                            </button>
                          ) : (
                            <div className="bg-slate-950/80 border border-slate-900 rounded-lg p-3 space-y-3 max-w-sm">
                              <div className="flex items-center justify-between gap-4">
                                <span className="text-[10px] text-slate-400 font-cyber font-bold">{translate('vault_current_pin')}:</span>
                                <input
                                  type="password"
                                  maxLength={4}
                                  pattern="\d*"
                                  value={currentPinInput}
                                  onChange={(e) => setCurrentPinInput(e.target.value.replace(/\D/g, '').substring(0, 4))}
                                  placeholder="••••"
                                  className="bg-slate-900 border border-slate-800 text-purple-400 font-cyber font-bold text-center tracking-widest rounded px-2 py-1 focus:outline-none w-20 text-xs"
                                />
                              </div>
                              <div className="flex items-center justify-between gap-4">
                                <span className="text-[10px] text-slate-400 font-cyber font-bold">{translate('vault_new_pin')}:</span>
                                <input
                                  type="password"
                                  maxLength={4}
                                  pattern="\d*"
                                  value={newPinInput}
                                  onChange={(e) => setNewPinInput(e.target.value.replace(/\D/g, '').substring(0, 4))}
                                  placeholder="••••"
                                  className="bg-slate-900 border border-slate-800 text-purple-400 font-cyber font-bold text-center tracking-widest rounded px-2 py-1 focus:outline-none w-20 text-xs"
                                />
                              </div>
                              <div className="flex items-center justify-between gap-4">
                                <span className="text-[10px] text-slate-400 font-cyber font-bold">{translate('vault_confirm_pin')}:</span>
                                <input
                                  type="password"
                                  maxLength={4}
                                  pattern="\d*"
                                  value={confirmPinInput}
                                  onChange={(e) => setConfirmPinInput(e.target.value.replace(/\D/g, '').substring(0, 4))}
                                  placeholder="••••"
                                  className="bg-slate-900 border border-slate-800 text-purple-400 font-cyber font-bold text-center tracking-widest rounded px-2 py-1 focus:outline-none w-20 text-xs"
                                />
                              </div>

                              {changePinError && (
                                <div className="text-[9.5px] text-red-500 font-mono text-center font-bold tracking-wide uppercase">
                                  {changePinError}
                                </div>
                              )}

                              {changePinSuccess && (
                                <div className="text-[9.5px] text-emerald-400 font-mono text-center font-bold tracking-wide uppercase animate-pulse">
                                  {translate('vault_pin_changed_success')}
                                </div>
                              )}

                              <div className="flex justify-end gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowChangePinForm(false);
                                    playCyberBeep();
                                  }}
                                  className="py-1 px-3 bg-white/5 hover:bg-white/10 border border-white/10 text-slate-400 hover:text-white text-[10px] font-cyber font-bold tracking-wider rounded transition-all cursor-pointer"
                                >
                                  {translate('vault_btn_cancel')}
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const isValid = await verifyPin(
                                      currentPinInput,
                                      config.vaultPinHash,
                                      config.vaultPinSalt
                                    );
                                    if (!isValid) {
                                      setChangePinError(translate('vault_pin_wrong_current'));
                                      playPinBlockSound();
                                      return;
                                    }
                                    if (newPinInput.length !== 4) {
                                      setChangePinError(translate('vault_pin_digits_error'));
                                      playPinBlockSound();
                                      return;
                                    }
                                    if (newPinInput !== confirmPinInput) {
                                      setChangePinError(translate('vault_pin_mismatch'));
                                      playPinBlockSound();
                                      return;
                                    }
                                    const derived = await hashPin(newPinInput);
                                    await handleUpdateConfigSetting({
                                      vaultPinHash: derived.hash,
                                      vaultPinSalt: derived.salt,
                                    });
                                    setChangePinError('');
                                    setChangePinSuccess(true);
                                    playFolderSound();
                                    setTimeout(() => {
                                      setShowChangePinForm(false);
                                      setChangePinSuccess(false);
                                    }, 1500);
                                  }}
                                  className="py-1 px-3 bg-purple-600 border border-purple-500 hover:bg-purple-500 text-white text-[10px] font-cyber font-bold tracking-wider rounded transition-all cursor-pointer shadow-[0_0_10px_rgba(168,85,247,0.3)] hover:shadow-[0_0_12px_rgba(168,85,247,0.5)]"
                                >
                                  {translate('vault_btn_save')}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Vault Lock Timeout */}
                      {config.vaultPinEnabled && (
                        <div className="border-t border-slate-900 pt-3 space-y-2">
                          <h5 className="font-cyber font-bold text-white text-xs tracking-wider">{translate('vault_settings_timeout')}</h5>
                          <p className="text-xs text-slate-500 mt-0.5">{translate('vault_settings_timeout_desc')}</p>
                          <div className="flex flex-wrap gap-2">
                            {[
                              { val: 0, label: translate('vault_timeout_immediate') },
                              { val: 1, label: translate('vault_timeout_1m') },
                              { val: 5, label: translate('vault_timeout_5m') },
                              { val: 15, label: translate('vault_timeout_15m') },
                              { val: -1, label: translate('vault_timeout_session') }
                            ].map((opt) => (
                              <button
                                key={opt.val}
                                onClick={() => handleUpdateConfigSetting('vaultLockTimeout', opt.val)}
                                className={`px-3 py-1.5 border rounded-lg text-[10px] font-cyber font-bold transition-all cursor-pointer ${
                                  config.vaultLockTimeout === opt.val
                                    ? 'border-purple-500 text-purple-400 bg-purple-950/10'
                                    : 'border-slate-800 text-slate-500 hover:border-slate-700'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                  </div>
                )}

                {/* 2. INTERFACE CORE (APPEARANCE) SETTINGS */}
                {settingsTab === 'appearance' && (
                  <SettingsAppearanceTab
                    config={config}
                    handleUpdateConfigSetting={handleUpdateConfigSetting}
                    playCyberBeep={playCyberBeep}
                    setViewMode={setViewMode}
                    setIconSortOrder={setIconSortOrder}
                    setTempBgPath={setTempBgPath}
                    viewMode={viewMode}
                    iconSortOrder={iconSortOrder}
                    tempBgPath={tempBgPath}
                    handleApplyCustomBg={handleApplyCustomBg}
                    handleBrowseBgImage={handleBrowseBgImage}
                  />
                )}
{settingsTab === 'shortcuts' && (
                  <div className="space-y-8 text-xs">
                    {/* Cabecera llana: el título vive en la cabecera del drawer */}
                    <p className="text-xs text-slate-500 leading-relaxed">{translate('sys_backup_desc')}</p>

                    <div className="space-y-3">
                      <label className="text-xs font-cyber font-bold text-slate-400 tracking-widest drop-shadow-sm flex items-center gap-2">
                        <Download className="w-4 h-4 text-cyan-400" />
                        {translate('import_section')}
                      </label>
                      <ActionRow
                        icon={Download}
                        tone="cyan"
                        title={translate('import_open_title')}
                        desc={translate('import_open_desc')}
                      >
                        <button
                          onClick={onOpenImportSync}
                          className="flex items-center gap-2 px-3 py-1.5 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 rounded-lg transition-colors text-sm font-medium border border-cyan-500/30 shrink-0 cursor-pointer"
                        >
                          <Download className="w-4 h-4" />
                          {translate('import_open_btn')}
                        </button>
                      </ActionRow>
                      <ToggleCard
                        icon={Power}
                        tone="purple"
                        title={translate('import_auto_title')}
                        desc={translate('import_auto_desc')}
                        on={!!config.autoSyncOnStartup}
                        onClick={() => handleUpdateConfigSetting('autoSyncOnStartup', !config.autoSyncOnStartup)}
                      />
                    </div>

                    <div className="space-y-3">
                      <label className="text-xs font-cyber font-bold text-slate-400 tracking-widest drop-shadow-sm flex items-center gap-2">
                        <FileJson className="w-4 h-4 text-emerald-400" />
                        {translate('backup_section_backup')}
                      </label>
                      <div className="flex flex-col gap-2">
                        <ActionRow
                          icon={FileJson}
                          tone="emerald"
                          title={translate('sys_export_title')}
                          desc={translate('sys_export_desc')}
                        >
                          <button
                            onClick={handleExportBackup}
                            className="flex items-center gap-2 px-3 py-1.5 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 rounded-lg transition-colors text-sm font-medium border border-emerald-500/30 shrink-0 cursor-pointer"
                          >
                            <Download className="w-4 h-4" />
                            {translate('sys_export_btn')}
                          </button>
                        </ActionRow>
                        <ActionRow
                          icon={Upload}
                          tone="purple"
                          title={translate('sys_import_title')}
                          desc={translate('sys_import_desc')}
                        >
                          <button
                            onClick={handleImportBackup}
                            className="flex items-center gap-2 px-3 py-1.5 bg-purple-500/10 hover:bg-purple-500/20 text-purple-400 rounded-lg transition-colors text-sm font-medium border border-purple-500/30 shrink-0 cursor-pointer"
                          >
                            <Upload className="w-4 h-4" />
                            {translate('sys_import_btn')}
                          </button>
                        </ActionRow>
                      </div>
                    </div>

                    <div className="space-y-3 pt-2">
                      <label className="text-xs font-cyber font-bold text-slate-400 tracking-widest drop-shadow-sm flex items-center gap-2">
                        <FolderOpen className="w-4 h-4 text-cyan-400" />
                        {translate('backup_section_storage')}
                      </label>
                      <div className="flex flex-col gap-2">
                        <ActionRow
                          icon={FolderOpen}
                          tone="cyan"
                          title={translate('sys_data_dir_title')}
                          desc={translate('sys_data_dir_desc')}
                        >
                          <button
                            onClick={() => isElectron && window.electronAPI!.openDataFolder()}
                            className="flex items-center gap-2 px-3 py-1.5 bg-cyan-900/40 hover:bg-cyan-800/60 text-cyan-200 rounded-lg transition-colors text-sm font-medium border border-cyan-700/50 shrink-0 cursor-pointer"
                          >
                            <FolderOpen className="w-4 h-4" />
                            {translate('sys_data_dir_btn')}
                          </button>
                        </ActionRow>
                        <ActionRow
                          icon={Terminal}
                          tone="slate"
                          title={translate('sys_diag_title')}
                          desc={translate('sys_diag_desc')}
                        >
                          <button
                            onClick={() => isElectron && window.electronAPI!.openDevTools()}
                            className="flex items-center gap-2 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition-colors text-sm font-medium border border-slate-700 shrink-0 cursor-pointer"
                          >
                            <Terminal className="w-4 h-4" />
                            {translate('sys_diag_btn')}
                          </button>
                        </ActionRow>
                      </div>
                    </div>

                    <div className="space-y-3 pt-2">
                      <label className="text-xs font-cyber font-bold text-red-400/80 tracking-widest drop-shadow-sm flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-red-400" />
                        {translate('sys_danger_title')}
                      </label>
                      <ActionRow
                        icon={Trash2}
                        tone="red"
                        title={translate('sys_purge_title')}
                        desc={translate('sys_danger_desc', { count: String(shortcuts?.length ?? 0) })}
                      >
                        <button
                          onClick={() => {
                            showConfirm(
                              translate('sys_purge_confirm_title'),
                              translate('sys_purge_confirm_desc'),
                              async () => {
                                // Se restauran las carpetas por defecto, con los nombres
                                // en el idioma activo, y se quitan todos los accesos.
                                await saveDataToConfig([], getDefaultCategories());
                                showAlert(
                                  translate('sys_purge_done_title'),
                                  translate('sys_purge_done_desc')
                                );
                              },
                              true
                            );
                          }}
                          className="flex items-center gap-2 px-3 py-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-lg transition-colors text-sm font-medium border border-red-500/30 shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                          {translate('sys_purge_btn')}
                        </button>
                      </ActionRow>
                      <ActionRow
                        icon={RotateCcw}
                        tone="red"
                        title={translate('reset_title')}
                        desc={translate('reset_desc')}
                      >
                        <button
                          onClick={onFactoryReset}
                          className="flex items-center gap-2 px-3 py-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-lg transition-colors text-sm font-medium border border-red-500/30 shrink-0 cursor-pointer"
                        >
                          <RotateCcw className="w-4 h-4" />
                          {translate('reset_btn')}
                        </button>
                      </ActionRow>
                    </div>
                  </div>
                )}

                {/* 4. RESPALDOS AUTOMÁTICOS */}
                {settingsTab === 'backups' && (
                  <BackupPanel
                    config={config}
                    handleUpdateConfigSetting={handleUpdateConfigSetting}
                    playCyberBeep={playCyberBeep}
                    showAlert={showAlert}
                    showConfirm={showConfirm}
                  />
                )}

                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
