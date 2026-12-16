/**
 * Settings section: system sounds. Launch sound enable, path, preview and reset.
 *
 * Section of the settings general tab, extracted so the tab keeps the
 * shell and the remaining sections. Pure presentation: every change
 * flows through the handlers the panel passes in.
 */
import { Volume2 } from 'lucide-react';
import { isElectron } from '../lib/appUtils';
import { translate } from '../locales';
import { ToggleCard } from './SettingsPrimitives';
import type { CyberTrayConfig } from '../lib/configDefaults';

interface SettingsSoundSectionProps {
config: CyberTrayConfig;
handleUpdateConfigSetting: (keyOrUpdates: string | Record<string, unknown>, value?: unknown) => void | Promise<void>;
playFolderSound: (path?: string) => void;
playLaunchSound: () => void;
}

export default function SettingsSoundSection({
  config,
  handleUpdateConfigSetting,
  playFolderSound,
  playLaunchSound,
}: SettingsSoundSectionProps) {
  return (
                    <ToggleCard
                      icon={Volume2}
                      tone="emerald"
                      title={translate('settings_sound_launch_enable')}
                      desc={translate('settings_sound_launch_enable_desc')}
                      searchId="general.sound"
                      on={config.soundEnabled !== false}
                      onClick={() => handleUpdateConfigSetting('soundEnabled', config.soundEnabled !== false ? false : true)}
                    >
                      {config.soundEnabled !== false && (
                        <div className="border-t border-white/5 pt-3 space-y-2">
                          <h5 className="font-cyber font-bold text-white text-xs tracking-wider">{translate('settings_sound_launch_path')}</h5>
                          <p className="text-xs text-slate-400">{translate('settings_sound_launch_path_desc')}</p>
                          <div className="flex flex-nowrap items-center gap-2 min-w-0">
                            <input
                              type="text"
                              aria-label={translate('settings_sound_launch_path')}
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
  );
}
