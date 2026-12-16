// Static layer of the Keyboard Everywhere pilot (see ../SUITE-KEYBOARD.md).
//
// This is an inventory and drift guard, not behavioral evidence: it proves
// the documented local shortcuts still exist at their dispatch sites, that
// no new same-line two-modifier local chord sneaks in beyond the justified
// exemption below, and that the main-process global hotkey registration
// wiring is present. Behavior (grid navigation, modal trap/restore, scope
// guards) is exercised against the real Electron app in
// scripts/e2e-keyboard.mjs; several surfaces are additionally unit tested
// in jsdom (ShortcutFolderTile, TextFieldContextMenu, HotkeyInput).
//
// Suite scope rule: local shortcuts use one modifier; two modifiers are
// reserved for system-wide hotkeys (the configurable global accelerators
// registered in electron/main.ts), except chords Windows or a platform
// convention fixes for that exact action (none exist locally today).
import { describe, expect, it } from 'vitest';
import appSource from './App.tsx?raw';
import shortcutGrid from './components/ShortcutGrid.tsx?raw';
import shortcutCard from './components/ShortcutCard.tsx?raw';
import shortcutFormModal from './components/ShortcutFormModal.tsx?raw';
import settingsPanel from './components/SettingsPanel.tsx?raw';
import modalAccessibility from './lib/useModalAccessibility.ts?raw';
import mainProcess from '../electron/main.ts?raw';

const LOCAL_SHORTCUTS: Array<{ chord: string; scope: string; source: string; anchors: string[] }> = [
  { chord: 'Escape', scope: 'more menu close', source: appSource, anchors: ["if (event.key === 'Escape') setIsMoreMenuOpen(false);"] },
  { chord: 'Escape (selection mode)', scope: 'exit selection mode', source: appSource, anchors: ['exitSelectionMode();'] },
  { chord: 'Ctrl+A (selection mode)', scope: 'select all filtered shortcuts', source: appSource, anchors: ['selectionActionsRef.current.handleSelectAll()'] },
  { chord: 'Delete/Backspace (selection mode)', scope: 'delete selected shortcuts', source: appSource, anchors: ['selectionActionsRef.current.handleDeleteSelected()'] },
  { chord: 'Arrows/Home/End', scope: 'shortcut grid navigation', source: shortcutGrid, anchors: ['onKeyDown={handleGridKeyDown}', "case 'ArrowRight':"] },
  { chord: 'Typeahead letters', scope: 'grid jump-to-letter', source: shortcutGrid, anchors: ['resolveTypeaheadMatch'] },
  { chord: 'Enter/Space (card)', scope: 'card activation via native button semantics', source: shortcutCard, anchors: ['tabIndex={tabbable ? 0 : -1}'] },
  { chord: 'Enter (form fields)', scope: 'submit shortcut form', source: shortcutFormModal, anchors: ['onKeyDown={onEnterSubmit}', 'autoFocus={!isEdit}'] },
  { chord: 'Tab trap', scope: 'shared modal focus trap', source: modalAccessibility, anchors: ['const previouslyFocused = active instanceof HTMLElement', 'previouslyFocused?.focus?.()'] },
  { chord: 'Escape (modals)', scope: 'useModalAccessibility close', source: modalAccessibility, anchors: ["if (event.key === 'Escape' && onCloseRef.current)"] },
  { chord: 'Ctrl+F (settings search)', scope: 'focus the settings search field', source: settingsPanel, anchors: ["event.key.toLowerCase() === 'f'", 'searchInputRef.current?.select();'] },
  { chord: 'Escape (settings search)', scope: 'clear the query before closing', source: settingsPanel, anchors: ['const handleEscapeBeforeClose', "setSearchQuery('');"] },
];

const scannedSources = import.meta.glob(
  ['./**/*.ts', './**/*.tsx', '../electron/**/*.ts'],
  { query: '?raw', import: 'default', eager: true },
) as Record<string, string>;

describe('keyboard inventory', () => {
  it('every documented local shortcut still exists at its dispatch site', () => {
    const missing: string[] = [];
    for (const shortcut of LOCAL_SHORTCUTS) {
      for (const anchor of shortcut.anchors) {
        if (!shortcut.source.includes(anchor)) {
          missing.push(`${shortcut.chord} (${shortcut.scope}): missing anchor ${JSON.stringify(anchor)}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it('no same-line two-modifier local chord beyond the lasso exemption', () => {
    const exemptions: Array<{ file: string; snippet: string; reason: string }> = [
      { file: 'App.tsx', snippet: 'lassoAdditive.current = e.shiftKey || e.ctrlKey || e.metaKey', reason: 'marquee additive-selection logic, not a chord binding' },
    ];
    const violations: string[] = [];
    for (const [relative, source] of Object.entries(scannedSources)) {
      if (/\.test\./.test(relative)) continue;
      const parts = relative.split('/');
      const base = parts[parts.length - 1] ?? relative;
      source.split(/\r?\n/).forEach((line, index) => {
        const normalized = line.replace(/!(e|event)\.(shiftKey|ctrlKey|metaKey|altKey)/g, '');
        if (!/shiftKey/.test(normalized) || !/(ctrlKey|metaKey)/.test(normalized)) return;
        const exempt = exemptions.some((entry) => entry.file === base && line.includes(entry.snippet));
        if (!exempt) violations.push(`${relative}:${index + 1}: ${line.trim()}`);
      });
    }
    expect(violations).toEqual([]);
  });

  it('global shelf and per-shortcut hotkeys register and unregister in the main process', () => {
    expect(mainProcess).toContain('globalShortcut.register(electronShortcut,');
    expect(mainProcess).toContain('register: (accelerator, callback) => globalShortcut.register(accelerator, callback)');
    expect(mainProcess).toContain('globalShortcut.unregisterAll()');
  });
});
