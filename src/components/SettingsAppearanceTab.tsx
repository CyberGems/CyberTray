/**
 * Settings tab: appearance. Layout, view mode, icon sort order, accent,
 * background presets and the launch sound. Pure presentation: every
 * change flows through the config handlers the panel passes in.
 */
import { Check, Grid, Image as ImageIcon, Layers, LayoutGrid, List as ListIcon, Palette, Upload } from 'lucide-react';
import Toggle from './Toggle';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { translate } from '../locales';
import { BackgroundPreset, SectionHead } from './SettingsPrimitives';
import { useSettingsSearchGroupHidden, useSettingsSearchHidden } from './SettingsSearchContext';
import { normalizeSurfaceTheme, resolveIconOnly, type CyberTrayConfig } from '../lib/configDefaults';
import { ACCENT_TINTS, accentTintColor, normalizeAccentTint } from '../lib/accentTints';
import { rovingTargetId } from '../lib/rovingKeyboard';
import ThemePreviewCard from './ThemePreviewCard';
import type { TooltipAnchorEvent } from '../lib/useTooltipManager';
import type { SliderPeekHandlers } from '../lib/appearancePeek';

interface SettingsAppearanceTabProps {
  config: CyberTrayConfig;
  handleUpdateConfigSetting: (keyOrUpdates: string | Record<string, unknown>, value?: unknown) => void | Promise<void>;
  playCyberBeep: () => void;
  setViewMode: (v: 'grid' | 'list') => void;
  setIconSortOrder: (v: 'alpha' | 'recent' | 'added') => void;
  setTempBgPath: (v: string) => void;
  viewMode: 'grid' | 'list';
  iconSortOrder: 'alpha' | 'recent' | 'added';
  tempBgPath: string;
  handleApplyCustomBg: () => void;
  handleBrowseBgImage: () => void;
  showTooltip?: (event: TooltipAnchorEvent, text: string, subText?: string, borderColor?: string) => void;
  hideTooltip?: () => void;
  onPreview?: (target: HTMLElement) => void;
  peekHandlers?: SliderPeekHandlers;
}


const SURFACE_THEMES = [
  ['default', 'app_surface_default'],
  ['gray', 'app_surface_gray'],
  ['light', 'app_surface_light'],
] as const;

const TINT_IDS = ACCENT_TINTS.map((tint) => tint.id);

function moveInRadiogroup(
  event: ReactKeyboardEvent<HTMLDivElement>,
  ids: readonly string[],
  currentId: string,
  attr: string,
) {
  const nextId = rovingTargetId(event.key, ids, currentId);
  if (!nextId) return;
  event.preventDefault();
  const target = event.currentTarget.querySelector<HTMLElement>(`[data-${attr}="${nextId}"]`);
  if (target) {
    target.focus();
    target.click();
  }
}

