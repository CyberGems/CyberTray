/**
 * Settings tab: general. Language, deployment monitor, global hotkey, the
 * onboarding replay row, the quick toggles and the auto-update switch, plus
 * the watcher, hotspots and sound sections. Pure presentation: every change
 * flows through the config handlers the panel passes in.
 */
import { Eye, Gem, Globe, Keyboard, Monitor, MousePointer2, Pin, Power, RefreshCw, Sparkles } from 'lucide-react';
import { getLocale, translate } from '../locales';
import { LANGUAGE_OPTIONS } from '../shared/languages';
import { isElectron } from '../lib/appUtils';
import type { CyberTrayConfig } from '../lib/configDefaults';
import type { MonitorInfo } from '../lib/systemInfo';
import HotkeyInput from './HotkeyInput';
import { ActionRow, SectionHead, ToggleCard } from './SettingsPrimitives';
import { useSettingsSearchHidden } from './SettingsSearchContext';
import SettingsWatcherSection from './SettingsWatcherSection';
import SettingsHotspotsSection from './SettingsHotspotsSection';
import SettingsSoundSection from './SettingsSoundSection';

interface SettingsGeneralTabProps {
  config: CyberTrayConfig;
  monitors: MonitorInfo[];
  handleChangeLanguage: (lang: string) => void;
  handleUpdateConfigSetting: (keyOrUpdates: string | Record<string, unknown>, value?: unknown) => void | Promise<void>;
  setMonitor: (monitorId: string) => void;
  handleTogglePin: () => void | Promise<void>;
  onOpenOnboarding: () => void;
  onAutoUpdateChange: (enabled: boolean) => void;
  playFolderSound: () => void;
  playLaunchSound: () => void;
  playCyberBeep: () => void;
  supportsUpdateNotifications?: boolean;
}

