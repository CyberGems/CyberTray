/**
 * Settings section: desktop watcher. Master switch plus the watched sources and the prompt seconds.
 *
 * Section of the settings general tab, extracted so the tab keeps the
 * shell and the remaining sections. Pure presentation: every change
 * flows through the handlers the panel passes in.
 */
import { LayoutGrid, Monitor, Radar, Store, Timer } from 'lucide-react';
import { translate } from '../locales';
import { ToggleCard } from './SettingsPrimitives';
import { useSettingsSearchGroupHidden, useSettingsSearchHidden } from './SettingsSearchContext';
import type { CyberTrayConfig } from '../lib/configDefaults';
import {
  DEFAULT_WATCHER_PROMPT_SECONDS,
  WATCHER_MAX_PROMPT_SECONDS,
  WATCHER_MIN_PROMPT_SECONDS,
} from '../lib/desktopWatcher';

interface SettingsWatcherSectionProps {
config: CyberTrayConfig;
handleUpdateConfigSetting: (keyOrUpdates: string | Record<string, unknown>, value?: unknown) => void | Promise<void>;
}

export default function SettingsWatcherSection({
  config,
  handleUpdateConfigSetting,
}: SettingsWatcherSectionProps) {
  const subHidden = useSettingsSearchGroupHidden([
    'general.watcherDesktop',
    'general.watcherStartMenu',
    'general.watcherStore',
    'general.watcherPrompt',
  ]);
  const promptHidden = useSettingsSearchHidden('general.watcherPrompt');

  return (
                    <div className="space-y-2">
                      <ToggleCard
                        icon={Radar}
                        tone="cyan"
                        title={translate('watcher_title')}
                        desc={translate('watcher_desc')}
                        searchId="general.watcher"
                        on={!!config.watcherEnabled}
                        onClick={() => handleUpdateConfigSetting('watcherEnabled', !config.watcherEnabled)}
                      />
                      {!!config.watcherEnabled && !subHidden && (
                        <div className="ml-3 pl-3 border-l border-[var(--ct-border-raised)] space-y-2">
                          <ToggleCard
                            icon={Monitor}
                            tone="slate"
                            title={translate('watcher_desktop')}
                            desc={translate('watcher_desktop_desc')}
                            searchId="general.watcherDesktop"
                            on={config.watcherWatchDesktop !== false}
                            onClick={() => handleUpdateConfigSetting('watcherWatchDesktop', config.watcherWatchDesktop === false)}
                          />
                          <ToggleCard
                            icon={LayoutGrid}
                            tone="slate"
                            title={translate('watcher_start_menu')}
                            desc={translate('watcher_start_menu_desc')}
                            searchId="general.watcherStartMenu"
                            on={config.watcherWatchStartMenu !== false}
                            onClick={() => handleUpdateConfigSetting('watcherWatchStartMenu', config.watcherWatchStartMenu === false)}
                          />
                          <ToggleCard
                            icon={Store}
                            tone="slate"
                            title={translate('watcher_store')}
                            desc={translate('watcher_store_desc')}
                            searchId="general.watcherStore"
                            on={config.watcherWatchStore !== false}
                            onClick={() => handleUpdateConfigSetting('watcherWatchStore', config.watcherWatchStore === false)}
                          />
                          {!promptHidden && (
                            <>
                              <div data-settings-search-unit="general.watcherPrompt" className="flex items-center gap-3 px-3 py-2.5 rounded-xl border border-[var(--ct-border-raised)] bg-[var(--ct-bg-elevated-40)]">
                                <Timer className="w-4 h-4 text-[var(--ct-text-3)] shrink-0" aria-hidden="true" />
                                <div className="min-w-0 flex-1">
                                  <p className="text-sm text-[var(--ct-text-strong)]">{translate('watcher_prompt_seconds')}</p>
                                  <p className="text-[11.5px] text-[var(--ct-text-3)]">{translate('watcher_prompt_seconds_desc')}</p>
                                </div>
                                <input
                                  type="range"
                                  min={WATCHER_MIN_PROMPT_SECONDS}
                                  max={WATCHER_MAX_PROMPT_SECONDS}
                                  step={1}
                                  value={config.watcherPromptSeconds ?? DEFAULT_WATCHER_PROMPT_SECONDS}
                                  onChange={(e) => handleUpdateConfigSetting('watcherPromptSeconds', parseInt(e.target.value, 10))}
                                  className="w-24 accent-[var(--neon-glow-color)] h-1 bg-[var(--ct-bg-raised)] rounded-full cursor-pointer shrink-0"
                                  aria-label={translate('watcher_prompt_seconds')}
                                />
                                <span className="w-8 text-right text-xs font-mono text-[var(--neon-glow-color)] shrink-0">
                                  {config.watcherPromptSeconds ?? DEFAULT_WATCHER_PROMPT_SECONDS}s
                                </span>
                              </div>
                              <p className="px-1 text-[11.5px] text-[var(--ct-text-3)] leading-relaxed">
                                {translate('watcher_restart_note')}
                              </p>
                            </>
                          )}
                        </div>
                      )}
                    </div>
  );
}