export default function SettingsAppearanceTab({
  config,
  handleUpdateConfigSetting,
  playCyberBeep,
  setViewMode,
  setIconSortOrder,
  setTempBgPath,
  viewMode,
  iconSortOrder,
  tempBgPath,
  handleApplyCustomBg,
  handleBrowseBgImage,
  showTooltip,
  hideTooltip,
  onPreview,
  peekHandlers,
}: SettingsAppearanceTabProps) {
  const surfaceTheme = normalizeSurfaceTheme(config.surfaceTheme);
  const iconOnlyState = resolveIconOnly(config);
  const activeTint = normalizeAccentTint(config.theme);
  const surfaceHidden = useSettingsSearchHidden('appearance.surface');
  const layoutHidden = useSettingsSearchGroupHidden(['appearance.iconSize', 'appearance.viewMode', 'appearance.sortOrder']);
  const iconSizeHidden = useSettingsSearchHidden('appearance.iconSize');
  const viewModeHidden = useSettingsSearchHidden('appearance.viewMode');
  const sortOrderHidden = useSettingsSearchHidden('appearance.sortOrder');
  const accentHidden = useSettingsSearchHidden('appearance.accent');
  const bgTypeHidden = useSettingsSearchHidden('appearance.bgType');
  const gradientsHidden = useSettingsSearchHidden('appearance.bgGradients');
  const imagesHidden = useSettingsSearchHidden('appearance.bgImages');
  const opacityHidden = useSettingsSearchHidden('appearance.opacity');
  const blurHidden = useSettingsSearchHidden('appearance.blur');
  const slidersHidden = useSettingsSearchGroupHidden(['appearance.opacity', 'appearance.blur']);

  return (

                  <div className="space-y-8 text-xs">

                    {!(surfaceHidden && accentHidden) && (
                    <div data-appearance-card className="bg-[var(--ct-surface-3)] p-4 rounded-xl border border-[var(--ct-border-1)] space-y-4">
                      {!surfaceHidden && (
                      <div data-settings-search-unit="appearance.surface">
                        <SectionHead icon={Layers} title={translate('app_surface_title')} desc={translate('app_surface_desc')} />
                        <div
                          className="grid grid-cols-3 gap-3"
                          role="radiogroup"
                          aria-label={translate('app_surface_title')}
                          onKeyDown={(e) => moveInRadiogroup(e, SURFACE_THEMES.map(([id]) => id), surfaceTheme, 'theme-card')}
                        >
                          {SURFACE_THEMES.map(([id, key]) => (
                            <ThemePreviewCard
                              key={id}
                              id={id}
                              caption={translate(key)}
                              activeTint={activeTint}
                              selected={surfaceTheme === id}
                              onSelect={() => handleUpdateConfigSetting('surfaceTheme', id)}
                              onPreview={onPreview}
                            />
                          ))}
                        </div>
                      </div>
                      )}

                      {!surfaceHidden && !accentHidden && <div className="h-px bg-[var(--ct-bg-elevated)]" aria-hidden="true" />}

                      {!accentHidden && (
                      <div data-settings-search-unit="appearance.accent">
                        <SectionHead icon={Palette} title={translate('app_theme_presets')} desc={translate('app_theme_presets_desc')} />
                        <div
                          className="flex flex-wrap items-center justify-center gap-3"
                          role="radiogroup"
                          aria-label={translate('app_theme_presets')}
                          onKeyDown={(e) => moveInRadiogroup(e, TINT_IDS, activeTint, 'tint-id')}
                        >
                          {ACCENT_TINTS.map((tint) => {
                            const label = translate(tint.labelKey);
                            const selected = activeTint === tint.id;
                            return (
                              <button
                                key={tint.id}
                                type="button"
                                role="radio"
                                aria-checked={selected}
                                aria-label={label}
                                tabIndex={selected ? 0 : -1}
                                data-tint-id={tint.id}
                                onClick={(event) => { onPreview?.(event.currentTarget); handleUpdateConfigSetting('theme', tint.id); hideTooltip?.(); }}
                                onMouseEnter={(e) => showTooltip?.(e, label)}
                                onMouseLeave={() => hideTooltip?.()}
                                onFocus={(e) => showTooltip?.(e, label)}
                                onBlur={() => hideTooltip?.()}
                                className={`relative flex h-9 w-9 items-center justify-center rounded-full border transition-all cursor-pointer ${
                                  selected
                                    ? 'border-[var(--neon-glow-color)] ring-2 ring-[var(--neon-glow-color)] ct-glow shadow-[0_0_10px_var(--neon-glow-color-raw)]'
                                    : 'border-transparent hover:border-[var(--ct-border-muted)]'
                                }`}
                              >
                                <span
                                  className="flex h-6 w-6 items-center justify-center rounded-full border border-black/20"
                                  style={{ backgroundColor: accentTintColor(tint.id, surfaceTheme) }}
                                  aria-hidden="true"
                                >
                                  {selected && <Check className="h-3.5 w-3.5 text-[var(--ct-on-neon)]" strokeWidth={3} />}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      )}
                    </div>
                    )}

                    {!layoutHidden && (
                    <div className="bg-[var(--ct-surface-3)] p-4 rounded-xl border border-[var(--ct-border-1)] space-y-4">
                      <SectionHead icon={LayoutGrid} title={translate('app_layout')} desc={translate('app_layout_desc')} />

                      {!iconSizeHidden && (
                      <div data-settings-search-unit="appearance.iconSize">
                        <div className="flex justify-between items-center mb-2">
                          <h5 className="font-cyber font-bold text-[var(--ct-text-strong)] text-[13px] tracking-wider">{translate('app_icon_size')}</h5>
                          <span className="text-xs font-mono text-[var(--neon-glow-color)]">{config.iconSize}px</span>
                        </div>
                        <input
                          type="range"
                          min={40}
                          max={90}
                          value={config.iconSize}
                          aria-label={translate('app_icon_size')}
                          {...peekHandlers}
                          onChange={(e) => handleUpdateConfigSetting('iconSize', parseInt(e.target.value, 10))}
                          className="w-full accent-[var(--neon-glow-color)] h-1 bg-[var(--ct-bg-elevated)] rounded-full cursor-pointer"
                        />
                      </div>
                      )}

                      {!viewModeHidden && (
                      <div data-settings-search-unit="appearance.viewMode" className={iconSizeHidden ? '' : 'pt-2 border-t border-[var(--ct-border-elevated)]'}>
                        <h5 className="font-cyber font-bold text-[var(--ct-text-strong)] text-[13px] tracking-wider mb-2">{translate('app_view_mode')}</h5>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => { setViewMode('grid'); playCyberBeep(); }}
                            aria-pressed={viewMode === 'grid'}
                            className={`py-2 px-3 border rounded-lg text-xs font-cyber font-bold flex items-center justify-center gap-2 cursor-pointer ${
                              viewMode === 'grid'
                                ? 'border-[var(--neon-glow-color)] text-[var(--ct-text)] bg-[var(--ct-bg-elevated)]'
                                : 'border-[var(--ct-border-elevated)] text-[var(--ct-text-3)] hover:border-[var(--ct-border-raised)]'
                            }`}
                          >
                            <Grid className="w-3.5 h-3.5" aria-hidden="true" />
                            {translate('view_mode_grid')}
                          </button>
                          <button
                            type="button"
                            onClick={() => { setViewMode('list'); playCyberBeep(); }}
                            aria-pressed={viewMode === 'list'}
                            className={`py-2 px-3 border rounded-lg text-xs font-cyber font-bold flex items-center justify-center gap-2 cursor-pointer ${
                              viewMode === 'list'
                                ? 'border-[var(--neon-glow-color)] text-[var(--ct-text)] bg-[var(--ct-bg-elevated)]'
                                : 'border-[var(--ct-border-elevated)] text-[var(--ct-text-3)] hover:border-[var(--ct-border-raised)]'
                            }`}
                          >
                            <ListIcon className="w-3.5 h-3.5" aria-hidden="true" />
                            {translate('view_mode_list')}
                          </button>
                        </div>
                      </div>
                      )}

                      {/* Modo compacto: interruptor aparte del selector Cuadrícula/Lista.
                          Oculta el texto de las tarjetas; el nombre queda en el tooltip. */}
                      {!viewModeHidden && (
                      <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--ct-border-elevated)]">
                        <div className="min-w-0">
                          <span className="block text-xs font-cyber font-bold text-[var(--ct-text-strong)]">{translate('view_mode_icons')}</span>
                          <span className="block text-[10.5px] text-[var(--ct-text-3)] leading-snug">{translate('view_mode_icons_tooltip')}</span>
                        </div>
                        <Toggle
                          on={iconOnlyState}
                          onClick={() => {
                            const next = !iconOnlyState;
                            handleUpdateConfigSetting({
                              iconOnly: next,
                              iconOnlyBySurface: { ...(config.iconOnlyBySurface || {}), [surfaceTheme]: next },
                            });
                            playCyberBeep();
                          }}
                          colorClass="bg-[var(--neon-glow-color)]"
                          ringClass="ring-[var(--neon-glow-color)]"
                          ariaLabel={translate('view_mode_icons')}
                        />
                      </div>
                      )}

                      {!sortOrderHidden && (
                      <div data-settings-search-unit="appearance.sortOrder" className={iconSizeHidden && viewModeHidden ? '' : 'pt-2 border-t border-[var(--ct-border-elevated)]'}>
                        <h5 className="font-cyber font-bold text-[var(--ct-text-strong)] text-[13px] tracking-wider mb-2">{translate('app_sort_order')}</h5>
                        <div className="grid grid-cols-3 gap-1.5">
                          {([
                            ['alpha', 'sort_alpha'],
                            ['recent', 'sort_recent'],
                            ['added', 'sort_added'],
                          ] as const).map(([id, key]) => (
                            <button
                              key={id}
                              type="button"
                              onClick={() => { setIconSortOrder(id); playCyberBeep(); }}
                              aria-pressed={iconSortOrder === id}
                              onMouseEnter={(e) => {
                                if (e.currentTarget.scrollWidth > e.currentTarget.clientWidth) {
                                  showTooltip?.(e, translate(key));
                                }
                              }}
                              onMouseLeave={() => hideTooltip?.()}
                              className={`py-2 px-2 border rounded-lg text-center text-[11.5px] font-cyber font-bold truncate cursor-pointer ${
                                iconSortOrder === id
                                  ? 'border-[var(--neon-glow-color)] text-[var(--ct-text)] bg-[var(--ct-bg-elevated)]'
                                  : 'border-[var(--ct-border-elevated)] text-[var(--ct-text-3)] hover:border-[var(--ct-border-raised)]'
                              }`}
                            >
                              {translate(key)}
                            </button>
                          ))}
                        </div>
                      </div>
                      )}
                    </div>
                    )}
                    {/* Selector de Tipo de Fondo. Both types render under every
                        surface: gradients have Light variants and images get a
                        paler treatment in Light (see App background layer). */}
                    {!bgTypeHidden && (
                    <div data-settings-search-unit="appearance.bgType" className="bg-[var(--ct-surface-3)] p-4 rounded-xl border border-[var(--ct-border-1)]">
                      <SectionHead icon={ImageIcon} title={translate('app_bg_type')} desc={translate('app_bg_type_desc')} />
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          { id: 'gradient', name: translate('app_bg_type_gradient'), icon: Palette },
                          { id: 'image', name: translate('app_bg_type_image'), icon: ImageIcon }
                        ].map((type) => (
                          <button
                            key={type.id}
                            onClick={(event) => { onPreview?.(event.currentTarget); handleUpdateConfigSetting('bgType', type.id); playCyberBeep(); }}
                            aria-pressed={config.bgType === type.id}
                            className={`py-2 px-3 border rounded-lg text-center text-xs font-cyber font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed ${
                              config.bgType === type.id 
                                ? 'border-[var(--neon-glow-color)] text-[var(--ct-text)] bg-[var(--ct-bg-elevated)] ct-glow shadow-[0_0_8px_var(--neon-glow-color-raw)]'
                                : 'border-[var(--ct-border-elevated)] text-[var(--ct-text-3)] hover:border-[var(--ct-border-raised)]'
                            }`}
                          >
                            <type.icon className="w-3.5 h-3.5" />
                            {type.name}
                          </button>
                        ))}
                      </div>
                    </div>
                    )}

                    {/* Controles Dinámicos Según Tipo de Fondo */}
                    {config.bgType === 'gradient' && !gradientsHidden && (
                      <div data-settings-search-unit="appearance.bgGradients" className="bg-[var(--ct-surface-3)] p-4 rounded-xl border border-[var(--ct-border-1)] space-y-3">
                        <SectionHead icon={Palette} title={translate('app_bg_gradients')} desc={translate('app_bg_gradients_desc')} />
                        <div className="grid grid-cols-2 gap-3">
                          {[
                            { id: 'preset-1', name: translate('app_bg_gradient_cyan'), css: 'preset-gradient-1 border-[var(--ct-info-border-800)]', lightCss: 'preset-gradient-1 border-[var(--ct-info-border-700)]' },
                            { id: 'preset-2', name: translate('app_bg_gradient_purple'), css: 'preset-gradient-2 border-[var(--ct-violet-border-800)]', lightCss: 'preset-gradient-2 border-[var(--ct-violet-border-700)]' },
                            { id: 'preset-3', name: translate('app_bg_gradient_amber'), css: 'preset-gradient-3 border-[var(--ct-warning-border-800)]', lightCss: 'preset-gradient-3 border-[var(--ct-warning-border-700)]' },
                            { id: 'preset-4', name: translate('app_bg_gradient_crimson'), css: 'preset-gradient-4 border-[var(--ct-danger-border-950)]', lightCss: 'preset-gradient-4 border-[var(--ct-danger-border-700)]' }
                          ].map((gradient) => (
                            <button
                              key={gradient.id}
                              data-bg-gradient={gradient.id}
                              onClick={(event) => { onPreview?.(event.currentTarget); handleUpdateConfigSetting('bgGradient', gradient.id); playCyberBeep(); }}
                              aria-pressed={config.bgGradient === gradient.id}
                              className={`h-16 rounded-xl border flex flex-col justify-end p-2.5 text-left transition-all relative overflow-hidden cursor-pointer group ${surfaceTheme === 'light' ? gradient.lightCss : gradient.css} ${
                                config.bgGradient === gradient.id 
                                  ? 'ring-2 ring-[var(--neon-glow-color)] border-white scale-[1.02] ct-glow shadow-[0_0_10px_var(--neon-glow-color-raw)]' 
                                  : 'hover:scale-[1.01]'
                              }`}
                            >
                              <span className={`text-[10px] font-cyber font-extrabold tracking-widest group-hover:text-[var(--neon-glow-color)] transition-colors ${surfaceTheme === 'light' ? 'text-[var(--ct-text-5)]' : 'text-[var(--ct-text)]'}`}>{gradient.name}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {config.bgType === 'image' && !imagesHidden && (
                      <div data-settings-search-unit="appearance.bgImages" className="bg-[var(--ct-surface-3)] p-4 rounded-xl border border-[var(--ct-border-1)] space-y-4">
                        <SectionHead icon={ImageIcon} title={translate('app_bg_preset_images')} desc={translate('app_bg_preset_images_desc')} />
                        
                        {/* Presets Grid */}
                        <div className="grid grid-cols-2 gap-3">
                          {[
                            { id: 'preset-1', name: translate('preset_cyan'), path: `backgrounds/cyber_bg_${surfaceTheme === 'light' ? 'light_' : ''}1.png` },
                            { id: 'preset-2', name: translate('preset_purple'), path: `backgrounds/cyber_bg_${surfaceTheme === 'light' ? 'light_' : ''}2.png` },
                            { id: 'preset-3', name: translate('preset_amber'), path: `backgrounds/cyber_bg_${surfaceTheme === 'light' ? 'light_' : ''}3.png` },
                            { id: 'preset-4', name: translate('preset_emerald'), path: `backgrounds/cyber_bg_${surfaceTheme === 'light' ? 'light_' : ''}4.png` }
                          ].map((img) => (
                            <BackgroundPreset
                              key={img.id}
                              id={img.id}
                              name={img.name}
                              path={img.path}
                              selected={config.bgImage === img.id}
                              onSelect={() => { handleUpdateConfigSetting('bgImage', img.id); playCyberBeep(); }}
                              onPreview={onPreview}
                            />
                          ))}
                        </div>

                        {/* Custom Background Image selection */}
                        <div className="border-t border-[var(--ct-border-elevated)] pt-3">
                          <h5 className="font-cyber font-bold text-[var(--ct-text)] text-[10px] tracking-wider mb-1">{translate('app_bg_custom')}</h5>
                          <p className="text-xs text-[var(--ct-text-3)] mb-2">{translate('app_bg_custom_desc')}</p>
                          
                          <div className="flex gap-2">
                            <input
                              type="text"
                              aria-label={translate('app_bg_custom')}
                              value={tempBgPath}
                              onChange={(e) => setTempBgPath(e.target.value)}
                              onKeyDown={(e) => { if (e.key === 'Enter') handleApplyCustomBg(); }}
                              placeholder={translate('app_bg_custom_placeholder')}
                              className="flex-1 bg-[var(--ct-bg-deep)] border border-[var(--ct-border-elevated)] rounded-lg px-3 py-2 text-[var(--ct-text)] focus:outline-none focus:ring-1 focus:ring-[var(--neon-glow-color)] text-xs font-mono"
                            />
                            <button
                              onClick={handleBrowseBgImage}
                              className="px-3 bg-[var(--ct-fill-1)] hover:bg-[var(--ct-fill-2)] border border-[var(--ct-border-2)] text-[var(--ct-text-2)] rounded-lg font-bold text-xs transition-all cursor-pointer flex items-center gap-1.5"
                            >
                              <Upload className="w-3.5 h-3.5" />
                              {translate('app_bg_browse')}
                            </button>
                            <button
                              onClick={handleApplyCustomBg}
                              className="px-4.5 bg-[var(--neon-glow-color-raw)] hover:bg-[var(--neon-glow-color)] text-[var(--neon-glow-color)] hover:text-[var(--ct-on-neon)] font-cyber font-bold tracking-widest text-[10px] rounded-lg border border-[var(--neon-glow-border)] transition-all cursor-pointer"
                            >
                              {translate('app_bg_apply')}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Sliders de Transparencia y/o Desenfoque */}
                    {!slidersHidden && (
                      <div className="bg-[var(--ct-surface-3)] p-4 rounded-xl border border-[var(--ct-border-1)] space-y-4">
                        
                        {config.bgType === 'image' && !opacityHidden && (
                          <div data-settings-search-unit="appearance.opacity">
                            <div className="flex justify-between items-center mb-1">
                              <h5 className="font-cyber font-bold text-[var(--ct-text)] text-[13px] tracking-wider">{translate('app_opacity')}</h5>
                              <span className="text-[var(--neon-glow-color)] font-bold">{config.opacity}%</span>
                            </div>
                            <p className="text-xs text-[var(--ct-text-3)] mb-2">{translate('app_opacity_desc')}</p>
                            <input
                              type="range"
                              min="10"
                              max="100"
                              value={config.opacity}
                              aria-label={translate('app_opacity')}
                              {...peekHandlers}
                              onChange={(e) => handleUpdateConfigSetting('opacity', parseInt(e.target.value))}
                              className="w-full accent-[var(--neon-glow-color)] h-1 bg-[var(--ct-bg-elevated)] rounded-lg cursor-pointer"
                            />
                          </div>
                        )}

                        {!blurHidden && (
                        <div data-settings-search-unit="appearance.blur" className={config.bgType === 'image' && !opacityHidden ? "border-t border-[var(--ct-border-elevated)] pt-3" : ""}>
                          <div className="flex justify-between items-center mb-1">
                            <h5 className="font-cyber font-bold text-[var(--ct-text)] text-[13px] tracking-wider">{translate('app_blur')}</h5>
                            <span className="text-[var(--neon-glow-color)] font-bold">{config.blurLevel}px</span>
                          </div>
                          <p className="text-xs text-[var(--ct-text-3)] mb-2">{translate('app_blur_desc')}</p>
                          <input
                            type="range"
                            min="0"
                            max="40"
                            value={config.blurLevel}
                              aria-label={translate('app_blur')}
                            {...peekHandlers}
                            onChange={(e) => handleUpdateConfigSetting('blurLevel', parseInt(e.target.value))}
                            className="w-full accent-[var(--neon-glow-color)] h-1 bg-[var(--ct-bg-elevated)] rounded-lg cursor-pointer"
                          />
                        </div>
                        )}

                      </div>
                    )}

                  </div>
                
  );
}
