/**
 * Settings section: hotspot corners. Corner picker, delay and the preview frame.
 *
 * Section of the settings general tab, extracted so the tab keeps the
 * shell and the remaining sections. Pure presentation: every change
 * flows through the handlers the panel passes in.
 */
import { useEffect, useRef } from 'react';
import { translate } from '../locales';
import { MousePointer2, Monitor } from 'lucide-react';
import { isElectron } from '../lib/appUtils';
import type { CyberTrayConfig } from '../lib/configDefaults';
import { useSettingsSearchHidden } from './SettingsSearchContext';

interface SettingsHotspotsSectionProps {
config: CyberTrayConfig;
handleUpdateConfigSetting: (keyOrUpdates: string | Record<string, unknown>, value?: unknown) => void | Promise<void>;
}

export default function SettingsHotspotsSection({
  config,
  handleUpdateConfigSetting,
}: SettingsHotspotsSectionProps) {
  const hotspotDelayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hidden = useSettingsSearchHidden('general.hotspots');

  useEffect(() => () => {
    if (hotspotDelayTimerRef.current) clearTimeout(hotspotDelayTimerRef.current);
  }, []);

  if (hidden) return null;

  return (
                    <div data-settings-search-unit="general.hotspots" className="space-y-4">
                      <h4 className="text-[13px] font-cyber font-bold text-slate-400 uppercase tracking-widest drop-shadow-sm flex items-center gap-2">
                        <MousePointer2 className="w-4 h-4 text-[var(--neon-glow-color)]" />
                        {translate('general_hotspots')}
                      </h4>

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
                              <p className="text-xs text-slate-400 leading-relaxed">{translate('general_hotspots_corners_desc')}</p>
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
                                aria-label={translate('general_hotspots_delay')}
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
                              <p className="text-[10px] text-slate-400 text-right mt-1">{translate('general_hotspots_delay_desc')}</p>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
  );
}
