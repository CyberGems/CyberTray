import { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Archive,
  HardDrive, Keyboard, Palette, Settings, X,
} from 'lucide-react';
import { translate } from '../locales';
import { isElectron, type CyberFolder, type LibraryShortcut } from '../lib/appUtils';
import type { CyberTrayConfig } from '../lib/configDefaults';
import type { MonitorInfo } from '../lib/systemInfo';
import SettingsAppearanceTab from './SettingsAppearanceTab';
import SettingsGeneralTab from './SettingsGeneralTab';
import SettingsShortcutsTab from './SettingsShortcutsTab';

import { useModalAccessibility } from '../lib/useModalAccessibility';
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
  showAlert: (title: string, message: string, onConfirm?: () => void) => void;
  showConfirm: (title: string, message: string, onConfirm: () => void, danger?: boolean) => void;
  saveDataToConfig: (nextShortcuts: LibraryShortcut[], nextCategories: CyberFolder[]) => Promise<void> | void;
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
  saveDataToConfig,
  playLaunchSound,
  handleUpdateConfigSetting,
  handleBrowseBgImage,
  handleApplyCustomBg,
  handleExportBackup,
  handleImportBackup,
  onFactoryReset,
  onOpenImportSync,
  onOpenOnboarding,
  playFolderSound,
  playCyberBeep,
  showAlert,
  showConfirm,
  viewMode,
  setViewMode,
  iconSortOrder,
  setIconSortOrder,
  handleTogglePin,
  onAutoUpdateChange,
}: SettingsPanelProps) {
  const settingsPanelRef = useRef<HTMLDivElement>(null);
  const settingsContentRef = useRef<HTMLDivElement>(null);

  // Each tab starts at the top instead of inheriting the previous scroll.
  useEffect(() => {
    if (showSettings) settingsContentRef.current?.scrollTo({ top: 0 });
  }, [showSettings, settingsTab]);

  useModalAccessibility(settingsPanelRef, showSettings, () => setShowSettings(false));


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
                <div className="w-14 sm:w-48 border-r border-white/5 bg-black/20 flex flex-col py-3 shrink-0 select-none">
                  <div role="tablist" aria-label={translate('settings_title')} className="flex flex-col flex-1 min-h-0 overflow-y-auto custom-scrollbar">

                    {([
                      ['general', translate('tab_general'), Keyboard],
                      ['appearance', translate('tab_appearance'), Palette],
                      ['shortcuts', translate('tab_shortcuts'), HardDrive],
                      ['backups', translate('tab_backups'), Archive],
                    ] as const).map(([id, label, IconComponent]) => (
                      <button
                        key={id}
                        onClick={() => { setSettingsTab(id); playFolderSound(); }}
                        role="tab"
                        aria-selected={settingsTab === id}
                        aria-label={label}
                        className={`flex items-center justify-center sm:justify-start gap-2.5 px-2 sm:px-4 py-3.5 text-[11px] font-cyber font-bold transition-all text-left border-l-2 shrink-0 group cursor-pointer ${
                          settingsTab === id
                            ? 'border-[var(--neon-glow-color)] text-[var(--neon-glow-color)] bg-[var(--neon-glow-color-raw)]/10'
                            : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-white/[0.01]'
                        }`}
                      >
                        <IconComponent className={`w-4 h-4 shrink-0 transition-colors ${settingsTab === id ? 'text-[var(--neon-glow-color)]' : 'text-slate-500 group-hover:text-slate-300'}`} />
                        <span className="hidden sm:inline">{label.toUpperCase()}</span>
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
                        <span className="hidden sm:inline">{translate('settings_saved')}</span>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <button
                    onClick={() => { setShowSettings(false); playCyberBeep(); }}
                    className="w-full py-2.5 rounded-xl text-[11px] font-cyber font-bold tracking-widest text-slate-400 hover:text-slate-200 bg-black/30 hover:bg-white/[0.04] border border-white/10 hover:border-white/15 transition-all inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span className="hidden sm:inline">{translate('close_btn').toUpperCase()}</span>
                    <kbd className="hidden sm:inline-block text-[9px] font-mono font-bold leading-none px-1.5 py-1 rounded border border-white/10 bg-white/5 text-slate-400">Esc</kbd>
                  </button>
                </div>
              </div>

              {/* Contenido de la pestaña */}
              <div ref={settingsContentRef} role="tabpanel" className="p-4 sm:p-6 custom-scrollbar flex-1 text-slate-300 text-left overflow-y-auto space-y-8">
                
                {/* 1. GENERAL SYSTEM SETTINGS */}
                {settingsTab === 'general' && (
                  <SettingsGeneralTab
                    config={config}
                    monitors={monitors}
                    handleChangeLanguage={handleChangeLanguage}
                    handleUpdateConfigSetting={handleUpdateConfigSetting}
                    setMonitor={(monitorId) => { if (isElectron) window.electronAPI!.setMonitor(monitorId); }}
                    handleTogglePin={handleTogglePin}
                    onOpenOnboarding={onOpenOnboarding}
                    onAutoUpdateChange={onAutoUpdateChange}
                    playFolderSound={playFolderSound}
                    playLaunchSound={playLaunchSound}
                    playCyberBeep={playCyberBeep}
                  />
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
                  <SettingsShortcutsTab
                    config={config}
                    handleUpdateConfigSetting={handleUpdateConfigSetting}
                    handleImportBackup={handleImportBackup}
                    handleExportBackup={handleExportBackup}
                    onOpenImportSync={onOpenImportSync}
                    onFactoryReset={onFactoryReset}
                    showAlert={showAlert}
                    showConfirm={showConfirm}
                    shortcuts={shortcuts}
                    saveDataToConfig={saveDataToConfig}
                  />
                )}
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
