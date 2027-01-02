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
import { SectionHead } from './SettingsPrimitives';
import { useSettingsSearchHidden } from './SettingsSearchContext';

const HOTSPOT_CORNERS = [
  { id: 'top-left', labelKey: 'hotspot_corner_top_left' },
  { id: 'top-right', labelKey: 'hotspot_corner_top_right' },
  { id: 'bottom-left', labelKey: 'hotspot_corner_bottom_left' },
  { id: 'bottom-right', labelKey: 'hotspot_corner_bottom_right' },
] as const;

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
                      <SectionHead icon={MousePointer2} title={translate('general_hotspots')} />

                      <div className="flex flex-col gap-4 bg-[var(--ct-surface-3)] p-4 rounded-xl border border-[var(--ct-border-1)]">
                        <div className="flex flex-col md:flex-row gap-6 items-center">
                          <div className="relative w-48 h-32 bg-[var(--ct-surface-3)] border-2 border-[var(--ct-border-2)] rounded-lg overflow-hidden shrink-0 flex items-center justify-center">
                            <Monitor className="absolute text-[var(--ct-text-5)] w-16 h-16 opacity-50" aria-hidden="true" />
                            {HOTSPOT_CORNERS.map((corner) => {
                              const isActive = config.hotspotCorners?.includes(corner.id) || false;
                              return (
                                <button
                                  key={corner.id}
                                  type="button"
                                  onClick={() => {
                                    const current = config.hotspotCorners || [];
                                    const next = isActive
                                      ? current.filter((c: string) => c !== corner.id)
                                      : [...current, corner.id];
                                    handleUpdateConfigSetting('hotspotCorners', next);
                                    if (isElectron) window.electronAPI!.setHotspots(next, config.hotspotDelay || 300);
                                  }}
                                  className={`absolute w-10 h-10 flex items-center justify-center transition-all focus:outline-none cursor-pointer ${
                                    isActive
                                      ? 'bg-[var(--neon-glow-color-raw)]/30 border-[var(--neon-glow-color)] ct-glow shadow-[0_0_15px_var(--neon-glow-color-raw)] z-10'
                                      : 'bg-[var(--ct-fill-1)] border-[var(--ct-border-4)] hover:bg-[var(--ct-fill-2)]'
                                  } ${
                                    corner.id === 'top-left' ? 'top-0 left-0 rounded-br-2xl border-b border-r' :
                                    corner.id === 'top-right' ? 'top-0 right-0 rounded-bl-2xl border-b border-l' :
                                    corner.id === 'bottom-left' ? 'bottom-0 left-0 rounded-tr-2xl border-t border-r' :
                                    'bottom-0 right-0 rounded-tl-2xl border-t border-l'
                                  }`}
                                  aria-pressed={isActive}
                                  aria-label={translate(corner.labelKey)}
                                >
                                  <div className={`w-2.5 h-2.5 rounded-full ${
                                    isActive
                                      ? 'bg-[var(--neon-glow-color)] ct-glow shadow-[0_0_8px_var(--neon-glow-color)]'
                                      : 'bg-[var(--ct-bg-subtle)]'
                                  }`} />
                                </button>
                              );
                            })}
                          </div>

                          <div className="flex-1 space-y-4 w-full">
                            <div>
                              <h4 className="text-sm font-medium text-[var(--ct-text-strong)] mb-1">{translate('general_hotspots_corners')}</h4>
                              <p className="text-xs text-[var(--ct-text-3)] leading-relaxed">{translate('general_hotspots_corners_desc')}</p>
                            </div>

                            <div className="space-y-2 pt-2 border-t border-[var(--ct-border-1)]">
                              <div className="flex justify-between items-center">
                                <span className="text-sm font-medium text-[var(--ct-text-strong)]">{translate('general_hotspots_delay')}</span>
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
                                  // The IPC restarts the polling loop: defer it so
                                  // dragging the slider does not fire on every tick.
                                  if (hotspotDelayTimerRef.current) clearTimeout(hotspotDelayTimerRef.current);
                                  hotspotDelayTimerRef.current = setTimeout(() => {
                                    hotspotDelayTimerRef.current = null;
                                    if (isElectron) {
                                      window.electronAPI!.setHotspots(config.hotspotCorners || [], val);
                                    }
                                  }, 300);
                                }}
                                className="w-full accent-[var(--neon-glow-color)] h-1 bg-[var(--ct-fill-2)] rounded-full appearance-none outline-none [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:bg-[var(--neon-glow-color)] [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:ct-glow shadow-[0_0_10px_var(--neon-glow-color-raw)] cursor-pointer mt-3"
                              />
                              <p className="text-[10px] text-[var(--ct-text-3)] text-right mt-1">{translate('general_hotspots_delay_desc')}</p>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
  );
}
