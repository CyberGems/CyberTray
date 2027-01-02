/**
 * Single source for the in-app keyboard shortcuts reference sheet.
 *
 * Every entry points at a localized label key and its chords match the
 * handlers that actually fire them (see src/keyboardInventory.test.ts, which
 * pins the groups to their dispatch sites). Dynamic global hotkeys (the shelf
 * toggle and the per-shortcut hotkeys) are resolved from the config and the
 * shortcut library by the modal, never hardcoded here.
 */
import type { TranslationKey } from '../locales';

export interface KeyboardShortcutsSheetEntry {
  id: string;
  labelKey: TranslationKey;
  /** One or more equivalent chords for the action, rendered as key chips. */
  chords: string[];
}

export interface KeyboardShortcutsSheetGroup {
  id: string;
  labelKey: TranslationKey;
  entries: KeyboardShortcutsSheetEntry[];
}

/** Local opening shortcut for this sheet; handled in App.tsx. */
export const KEYBOARD_SHORTCUTS_OPEN = 'Ctrl+/';
/** Local toggle for the compact icon-only view; handled in App.tsx. */
export const KEYBOARD_SHORTCUTS_ICON_ONLY = 'Ctrl+I';

export const KEYBOARD_SHORTCUTS_SHEET: KeyboardShortcutsSheetGroup[] = [
  {
    id: 'general',
    labelKey: 'shortcuts_sheet_group_general',
    entries: [
      { id: 'open', labelKey: 'shortcuts_sheet_open', chords: [KEYBOARD_SHORTCUTS_OPEN] },
      { id: 'exit', labelKey: 'shortcuts_sheet_exit', chords: ['Alt+F4'] },
    ],
  },
  {
    id: 'grid',
    labelKey: 'shortcuts_sheet_group_grid',
    entries: [
      { id: 'move', labelKey: 'shortcuts_sheet_grid_move', chords: ['↑', '↓', '←', '→'] },
      { id: 'edges', labelKey: 'shortcuts_sheet_grid_edges', chords: ['Home', 'End'] },
      { id: 'launch', labelKey: 'shortcuts_sheet_grid_launch', chords: ['Enter', 'Space'] },
      { id: 'delete', labelKey: 'shortcuts_sheet_grid_delete', chords: ['Delete', 'Backspace'] },
      { id: 'typeahead', labelKey: 'shortcuts_sheet_grid_typeahead', chords: ['A–Z'] },
      { id: 'focus', labelKey: 'shortcuts_sheet_focus_grid', chords: ['Esc', '↓'] },
      { id: 'icons', labelKey: 'shortcuts_sheet_toggle_icons', chords: [KEYBOARD_SHORTCUTS_ICON_ONLY] },
    ],
  },
  {
    id: 'selection',
    labelKey: 'shortcuts_sheet_group_selection',
    entries: [
      { id: 'all', labelKey: 'shortcuts_sheet_select_all', chords: ['Ctrl+A', 'Cmd+A'] },
      { id: 'delete', labelKey: 'shortcuts_sheet_selection_delete', chords: ['Delete', 'Backspace'] },
      { id: 'exit', labelKey: 'shortcuts_sheet_selection_exit', chords: ['Esc'] },
    ],
  },
  {
    id: 'tray',
    labelKey: 'shortcuts_sheet_group_tray',
    entries: [
      { id: 'move', labelKey: 'shortcuts_sheet_tray_move', chords: ['↑', '↓'] },
      { id: 'flyout', labelKey: 'shortcuts_sheet_tray_flyout', chords: ['←', '→'] },
      { id: 'activate', labelKey: 'shortcuts_sheet_tray_activate', chords: ['Enter', 'Space'] },
      { id: 'recent', labelKey: 'shortcuts_sheet_tray_recent', chords: ['1–9', '0'] },
      { id: 'close', labelKey: 'shortcuts_sheet_tray_close', chords: ['Esc'] },
    ],
  },
  {
    id: 'menus',
    labelKey: 'shortcuts_sheet_group_menus',
    entries: [
      { id: 'open', labelKey: 'shortcuts_sheet_menu_open', chords: ['↓', '↑'] },
      { id: 'move', labelKey: 'shortcuts_sheet_menu_move', chords: ['↑', '↓', 'Home', 'End'] },
      { id: 'close', labelKey: 'shortcuts_sheet_menu_close', chords: ['Esc'] },
    ],
  },
  {
    id: 'dialogs',
    labelKey: 'shortcuts_sheet_group_dialogs',
    entries: [
      { id: 'close', labelKey: 'shortcuts_sheet_close_layer', chords: ['Esc'] },
      { id: 'focus', labelKey: 'shortcuts_sheet_dialog_focus', chords: ['Tab', 'Shift+Tab'] },
      { id: 'submit', labelKey: 'shortcuts_sheet_dialog_submit', chords: ['Enter'] },
      { id: 'settingsSearch', labelKey: 'shortcuts_sheet_settings_search', chords: ['Ctrl+F'] },
      { id: 'settingsClear', labelKey: 'shortcuts_sheet_settings_clear', chords: ['Esc'] },
    ],
  },
];