export default function SettingsGeneralTab({
  config,
  monitors,
  handleChangeLanguage,
  handleUpdateConfigSetting,
  setMonitor,
  handleTogglePin,
  onOpenOnboarding,
  onAutoUpdateChange,
  playFolderSound,
  playLaunchSound,
  playCyberBeep,
  supportsUpdateNotifications = false,
}: SettingsGeneralTabProps) {
  const languageHidden = useSettingsSearchHidden('general.language');
  const monitorHidden = useSettingsSearchHidden('general.monitor');
  const shortcutHidden = useSettingsSearchHidden('general.shortcut');

  return (
    <div className="space-y-8 text-xs">

      {/* Idioma */}
      {!languageHidden && (
      <div data-settings-search-unit="general.language" className="bg-[var(--ct-surface-3)] p-4 rounded-xl border border-[var(--ct-border-1)]">
        <SectionHead icon={Globe} title={translate('general_language')} desc={translate('general_language_desc')} />
        <div className="flex flex-wrap gap-1.5">
          {LANGUAGE_OPTIONS.map((option) => {
            const active = getLocale() === option.value;
            return (
              <button
                key={option.value}
                onClick={() => handleChangeLanguage(option.value)}
                aria-pressed={active}
                className={`px-2.5 py-1.5 border rounded-lg transition-all text-xs font-cyber font-bold cursor-pointer ${active ? 'border-[var(--neon-glow-color)] text-[var(--neon-glow-color)] bg-[var(--neon-glow-color-raw)]/10' : 'border-[var(--ct-border-raised)] text-[var(--ct-text-3)] hover:border-[var(--ct-border-control)]'}`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>
      )}

      {/* Monitor de Despliegue */}
      {!monitorHidden && (
      <div data-settings-search-unit="general.monitor" className="bg-[var(--ct-surface-3)] p-4 rounded-xl border border-[var(--ct-border-1)]">
        <SectionHead icon={Monitor} title={translate('general_monitor')} desc={translate('general_monitor_desc')} />

        <div className="space-y-1.5">
          <button
            onClick={() => setMonitor('follow-cursor')}
            aria-pressed={config.monitorId === 'follow-cursor'}
            className={`w-full py-2 px-4 border rounded-lg text-left text-xs font-mono flex items-center justify-between cursor-pointer ${config.monitorId === 'follow-cursor' ? 'border-[var(--neon-glow-color)] text-[var(--ct-text)] bg-[var(--ct-bg-elevated)]' : 'border-[var(--ct-border-elevated)] text-[var(--ct-text-3)] hover:border-[var(--ct-border-raised)]'}`}
          >
            <span>{translate('general_monitor_follow')}</span>
            <span className="text-[10px] font-cyber bg-[var(--ct-info-500)]/10 text-[var(--ct-info-400)] px-1 py-0.2 rounded">{translate('general_monitor_follow_tag')}</span>
          </button>
          {monitors.length === 0 ? (
            <span className="text-[var(--ct-text-3)] text-xs italic">{translate('general_monitor_loading')}</span>
          ) : (
            monitors.map((mon) => (
              <button
                key={mon.id}
                onClick={() => setMonitor(mon.id)}
                aria-pressed={config.monitorId === mon.id || (mon.isPrimary && !config.monitorId)}
                className={`w-full py-2 px-4 border rounded-lg text-left text-xs font-mono flex items-center justify-between cursor-pointer ${config.monitorId === mon.id || (mon.isPrimary && !config.monitorId) ? 'border-[var(--neon-glow-color)] text-[var(--ct-text)] bg-[var(--ct-bg-elevated)]' : 'border-[var(--ct-border-elevated)] text-[var(--ct-text-3)] hover:border-[var(--ct-border-raised)]'}`}
              >
                <span>{mon.label}</span>
                {mon.isPrimary && <span className="text-[10px] font-cyber bg-[var(--ct-info-500)]/10 text-[var(--ct-info-400)] px-1 py-0.2 rounded">{translate('general_monitor_primary')}</span>}
              </button>
            ))
          )}
        </div>
      </div>
      )}

      {/* Atajo de Activación Global */}
      {!shortcutHidden && (
      <div data-settings-search-unit="general.shortcut" className="bg-[var(--ct-surface-3)] p-4 rounded-xl border border-[var(--ct-border-1)]">
        <SectionHead icon={Keyboard} title={translate('general_shortcut')} desc={translate('general_shortcut_desc')} />

        <HotkeyInput
          value={config.shortcut || ''}
          label={translate('general_shortcut')}
          onChange={(combo) => handleUpdateConfigSetting('shortcut', combo)}
          playBeep={playCyberBeep}
        />
      </div>
      )}

      {/* Introducción de primer inicio */}
      <ActionRow
        icon={Sparkles}
        tone="slate"
        title={translate('onboarding_replay')}
        desc={translate('onboarding_replay_desc')}
        searchId="general.onboarding"
      >
        <button
          onClick={onOpenOnboarding}
          className="flex items-center gap-2 px-3 py-1.5 bg-[var(--ct-bg-elevated)] hover:bg-[var(--ct-bg-raised)] text-[var(--ct-text-strong)] rounded-lg transition-colors text-sm font-medium border border-[var(--ct-border-raised)] shrink-0 cursor-pointer"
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
          searchId="general.hideOnBlur"
          on={!!config.hideOnBlur}
          onClick={() => {
            const next = !config.hideOnBlur;
            handleUpdateConfigSetting('hideOnBlur', next);
            if (isElectron) window.electronAPI!.setHideOnBlur(next);
          }}
        >
          {!!config.alwaysOnTop && (
            <p className="text-[10px] text-[var(--ct-warning-400-muted)] font-mono tracking-wide">
              {translate('general_hide_on_blur_pinned_note')}
            </p>
          )}
        </ToggleCard>
        <ToggleCard
          icon={Pin}
          tone="purple"
          title={translate('general_always_on_top')}
          desc={translate('general_always_on_top_desc')}
          searchId="general.alwaysOnTop"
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
          searchId="general.hideOnDeadZone"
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
          searchId="general.showTaskbar"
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
          searchId="general.autoLaunch"
          on={!!config.autoLaunch}
          onClick={() => {
            const next = !config.autoLaunch;
            handleUpdateConfigSetting('autoLaunch', next);
            if (isElectron) window.electronAPI!.setAutoLaunch(next);
          }}
        />
        <ToggleCard
          icon={Gem}
          tone="cyan"
          title={translate('general_suite_recommendations')}
          desc={translate('general_suite_recommendations_desc')}
          searchId="general.suiteRecommendations"
          on={config.showSuiteRecommendations !== false}
          onClick={() => {
            handleUpdateConfigSetting('showSuiteRecommendations', config.showSuiteRecommendations === false);
          }}
        />
      </div>

      {supportsUpdateNotifications && (
        <ToggleCard
          icon={RefreshCw}
          tone="cyan"
          title={translate('about_auto_updates')}
          desc={translate('about_auto_updates_desc')}
          searchId="general.autoUpdates"
          on={config.autoUpdate !== false}
          onClick={() => onAutoUpdateChange(config.autoUpdate === false)}
        />
      )}

      <SettingsWatcherSection
        config={config}
        handleUpdateConfigSetting={handleUpdateConfigSetting}
      />
      <SettingsHotspotsSection
        config={config}
        handleUpdateConfigSetting={handleUpdateConfigSetting}
      />
      <SettingsSoundSection
        config={config}
        handleUpdateConfigSetting={handleUpdateConfigSetting}
        playFolderSound={playFolderSound}
        playLaunchSound={playLaunchSound}
      />
    </div>
  );
}