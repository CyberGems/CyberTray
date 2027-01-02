import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Archive,
  HardDrive, Keyboard, Palette, Search, Settings, X,
} from 'lucide-react';
import { translate, translatePlural } from '../locales';
import { isElectron, type CyberFolder, type LibraryShortcut } from '../lib/appUtils';
import type { CyberTrayConfig } from '../lib/configDefaults';
import { rovingTargetId } from '../lib/rovingKeyboard';
import type { MonitorInfo } from '../lib/systemInfo';
import {
  matchSettingsSearch,
  SETTINGS_SEARCH_TAB_KEYS,
  SETTINGS_SEARCH_TAB_ORDER,
  SETTINGS_TAB_DESCRIPTION_KEYS,
} from '../lib/settingsSearch';
import SettingsAppearanceTab from './SettingsAppearanceTab';
import type { TooltipAnchorEvent } from '../lib/useTooltipManager';
import SettingsGeneralTab from './SettingsGeneralTab';
import { SettingsSearchProvider } from './SettingsSearchContext';
import SettingsShortcutsTab from './SettingsShortcutsTab';

import { useModalAccessibility } from '../lib/useModalAccessibility';
import { createAppearancePeek, sliderPeekHandlers } from '../lib/appearancePeek';
import BackupPanel from './BackupPanel';

export type SettingsTab = 'general' | 'appearance' | 'shortcuts' | 'backups';

