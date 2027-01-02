/**
 * Settings search model (see ../SUITE-SETTINGS.md).
 *
 * The registry lists every searchable settings unit by a stable id, the tab it
 * belongs to and the catalog keys for its label, description and related
 * option labels. Matching uses only catalog copy, never current values, file
 * paths, user names or secrets. The panel renders real controls and filters
 * them in place; this module stays pure so it can be unit tested directly.
 */
import type { TranslationKey } from '../locales';

export type SettingsSearchTab = 'general' | 'appearance' | 'shortcuts' | 'backups';

export type SettingsSearchRequirement = 'desktop' | 'autoUpdates' | 'watcher' | 'gradientBackground' | 'imageBackground';

export interface SettingsSearchAvailability {
  isDesktop: boolean;
  supportsAutoUpdates: boolean;
  watcherEnabled: boolean;
  bgType: string;
}

export interface SettingsSearchEntry {
  id: string;
  tab: SettingsSearchTab;
  labelKey: TranslationKey;
  descKey?: TranslationKey;
  extraKeys?: TranslationKey[];
  requires?: SettingsSearchRequirement;
}

export const SETTINGS_SEARCH_TAB_KEYS: Record<SettingsSearchTab, TranslationKey> = {
  general: 'tab_general',
  appearance: 'tab_appearance',
  shortcuts: 'tab_shortcuts',
  backups: 'tab_backups',
};

/**
 * One-line purpose shown under each tab heading. The shortcuts and backups
 * tabs reuse the intro sentences their panels used to render themselves.
 */
export const SETTINGS_TAB_DESCRIPTION_KEYS: Record<SettingsSearchTab, TranslationKey> = {
  general: 'tab_general_desc',
  appearance: 'tab_appearance_desc',
  shortcuts: 'sys_backup_desc',
  backups: 'backup_desc',
};

export const SETTINGS_SEARCH_TAB_ORDER: readonly SettingsSearchTab[] = [
  'general',
  'appearance',
  'shortcuts',
  'backups',
];

