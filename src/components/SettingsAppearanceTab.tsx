/**
 * Settings tab: appearance. Layout, view mode, icon sort order, accent,
 * background presets and the launch sound. Pure presentation: every
 * change flows through the config handlers the panel passes in.
 */
import { ArrowUpDown, Droplets, Grid, Image as ImageIcon, LayoutGrid, List as ListIcon, Palette, Upload } from 'lucide-react';
import { translate } from '../locales';
import { BackgroundPreset, SectionHead } from './SettingsPrimitives';
import type { CyberTrayConfig } from '../lib/configDefaults';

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
}: SettingsAppearanceTabProps) {
  return (

                  <div className="space-y-8 text-xs">

                    <div className="bg-black/40 p-4 rounded-xl border border-white/5 space-y-4">
                      <SectionHead icon={LayoutGrid} title={translate('app_layout')} desc={translate('app_layout_desc')} />

                      <div>
                        <div className="flex justify-between items-center mb-2">
                          <h5 className="font-cyber font-bold text-slate-300 text-xs tracking-wider">{translate('app_icon_size')}</h5>
                          <span className="text-xs font-mono text-[var(--neon-glow-color)]">{config.iconSize}px</span>
                        </div>
                        <input
                          type="range"
                          min={40}
                          max={90}
                          value={config.iconSize}
                          aria-label={translate('app_icon_size')}
                          onChange={(e) => handleUpdateConfigSetting('iconSize', parseInt(e.target.value, 10))}
                          className="w-full accent-[var(--neon-glow-color)] h-1 bg-slate-900 rounded-full cursor-pointer"
                        />
                      </div>

                      <div className="pt-2 border-t border-slate-900">
                        <h5 className="font-cyber font-bold text-slate-300 text-xs tracking-wider mb-2">{translate('app_view_mode')}</h5>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => { setViewMode('grid'); playCyberBeep(); }}
                            aria-pressed={viewMode === 'grid'}
                            className={`py-2 px-3 border rounded-lg text-xs font-cyber font-bold flex items-center justify-center gap-2 cursor-pointer ${
                              viewMode === 'grid'
                                ? 'border-[var(--neon-glow-color)] text-white bg-slate-900'
                                : 'border-slate-900 text-slate-500 hover:border-slate-800'
                            }`}
                          >
                            <Grid className="w-3.5 h-3.5" />
                            {translate('view_mode_grid')}
                          </button>
                          <button
                            type="button"
                            onClick={() => { setViewMode('list'); playCyberBeep(); }}
                            aria-pressed={viewMode === 'list'}
                            className={`py-2 px-3 border rounded-lg text-xs font-cyber font-bold flex items-center justify-center gap-2 cursor-pointer ${
                              viewMode === 'list'
                                ? 'border-[var(--neon-glow-color)] text-white bg-slate-900'
                                : 'border-slate-900 text-slate-500 hover:border-slate-800'
                            }`}
                          >
                            <ListIcon className="w-3.5 h-3.5" />
                            {translate('view_mode_list')}
                          </button>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-900">
                        <h5 className="font-cyber font-bold text-slate-300 text-xs tracking-wider mb-2">{translate('app_sort_order')}</h5>
                        <div className="flex flex-col gap-1">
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
                              className={`py-1.5 px-3 border rounded-lg text-left text-xs font-cyber font-bold flex items-center gap-2 cursor-pointer ${
                                iconSortOrder === id
                                  ? 'border-[var(--neon-glow-color)] text-white bg-slate-900'
                                  : 'border-slate-900 text-slate-500 hover:border-slate-800'
                              }`}
                            >
                              <ArrowUpDown className="w-3 h-3" />
                              {translate(key)}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                    
                    {/* Presets de Color */}
                    <div className="bg-black/40 p-4 rounded-xl border border-white/5">
                      <SectionHead icon={Palette} title={translate('app_theme_presets')} desc={translate('app_theme_presets_desc')} />
                      
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {[
                          { id: 'cyan', name: translate('preset_cyan'), color: 'text-cyan-400 bg-cyan-950/15' },
                          { id: 'purple', name: translate('preset_purple'), color: 'text-purple-400 bg-purple-950/15' },
                          { id: 'amber', name: translate('preset_amber'), color: 'text-amber-500 bg-amber-950/15' },
                          { id: 'crimson', name: translate('preset_crimson'), color: 'text-red-500 bg-red-950/15' },
                          { id: 'emerald', name: translate('preset_emerald'), color: 'text-emerald-400 bg-emerald-950/15' },
                        ].map((preset) => (
                          <button
                            key={preset.id}
                            onClick={() => handleUpdateConfigSetting('theme', preset.id)}
                            aria-pressed={config.theme === preset.id}
                            className={`py-2 px-3 border rounded-lg text-left text-xs font-cyber font-bold flex items-center justify-between cursor-pointer ${config.theme === preset.id ? 'border-[var(--neon-glow-color)] text-white bg-slate-900 shadow-[0_0_8px_var(--neon-glow-color-raw)]' : 'border-slate-900 text-slate-500 hover:border-slate-800'}`}
                          >
                            <span>{preset.name}</span>
                            <span className={`w-2.5 h-2.5 rounded-full ${preset.id === 'cyan' ? 'bg-cyan-400' : preset.id === 'purple' ? 'bg-purple-400' : preset.id === 'amber' ? 'bg-amber-500' : preset.id === 'crimson' ? 'bg-red-500' : 'bg-emerald-500'}`} />
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Selector de Tipo de Fondo */}
                    <div className="bg-black/40 p-4 rounded-xl border border-white/5">
                      <SectionHead icon={ImageIcon} title={translate('app_bg_type')} />
                      <div className="grid grid-cols-3 gap-2">
                        {[
                          { id: 'solid', name: translate('app_bg_type_solid'), icon: Droplets },
                          { id: 'gradient', name: translate('app_bg_type_gradient'), icon: Palette },
                          { id: 'image', name: translate('app_bg_type_image'), icon: ImageIcon }
                        ].map((type) => (
                          <button
                            key={type.id}
                            onClick={() => { handleUpdateConfigSetting('bgType', type.id); playCyberBeep(); }}
                            aria-pressed={config.bgType === type.id}
                            className={`py-2 px-3 border rounded-lg text-center text-xs font-cyber font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                              config.bgType === type.id 
                                ? 'border-[var(--neon-glow-color)] text-white bg-slate-900 shadow-[0_0_8px_var(--neon-glow-color-raw)]' 
                                : 'border-slate-900 text-slate-500 hover:border-slate-800'
                            }`}
                          >
                            <type.icon className="w-3.5 h-3.5" />
                            {type.name}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Controles Dinámicos Según Tipo de Fondo */}
                    {config.bgType === 'solid' && (
                      <div className="bg-black/40 p-4 rounded-xl border border-white/5 space-y-3">
                        <SectionHead icon={Droplets} title={translate('app_bg_solid_color')} desc={translate('app_bg_solid_color_desc')} />
                        <div className="flex items-center gap-3">
                          <input
                            type="color"
                            aria-label={translate('app_bg_solid_color')}
                            value={config.bgSolidColor || '#070b13'}
                            onChange={(e) => handleUpdateConfigSetting('bgSolidColor', e.target.value)}
                            className="w-10 h-10 rounded border border-slate-800 bg-transparent cursor-pointer"
                          />
                          <input
                            type="text"
                            aria-label={translate('app_bg_solid_color')}
                            value={config.bgSolidColor || '#070b13'}
                            onChange={(e) => handleUpdateConfigSetting('bgSolidColor', e.target.value)}
                            placeholder="#070b13"
                            className="bg-slate-950 border border-slate-900 rounded-lg px-3 py-2 text-white focus:outline-none focus:ring-1 focus:ring-[var(--neon-glow-color)] text-xs font-mono w-28 uppercase"
                          />
                          <button
                            onClick={() => handleUpdateConfigSetting('bgSolidColor', '#070b13')}
                            className="py-1.5 px-3 bg-white/5 hover:bg-white/10 border border-white/10 text-slate-400 hover:text-white rounded-lg text-[10px] font-bold transition-all cursor-pointer"
                          >
                            {translate('app_bg_reset')} (#070B13)
                          </button>
                        </div>
                      </div>
                    )}

                    {config.bgType === 'gradient' && (
                      <div className="bg-black/40 p-4 rounded-xl border border-white/5 space-y-3">
                        <SectionHead icon={Palette} title={translate('app_bg_gradients')} desc={translate('app_bg_gradients_desc')} />
                        <div className="grid grid-cols-2 gap-3">
                          {[
                            { id: 'preset-1', name: translate('app_bg_gradient_cyan'), css: 'bg-gradient-to-br from-[#061826] via-[#070b13] to-[#042f40] border-cyan-800' },
                            { id: 'preset-2', name: translate('app_bg_gradient_purple'), css: 'bg-gradient-to-br from-[#12072b] via-[#070b13] to-[#24083b] border-purple-800' },
                            { id: 'preset-3', name: translate('app_bg_gradient_amber'), css: 'bg-gradient-to-br from-[#1c0d02] via-[#070b13] to-[#3a1a03] border-amber-800' },
                            { id: 'preset-4', name: translate('app_bg_gradient_crimson'), css: 'bg-gradient-to-br from-[#1c0202] via-[#070b13] to-[#3d0303] border-red-950' }
                          ].map((gradient) => (
                            <button
                              key={gradient.id}
                              onClick={() => { handleUpdateConfigSetting('bgGradient', gradient.id); playCyberBeep(); }}
                              aria-pressed={config.bgGradient === gradient.id}
                              className={`h-16 rounded-xl border flex flex-col justify-end p-2.5 text-left transition-all relative overflow-hidden cursor-pointer group ${gradient.css} ${
                                config.bgGradient === gradient.id 
                                  ? 'ring-2 ring-[var(--neon-glow-color)] border-white scale-[1.02] shadow-[0_0_10px_var(--neon-glow-color-raw)]' 
                                  : 'hover:scale-[1.01]'
                              }`}
                            >
                              <span className="text-[9px] font-cyber font-extrabold text-white tracking-widest group-hover:text-[var(--neon-glow-color)] transition-colors">{gradient.name}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {config.bgType === 'image' && (
                      <div className="bg-black/40 p-4 rounded-xl border border-white/5 space-y-4">
                        <SectionHead icon={ImageIcon} title={translate('app_bg_preset_images')} desc={translate('app_bg_preset_images_desc')} />
                        
                        {/* Presets Grid */}
                        <div className="grid grid-cols-2 gap-3">
                          {[
                            { id: 'preset-1', name: translate('preset_cyan'), path: 'backgrounds/cyber_bg_1.png' },
                            { id: 'preset-2', name: translate('preset_purple'), path: 'backgrounds/cyber_bg_2.png' },
                            { id: 'preset-3', name: translate('preset_amber'), path: 'backgrounds/cyber_bg_3.png' },
                            { id: 'preset-4', name: translate('preset_emerald'), path: 'backgrounds/cyber_bg_4.png' }
                          ].map((img) => (
                            <BackgroundPreset
                              key={img.id}
                              id={img.id}
                              name={img.name}
                              path={img.path}
                              selected={config.bgImage === img.id}
                              onSelect={() => { handleUpdateConfigSetting('bgImage', img.id); playCyberBeep(); }}
                            />
                          ))}
                        </div>

                        {/* Custom Background Image selection */}
                        <div className="border-t border-slate-900 pt-3">
                          <h5 className="font-cyber font-bold text-white text-[10px] tracking-wider uppercase mb-1">{translate('app_bg_custom')}</h5>
                          <p className="text-xs text-slate-500 mb-2">{translate('app_bg_custom_desc')}</p>
                          
                          <div className="flex gap-2">
                            <input
                              type="text"
                              aria-label={translate('app_bg_custom')}
                              value={tempBgPath}
                              onChange={(e) => setTempBgPath(e.target.value)}
                              onKeyDown={(e) => { if (e.key === 'Enter') handleApplyCustomBg(); }}
                              placeholder="C:\Users\...\background.png o https://..."
                              className="flex-1 bg-slate-950 border border-slate-900 rounded-lg px-3 py-2 text-white focus:outline-none focus:ring-1 focus:ring-[var(--neon-glow-color)] text-xs font-mono"
                            />
                            <button
                              onClick={handleBrowseBgImage}
                              className="px-3 bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 rounded-lg font-bold text-xs transition-all cursor-pointer flex items-center gap-1.5"
                            >
                              <Upload className="w-3.5 h-3.5" />
                              {translate('app_bg_browse')}
                            </button>
                            <button
                              onClick={handleApplyCustomBg}
                              className="px-4.5 bg-[var(--neon-glow-color-raw)] hover:bg-[var(--neon-glow-color)] text-[var(--neon-glow-color)] hover:text-slate-950 font-cyber font-bold tracking-widest text-[9.5px] rounded-lg border border-[var(--neon-glow-border)] transition-all cursor-pointer"
                            >
                              {translate('app_bg_apply')}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Sliders de Transparencia y/o Desenfoque (visibles en modos de degradado/imagen) */}
                    {(config.bgType === 'image' || config.bgType === 'gradient') && (
                      <div className="bg-black/40 p-4 rounded-xl border border-white/5 space-y-4">
                        
                        {config.bgType === 'image' && (
                          <div>
                            <div className="flex justify-between items-center mb-1">
                              <h5 className="font-cyber font-bold text-white text-xs tracking-wider">{translate('app_opacity')}</h5>
                              <span className="text-[var(--neon-glow-color)] font-bold">{config.opacity}%</span>
                            </div>
                            <p className="text-xs text-slate-500 mb-2">{translate('app_opacity_desc')}</p>
                            <input
                              type="range"
                              min="10"
                              max="100"
                              value={config.opacity}
                              aria-label={translate('app_opacity')}
                              onChange={(e) => handleUpdateConfigSetting('opacity', parseInt(e.target.value))}
                              className="w-full accent-[var(--neon-glow-color)] h-1 bg-slate-900 rounded-lg cursor-pointer"
                            />
                          </div>
                        )}

                        <div className={config.bgType === 'image' ? "border-t border-slate-900 pt-3" : ""}>
                          <div className="flex justify-between items-center mb-1">
                            <h5 className="font-cyber font-bold text-white text-xs tracking-wider">{translate('app_blur')}</h5>
                            <span className="text-[var(--neon-glow-color)] font-bold">{config.blurLevel}px</span>
                          </div>
                          <p className="text-xs text-slate-500 mb-2">{translate('app_blur_desc')}</p>
                          <input
                            type="range"
                            min="0"
                            max="40"
                            value={config.blurLevel}
                              aria-label={translate('app_blur')}
                            onChange={(e) => handleUpdateConfigSetting('blurLevel', parseInt(e.target.value))}
                            className="w-full accent-[var(--neon-glow-color)] h-1 bg-slate-900 rounded-lg cursor-pointer"
                          />
                        </div>

                      </div>
                    )}

                  </div>
                
  );
}