const SETTINGS_TAB_IDS: readonly SettingsTab[] = ['general', 'appearance', 'shortcuts', 'backups'];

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
  showTooltip?: (event: TooltipAnchorEvent, text: string, subText?: string, borderColor?: string) => void;
  hideTooltip?: () => void;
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
  showTooltip,
  hideTooltip,
}: SettingsPanelProps) {
  const settingsPanelRef = useRef<HTMLDivElement>(null);
  const settingsContentRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [appearancePeek] = useState(() => createAppearancePeek());
  useEffect(() => () => appearancePeek.dispose(), [appearancePeek]);
  useEffect(() => {
    if (!showSettings || settingsTab !== 'appearance') appearancePeek.stop();
  }, [showSettings, settingsTab, appearancePeek]);
  const [searchQuery, setSearchQuery] = useState('');
  const [supportsUpdateNotifications, setSupportsUpdateNotifications] = useState(false);
  useEffect(() => {
    let active = true;
    if (isElectron) void window.electronAPI?.getAppVersions?.().then(versions => {
      if (active) setSupportsUpdateNotifications(!versions.portable);
    }).catch(() => {});
    return () => { active = false; };
  }, []);
  const searchAvailability = {
    isDesktop: isElectron,
    supportsAutoUpdates: supportsUpdateNotifications,
    watcherEnabled: !!config.watcherEnabled,
    bgType: config.bgType,
  };
  const { tokens, matchedIds, matchedTabs } = matchSettingsSearch(
    searchQuery,
    translate,
    searchAvailability,
  );
  const searchActive = tokens.length > 0;
  const resultCount = matchedIds.size;

  // Each tab and every query change starts at the top instead of inheriting
  // the previous scroll, so narrowing the results cannot leave a blank view.
  useEffect(() => {
    if (showSettings) settingsContentRef.current?.scrollTo({ top: 0 });
  }, [showSettings, settingsTab, searchActive, searchQuery]);

  // Closing resets the query so the next open starts from the normal tabs.
  useEffect(() => {
    if (!showSettings && searchQuery) setSearchQuery('');
  }, [showSettings, searchQuery]);

  // Ctrl+F focuses the settings search; nested dialogs and shortcut recorders
  // keep the keyboard.
  useEffect(() => {
    if (!showSettings) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'f') {
        if (event.target instanceof Element && event.target.closest('[data-hotkey-recording="true"]')) return;
        const active = document.activeElement;
        if (active instanceof Element) {
          const owningDialog = active.closest('[role="dialog"][aria-modal="true"]');
          if (owningDialog && owningDialog !== settingsPanelRef.current) return;
        }
        event.preventDefault();
        event.stopPropagation();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [showSettings]);

  // Escape clears an active query before closing the panel.
  const handleEscapeBeforeClose = (event: KeyboardEvent): boolean => {
    if (event.target instanceof Element && event.target.closest('[data-hotkey-recording="true"]')) return false;
    if (!searchActive) return false;
    setSearchQuery('');
    searchInputRef.current?.focus();
    return true;
  };

  useModalAccessibility(settingsPanelRef, showSettings, () => setShowSettings(false), undefined, handleEscapeBeforeClose);

  // Vertical tablist: arrows move focus and activate the target tab, matching
  // the click behaviour (which also clears an active search query).
  const handleTabListKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const nextTab = rovingTargetId(event.key, SETTINGS_TAB_IDS, settingsTab) as SettingsTab | null;
    if (!nextTab) return;
    event.preventDefault();
    setSearchQuery('');
    setSettingsTab(nextTab);
    playFolderSound();
    event.currentTarget.querySelector<HTMLButtonElement>(`#settings-tab-${nextTab}`)?.focus();
  };

  const renderTab = (tab: SettingsTab) => {
    switch (tab) {
      case 'general':
        return (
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
            supportsUpdateNotifications={supportsUpdateNotifications}
          />
        );
      case 'appearance':
        return (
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
            showTooltip={showTooltip}
            hideTooltip={hideTooltip}
            onPreview={target => appearancePeek.start(target)}
            peekHandlers={sliderPeekHandlers(appearancePeek)}
          />
        );
      case 'shortcuts':
        return (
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
        );
      case 'backups':
        return (
          <BackupPanel
            config={config}
            handleUpdateConfigSetting={handleUpdateConfigSetting}
            playCyberBeep={playCyberBeep}
            showAlert={showAlert}
            showConfirm={showConfirm}
          />
        );
      default:
        return null;
    }
  };


  return (
    <>
{/* ── MODAL: SETTINGS PANEL ── */}
      <AnimatePresence>
        {showSettings && (
          <>
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowSettings(false)}
              className="settings-overlay fixed inset-0 z-40 bg-[var(--ct-overlay-1)] backdrop-blur-sm"
            />
            <motion.div
              ref={settingsPanelRef}
              role="dialog"
              aria-modal="true"
              aria-label={translate('settings_title')}
              initial={{ x: '100%' }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="fixed right-0 top-0 bottom-0 ct-modal w-[840px] max-w-[100vw] z-50 bg-[var(--ct-bg-app-glass)] backdrop-blur-2xl border-l border-[var(--neon-glow-border)] shadow-[var(--ct-modal-shadow)] flex flex-col select-none overflow-hidden font-sans"
            >
              {/* Cabecera: mismo patrón que CyberLauncher */}
              <div className="px-6 py-4 border-b border-[var(--neon-glow-border)] flex items-center justify-between shrink-0">
                <div className="flex items-center gap-3 shrink-0">
                  <Settings className="w-5 h-5 text-[var(--neon-glow-color)]" />
                  <h2 className="ct-heading text-base font-cyber font-bold text-[var(--ct-text)] tracking-widest text-left">{translate('settings_title')}</h2>
                </div>
                <button
                  onClick={() => setShowSettings(false)}
                  aria-label={translate('close_btn')}
                  className="p-1.5 rounded-lg text-[var(--ct-text-3)] hover:text-[var(--ct-text-strong)] hover:bg-[var(--ct-fill-2)] transition-colors focus:outline-none shrink-0 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex flex-1 min-h-0">
                {/* Raíl de pestañas */}
                <div className="w-56 border-r border-[var(--ct-border-1)] bg-[var(--ct-surface-1)] flex flex-col py-3 shrink-0 select-none">
                  <div className="px-3 pb-3 mb-2 shrink-0 border-b border-[var(--ct-border-1)]">
                    {/* Mismo resaltado que el buscador del panel principal:
                        sin anillo, el borde se desvanece y el acento lo dibuja
                        un subrayado que se abre desde el centro. */}
                    <div className="group relative flex items-center w-full h-8 rounded-lg bg-[var(--ct-fill-subtle)] border border-[var(--ct-border-1)] transition-[background-color,border-color,box-shadow] duration-300 ease-out hover:border-[var(--ct-border-3)] hover:bg-[var(--ct-fill-soft)] focus-within:border-[var(--ct-border-2)] focus-within:bg-[var(--ct-fill-soft)] ct-glow focus-within:shadow-[inset_0_1px_0_rgba(255,255,255,0.045)]">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--ct-text-3)] pointer-events-none transition-colors duration-200 group-focus-within:text-[var(--neon-glow-color)]" aria-hidden="true" />
                      <input
                        ref={searchInputRef}
                        type="search"
                        value={searchQuery}
                        onChange={(event) => setSearchQuery(event.target.value)}
                        placeholder={translate('settings_search_placeholder')}
                        aria-label={translate('settings_search_placeholder')}
                        aria-keyshortcuts="Control+F"
                        data-autofocus
                        data-focus-ring="none"
                        autoComplete="off"
                        spellCheck={false}
                        className="w-full h-full bg-transparent rounded-lg pl-8 pr-7 text-xs font-sans tracking-wide text-[var(--ct-text)] placeholder:text-[var(--ct-text-3)] caret-[var(--neon-glow-color)] focus:outline-none [&::-webkit-search-cancel-button]:appearance-none"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => { setSearchQuery(''); searchInputRef.current?.focus(); }}
                          aria-label={translate('clear_search')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 flex h-6 w-6 -mr-1 items-center justify-center rounded text-[var(--ct-text-3)] hover:text-[var(--ct-text-strong)] transition-colors cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <span
                        aria-hidden="true"
                        className="search-underline pointer-events-none absolute -bottom-px left-2 right-2 h-[2px] rounded-full bg-[linear-gradient(90deg,transparent,var(--neon-glow-color)_14%,var(--neon-glow-color)_86%,transparent)] opacity-0 scale-x-0 ct-glow shadow-[0_2px_12px_-2px_var(--neon-glow-color)] transition-all duration-300 ease-out group-focus-within:opacity-100 group-focus-within:scale-x-100"
                      />
                    </div>
                  </div>
                  <div
                    role="tablist"
                    aria-label={translate('settings_title')}
                    onKeyDown={handleTabListKeyDown}
                    className="flex flex-col flex-1 min-h-0 overflow-y-auto custom-scrollbar"
                  >
                    {([
                      ['general', translate('tab_general'), Keyboard],
                      ['appearance', translate('tab_appearance'), Palette],
                      ['shortcuts', translate('tab_shortcuts'), HardDrive],
                      ['backups', translate('tab_backups'), Archive],
                    ] as const).map(([id, label, IconComponent]) => (
                      <button
                        key={id}
                        id={`settings-tab-${id}`}
                        onClick={() => { setSearchQuery(''); setSettingsTab(id); playFolderSound(); }}
                        role="tab"
                        aria-selected={settingsTab === id}
                        aria-controls="settings-tabpanel"
                        aria-label={label}
                        tabIndex={settingsTab === id ? 0 : -1}
                        className={`ct-tab flex items-center gap-2.5 min-w-0 px-4 py-3.5 text-[13px] font-cyber font-semibold transition-all text-left border-l-2 shrink-0 group cursor-pointer ${
                          settingsTab === id
                            ? 'border-[var(--neon-glow-color)] text-[var(--neon-glow-color)] bg-[var(--neon-glow-color-raw)]/10'
                            : 'border-transparent text-[var(--ct-text-3)] hover:text-[var(--ct-text-strong)] hover:bg-[var(--ct-fill-subtle)]'
                        }`}
                      >
                        <IconComponent className={`w-4 h-4 shrink-0 transition-colors ${settingsTab === id ? 'text-[var(--neon-glow-color)]' : 'text-[var(--ct-text-3)] group-hover:text-[var(--ct-text-strong)]'}`} aria-hidden="true" />
                        <span className="truncate">{label}</span>
                      </button>
                    ))}
                  </div>

                  <div className="mt-auto pt-3 px-3 shrink-0 border-t border-[var(--ct-border-1)] space-y-2">
                    {/* Auto-save indicator */}
                  <AnimatePresence>
                    {settingsSaved && (
                      <motion.div
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.2 }}
                        className="flex items-center justify-center gap-1.5 py-1.5 text-[10px] font-cyber font-bold tracking-widest"
                        style={{ color: 'var(--neon-glow-color)' }}
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{
                            backgroundColor: 'var(--neon-glow-color)',
                            boxShadow: 'var(--settings-saved-shadow, 0 0 6px var(--neon-glow-color))',
                          }}
                        />
                        <span>{translate('settings_saved')}</span>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <button
                    onClick={() => { setShowSettings(false); playCyberBeep(); }}
                    className="w-full py-2.5 rounded-xl text-[13px] font-cyber font-semibold tracking-wide text-[var(--ct-text-3)] hover:text-[var(--ct-text-strong)] bg-[var(--ct-surface-2)] hover:bg-[var(--ct-fill-soft)] border border-[var(--ct-border-2)] hover:border-[var(--ct-border-3)] transition-all inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>{translate('close_btn')}</span>
                    <kbd className="inline-block text-[10px] font-mono font-bold leading-none px-1.5 py-1 rounded border border-[var(--ct-border-2)] bg-[var(--ct-fill-1)] text-[var(--ct-text-3)]">Esc</kbd>
                  </button>
                </div>
              </div>

              {/* Contenido de la pestaña */}
              <SettingsSearchProvider active={searchActive} matchedIds={matchedIds}>
                <div
                  ref={settingsContentRef}
                  id="settings-tabpanel"
                  role="tabpanel"
                  aria-labelledby={searchActive ? undefined : `settings-tab-${settingsTab}`}
                  className="p-4 sm:p-6 custom-scrollbar flex-1 text-[var(--ct-text-2)] text-left overflow-y-auto space-y-8"
                >
                  {searchActive && (
                    <p role="status" aria-live="polite" aria-atomic="true" className="text-[11.5px] text-[var(--ct-text-3)]">
                      {resultCount > 0
                        ? translatePlural('settings_search_results', resultCount)
                        : translate('settings_search_no_results')}
                    </p>
                  )}

                  {searchActive ? (
                    resultCount > 0 && SETTINGS_SEARCH_TAB_ORDER.filter((tab) => matchedTabs.has(tab)).map((tab) => (
                      <section key={tab} data-settings-search-tab={tab} aria-label={translate(SETTINGS_SEARCH_TAB_KEYS[tab])} className="space-y-4">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-cyber font-bold tracking-widest text-[var(--neon-glow-color)]">{translate(SETTINGS_SEARCH_TAB_KEYS[tab])}</span>
                          <span className="h-px flex-1 bg-[var(--ct-fill-2)]" aria-hidden="true" />
                        </div>
                        {renderTab(tab)}
                      </section>
                    ))
                  ) : (
                    <div className="space-y-5">
                      <div className="space-y-1.5">
                        <h3 className="font-cyber text-[15px] font-bold tracking-widest text-[var(--neon-glow-color)]">
                          {translate(SETTINGS_SEARCH_TAB_KEYS[settingsTab])}
                        </h3>
                        <p className="text-xs leading-relaxed text-[var(--ct-text-3)]">
                          {translate(SETTINGS_TAB_DESCRIPTION_KEYS[settingsTab])}
                        </p>
                      </div>
                      {renderTab(settingsTab)}
                    </div>
                  )}
                </div>
              </SettingsSearchProvider>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