export const SETTINGS_SEARCH_ENTRIES: readonly SettingsSearchEntry[] = [
  // General
  { id: 'general.language', tab: 'general', labelKey: 'general_language', descKey: 'general_language_desc' },
  {
    id: 'general.monitor',
    tab: 'general',
    labelKey: 'general_monitor',
    descKey: 'general_monitor_desc',
    extraKeys: ['general_monitor_follow', 'general_monitor_follow_tag', 'general_monitor_primary', 'general_monitor_loading'],
  },
  {
    id: 'general.shortcut',
    tab: 'general',
    labelKey: 'general_shortcut',
    descKey: 'general_shortcut_desc',
    extraKeys: [
      'general_shortcut_none',
      'general_shortcut_record_btn',
      'general_shortcut_reset',
      'general_shortcut_reset_desc',
      'general_shortcut_clear',
      'general_shortcut_clear_desc',
      'general_shortcut_rec',
      'general_shortcut_cleared_hint',
      'general_shortcut_invalid',
      'general_shortcut_conflict',
    ],
  },
  {
    id: 'general.onboarding',
    tab: 'general',
    labelKey: 'onboarding_replay',
    descKey: 'onboarding_replay_desc',
    extraKeys: ['onboarding_replay_btn'],
  },
  {
    id: 'general.hideOnBlur',
    tab: 'general',
    labelKey: 'general_hide_on_blur',
    descKey: 'general_hide_on_blur_desc',
    extraKeys: ['general_hide_on_blur_pinned_note'],
  },
  { id: 'general.alwaysOnTop', tab: 'general', labelKey: 'general_always_on_top', descKey: 'general_always_on_top_desc' },
  { id: 'general.hideOnDeadZone', tab: 'general', labelKey: 'general_hide_on_dead_zone', descKey: 'general_hide_on_dead_zone_desc' },
  { id: 'general.showTaskbar', tab: 'general', labelKey: 'general_show_taskbar', descKey: 'general_show_taskbar_desc' },
  { id: 'general.autoLaunch', tab: 'general', labelKey: 'sys_startup', descKey: 'sys_startup_desc' },
  { id: 'general.autoUpdates', tab: 'general', labelKey: 'about_auto_updates', descKey: 'about_auto_updates_desc', requires: 'autoUpdates' },
  { id: 'general.watcher', tab: 'general', labelKey: 'watcher_title', descKey: 'watcher_desc' },
  {
    id: 'general.watcherDesktop',
    tab: 'general',
    labelKey: 'watcher_desktop',
    descKey: 'watcher_desktop_desc',
    requires: 'watcher',
  },
  {
    id: 'general.watcherStartMenu',
    tab: 'general',
    labelKey: 'watcher_start_menu',
    descKey: 'watcher_start_menu_desc',
    requires: 'watcher',
  },
  {
    id: 'general.watcherStore',
    tab: 'general',
    labelKey: 'watcher_store',
    descKey: 'watcher_store_desc',
    requires: 'watcher',
  },
  {
    id: 'general.watcherPrompt',
    tab: 'general',
    labelKey: 'watcher_prompt_seconds',
    descKey: 'watcher_prompt_seconds_desc',
    extraKeys: ['watcher_restart_note'],
    requires: 'watcher',
  },
  {
    id: 'general.hotspots',
    tab: 'general',
    labelKey: 'general_hotspots',
    extraKeys: [
      'general_hotspots_corners',
      'general_hotspots_corners_desc',
      'general_hotspots_delay',
      'general_hotspots_delay_desc',
      'hotspot_corner_top_left',
      'hotspot_corner_top_right',
      'hotspot_corner_bottom_left',
      'hotspot_corner_bottom_right',
    ],
  },
  {
    id: 'general.sound',
    tab: 'general',
    labelKey: 'settings_sound_launch_enable',
    descKey: 'settings_sound_launch_enable_desc',
    extraKeys: [
      'settings_sound_launch_path',
      'settings_sound_launch_path_desc',
      'settings_sound_launch_browse',
      'settings_sound_launch_preview',
      'settings_sound_launch_reset',
      'settings_sound_default_label',
    ],
  },

  // Appearance
  {
    id: 'appearance.surface',
    tab: 'appearance',
    labelKey: 'app_surface_title',
    descKey: 'app_surface_desc',
    extraKeys: ['app_surface_default', 'app_surface_gray', 'app_surface_light'],
  },
  {
    id: 'appearance.accent',
    tab: 'appearance',
    labelKey: 'app_theme_presets',
    descKey: 'app_theme_presets_desc',
    extraKeys: [
      'preset_cyan',
      'preset_blue',
      'preset_violet',
      'preset_pink',
      'preset_rose',
      'preset_red',
      'preset_coral',
      'preset_amber',
      'preset_green',
      'preset_silver',
    ],
  },
  {
    id: 'appearance.iconSize',
    tab: 'appearance',
    labelKey: 'app_icon_size',
    extraKeys: ['app_layout', 'app_layout_desc'],
  },
  {
    id: 'appearance.viewMode',
    tab: 'appearance',
    labelKey: 'app_view_mode',
    extraKeys: ['view_mode_grid', 'view_mode_list', 'view_mode_icons', 'view_mode_icons_tooltip', 'app_layout', 'app_layout_desc'],
  },
  {
    id: 'appearance.sortOrder',
    tab: 'appearance',
    labelKey: 'app_sort_order',
    extraKeys: ['sort_alpha', 'sort_recent', 'sort_added', 'app_layout', 'app_layout_desc'],
  },
  {
    id: 'appearance.bgType',
    tab: 'appearance',
    labelKey: 'app_bg_type',
    extraKeys: ['app_bg_type_gradient', 'app_bg_type_image'],
  },
  {
    id: 'appearance.bgGradients',
    tab: 'appearance',
    labelKey: 'app_bg_gradients',
    descKey: 'app_bg_gradients_desc',
    extraKeys: ['app_bg_gradient_cyan', 'app_bg_gradient_purple', 'app_bg_gradient_amber', 'app_bg_gradient_crimson'],
    requires: 'gradientBackground',
  },
  {
    id: 'appearance.bgImages',
    tab: 'appearance',
    labelKey: 'app_bg_preset_images',
    descKey: 'app_bg_preset_images_desc',
    extraKeys: [
      'app_bg_custom',
      'app_bg_custom_desc',
      'app_bg_custom_placeholder',
      'app_bg_browse',
      'app_bg_apply',
      'preset_cyan',
      'preset_purple',
      'preset_amber',
      'preset_emerald',
    ],
    requires: 'imageBackground',
  },
  {
    id: 'appearance.opacity',
    tab: 'appearance',
    labelKey: 'app_opacity',
    descKey: 'app_opacity_desc',
    requires: 'imageBackground',
  },
  { id: 'appearance.blur', tab: 'appearance', labelKey: 'app_blur', descKey: 'app_blur_desc' },

  // Backup and data
  {
    id: 'shortcuts.importOpen',
    tab: 'shortcuts',
    labelKey: 'import_open_title',
    descKey: 'import_open_desc',
    extraKeys: ['import_section', 'import_open_btn'],
  },
  {
    id: 'shortcuts.importAuto',
    tab: 'shortcuts',
    labelKey: 'import_auto_title',
    descKey: 'import_auto_desc',
    extraKeys: ['import_section'],
  },
  {
    id: 'shortcuts.export',
    tab: 'shortcuts',
    labelKey: 'sys_export_title',
    descKey: 'sys_export_desc',
    extraKeys: ['backup_section_backup', 'sys_export_btn'],
  },
  {
    id: 'shortcuts.import',
    tab: 'shortcuts',
    labelKey: 'sys_import_title',
    descKey: 'sys_import_desc',
    extraKeys: ['backup_section_backup', 'sys_import_btn'],
  },
  {
    id: 'shortcuts.dataFolder',
    tab: 'shortcuts',
    labelKey: 'sys_data_dir_title',
    descKey: 'sys_data_dir_desc',
    extraKeys: ['backup_section_storage', 'sys_data_dir_btn'],
  },
  {
    id: 'shortcuts.diagnostics',
    tab: 'shortcuts',
    labelKey: 'sys_diag_title',
    descKey: 'sys_diag_desc',
    extraKeys: ['backup_section_storage', 'sys_diag_btn'],
  },
  {
    id: 'shortcuts.purge',
    tab: 'shortcuts',
    labelKey: 'sys_purge_title',
    descKey: 'sys_danger_desc',
    extraKeys: ['sys_danger_title', 'sys_purge_btn', 'sys_purge_confirm_title', 'sys_purge_confirm_desc'],
  },
  {
    id: 'shortcuts.reset',
    tab: 'shortcuts',
    labelKey: 'reset_title',
    descKey: 'reset_desc',
    extraKeys: ['sys_danger_title', 'reset_btn', 'reset_confirm_title', 'reset_confirm_desc'],
  },

  // Automatic backups
  { id: 'backups.enable', tab: 'backups', labelKey: 'backup_enable', descKey: 'backup_enable_desc', requires: 'desktop' },
  {
    id: 'backups.frequency',
    tab: 'backups',
    labelKey: 'backup_frequency',
    descKey: 'backup_frequency_desc',
    extraKeys: ['backup_freq_6h', 'backup_freq_12h', 'backup_freq_24h', 'backup_freq_168h'],
    requires: 'desktop',
  },
  {
    id: 'backups.keep',
    tab: 'backups',
    labelKey: 'backup_keep',
    descKey: 'backup_keep_desc',
    extraKeys: ['backup_keep_n'],
    requires: 'desktop',
  },
  {
    id: 'backups.folder',
    tab: 'backups',
    labelKey: 'backup_folder',
    descKey: 'backup_folder_desc',
    extraKeys: [
      'backup_folder_custom_tag',
      'backup_folder_default_tag',
      'backup_folder_choose',
      'backup_folder_open',
      'backup_folder_reset',
      'backup_folder_unavailable',
    ],
    requires: 'desktop',
  },
  {
    id: 'backups.last',
    tab: 'backups',
    labelKey: 'backup_last',
    descKey: 'backup_last_never',
    extraKeys: ['backup_now', 'backup_running', 'backup_created', 'backup_created_fallback', 'backup_error', 'backup_restored'],
    requires: 'desktop',
  },
  {
    id: 'backups.list',
    tab: 'backups',
    labelKey: 'backup_list_title',
    extraKeys: ['backup_list_empty', 'backup_list_count', 'backup_restore', 'backup_delete', 'backup_note'],
    requires: 'desktop',
  },
];

/** Case and accent insensitive text used on both sides of the comparison. */
export function normalizeSettingsSearchText(value: string): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Unique query tokens after normalization; empty queries yield no tokens. */
export function getSettingsSearchTokens(query: string): string[] {
  const normalized = normalizeSettingsSearchText(query);
  if (!normalized) return [];
  return [...new Set(normalized.split(' ').filter(Boolean))];
}

/** Every token must appear in the normalized searchable text. */
export function settingsTextMatchesTokens(searchableText: string, tokens: readonly string[]): boolean {
  if (tokens.length === 0) return false;
  const normalized = normalizeSettingsSearchText(searchableText);
  return tokens.every((token) => normalized.includes(token));
}

export function settingsEntryAvailable(entry: SettingsSearchEntry, availability: SettingsSearchAvailability): boolean {
  switch (entry.requires) {
    case undefined:
      return true;
    case 'desktop':
      return availability.isDesktop;
    case 'autoUpdates':
      return availability.isDesktop && availability.supportsAutoUpdates;
    case 'watcher':
      return availability.watcherEnabled;
    case 'gradientBackground':
      return availability.bgType !== 'image';
    case 'imageBackground':
      return availability.bgType === 'image';
  }
}

export function matchSettingsSearch(
  query: string,
  translateKey: (key: TranslationKey) => string,
  availability: SettingsSearchAvailability,
): { tokens: string[]; matchedIds: Set<string>; matchedTabs: Set<SettingsSearchTab> } {
  const tokens = getSettingsSearchTokens(query);
  const matchedIds = new Set<string>();
  const matchedTabs = new Set<SettingsSearchTab>();
  if (tokens.length === 0) return { tokens, matchedIds, matchedTabs };

  for (const entry of SETTINGS_SEARCH_ENTRIES) {
    if (!settingsEntryAvailable(entry, availability)) continue;
    const parts = [
      translateKey(entry.labelKey),
      entry.descKey ? translateKey(entry.descKey) : '',
      ...(entry.extraKeys ?? []).map((key) => translateKey(key)),
      translateKey(SETTINGS_SEARCH_TAB_KEYS[entry.tab]),
    ];
    if (settingsTextMatchesTokens(parts.join(' '), tokens)) {
      matchedIds.add(entry.id);
      matchedTabs.add(entry.tab);
    }
  }

  return { tokens, matchedIds, matchedTabs };
}
