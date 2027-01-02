import { useEffect, useId, useRef, useState } from 'react';
import { Keyboard, Search, X } from 'lucide-react';
import { translate } from '../locales';
import type { LibraryShortcut } from '../lib/appUtils';
import { useModalAccessibility } from '../lib/useModalAccessibility';
import {
  KEYBOARD_SHORTCUTS_SHEET,
  type KeyboardShortcutsSheetGroup,
} from '../lib/keyboardShortcutsSheet';

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
  /** Current value of the global show/hide hotkey, empty when cleared. */
  globalShortcut: string;
  /** Shortcut library; entries with a hotkey are listed under global hotkeys. */
  shortcuts: LibraryShortcut[];
}

interface RenderedEntry {
  id: string;
  label: string;
  chords: string[];
  emptyLabel?: string;
}

interface RenderedGroup {
  id: string;
  label: string;
  entries: RenderedEntry[];
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/** Split a stored chord into key tokens, keeping a trailing '+' key intact. */
function chordTokens(chord: string): string[] {
  const trimmed = chord.trim();
  if (!trimmed) return [];
  if (trimmed.endsWith('++')) {
    const head = trimmed.slice(0, -2).trim();
    return [...(head ? head.split('+').map((part) => part.trim()).filter(Boolean) : []), '+'];
  }
  return trimmed.split('+').map((part) => part.trim()).filter(Boolean);
}

function ChordChips({ chord }: { chord: string }) {
  const tokens = chordTokens(chord);
  if (tokens.length === 0) return null;
  return (
    <span className="inline-flex items-center gap-1" data-chord={chord}>
      {tokens.map((token, index) => (
        <span key={`${token}-${index}`} className="inline-flex items-center gap-1">
          {index > 0 && (
            <span className="text-[10px] text-[var(--ct-text-4)]" aria-hidden="true">
              +
            </span>
          )}
          <kbd className="inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-md border border-[var(--ct-border-2)] bg-[var(--ct-fill-1)] px-1.5 font-mono text-[10px] font-semibold text-[var(--ct-text-strong)] shadow-sm">
            {token}
          </kbd>
        </span>
      ))}
    </span>
  );
}

function filterGroup(group: RenderedGroup, needle: string): RenderedGroup {
  if (!needle) return group;
  if (normalize(group.label).includes(needle)) return group;
  return {
    ...group,
    entries: group.entries.filter((entry) =>
      normalize(entry.label).includes(needle)
      || normalize(entry.emptyLabel || '').includes(needle)
      || entry.chords.some((chord) => normalize(chord).includes(needle))
    ),
  };
}

export default function KeyboardShortcutsModal({
  open,
  onClose,
  globalShortcut,
  shortcuts,
}: KeyboardShortcutsModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const [query, setQuery] = useState('');

  // Escape clears an active query first, then closes on the next press.
  const handleEscapeBeforeClose = (event: KeyboardEvent): boolean => {
    if (event.target instanceof Element && event.target.closest('[data-hotkey-recording="true"]')) return false;
    if (!query) return false;
    setQuery('');
    searchRef.current?.focus();
    return true;
  };

  useModalAccessibility(dialogRef, open, onClose, undefined, handleEscapeBeforeClose);

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  if (!open) return null;

  const dynamicEntries: RenderedEntry[] = [
    {
      id: 'toggle-shelf',
      label: translate('shortcuts_sheet_toggle_shelf'),
      chords: globalShortcut.trim() ? [globalShortcut.trim()] : [],
      emptyLabel: translate('shortcuts_sheet_no_hotkey'),
    },
  ];
  const seenShortcutIds = new Set<number>();
  for (const item of shortcuts) {
    const chord = typeof item.hotkey === 'string' ? item.hotkey.trim() : '';
    if (!chord || seenShortcutIds.has(item.id)) continue;
    seenShortcutIds.add(item.id);
    const name = String(item.name || item.path || '').trim() || `#${item.id}`;
    dynamicEntries.push({
      id: `shortcut-${item.id}`,
      label: translate('shortcuts_sheet_launch_shortcut', { name }),
      chords: [chord],
    });
  }

  const renderedGroups: RenderedGroup[] = [
    ...KEYBOARD_SHORTCUTS_SHEET.map((group: KeyboardShortcutsSheetGroup) => ({
      id: group.id,
      label: translate(group.labelKey),
      entries: group.entries.map((entry) => ({
        id: entry.id,
        label: translate(entry.labelKey),
        chords: entry.chords,
      })),
    })),
    {
      id: 'global',
      label: translate('shortcuts_sheet_group_global'),
      entries: dynamicEntries,
    },
  ];

  const needle = normalize(query.trim());
  const groups = renderedGroups
    .map((group) => filterGroup(group, needle))
    .filter((group) => group.entries.length > 0);

  return (
    <div
      data-shortcuts-sheet-overlay
      className="fixed inset-0 z-[75] flex items-center justify-center bg-[var(--ct-overlay-1)] p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-dialog-open="true"
        onClick={(event) => event.stopPropagation()}
        className="ct-modal relative flex max-h-[86vh] w-full max-w-[620px] flex-col overflow-hidden rounded-2xl border border-[var(--neon-glow-border)] bg-[var(--ct-bg-app-glass)] text-left shadow-[var(--ct-modal-shadow)] backdrop-blur-2xl"
      >
        <div className="flex shrink-0 items-start gap-3 border-b border-[var(--ct-border-2)] px-5 pb-3 pt-4">
          <span
            aria-hidden="true"
            className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--neon-glow-border)] bg-[var(--neon-glow-color-raw)] text-[var(--neon-glow-color)]"
          >
            <Keyboard className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="font-cyber text-sm font-bold tracking-widest text-[var(--ct-text)]">
              {translate('shortcuts_sheet_title')}
            </h2>
            <p className="mt-1 text-[11px] leading-relaxed text-[var(--ct-text-3)]">
              {translate('shortcuts_sheet_subtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={translate('close_btn')}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--ct-text-3)] transition-colors hover:bg-[var(--ct-fill-2)] hover:text-[var(--ct-text)] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div role="search" className="shrink-0 px-5 pb-2 pt-3">
          {/* Mismo resaltado que la búsqueda principal y la de ajustes: el borde
              se desvanece, la superficie sube un punto y el acento lo dibuja un
              subrayado que se abre desde el centro. */}
          <div className="group relative flex items-center h-8 rounded-lg bg-[var(--ct-fill-subtle)] border border-[var(--ct-border-1)] transition-[background-color,border-color,box-shadow] duration-300 ease-out hover:border-[var(--ct-border-3)] hover:bg-[var(--ct-fill-soft)] focus-within:border-[var(--ct-border-2)] focus-within:bg-[var(--ct-fill-soft)] ct-glow focus-within:shadow-[inset_0_1px_0_rgba(255,255,255,0.045)]">
            <Search
              className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--ct-text-3)] pointer-events-none transition-colors duration-200 group-focus-within:text-[var(--neon-glow-color)]"
              aria-hidden="true"
            />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              data-autofocus
              data-focus-ring="none"
              placeholder={translate('shortcuts_sheet_search')}
              aria-label={translate('shortcuts_sheet_search')}
              autoComplete="off"
              spellCheck={false}
              className="w-full h-full bg-transparent rounded-lg pl-8 pr-7 text-xs font-sans tracking-wide text-[var(--ct-text)] placeholder:text-[var(--ct-text-3)] caret-[var(--neon-glow-color)] focus:outline-none [&::-webkit-search-cancel-button]:appearance-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  searchRef.current?.focus();
                }}
                onMouseDown={(event) => event.preventDefault()}
                aria-label={translate('clear_search')}
                className="absolute right-2 top-1/2 -translate-y-1/2 flex h-6 w-6 -mr-1 items-center justify-center rounded text-[var(--ct-text-3)] hover:text-[var(--ct-text-strong)] transition-colors cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            <span
              aria-hidden="true"
              className="search-underline pointer-events-none absolute -bottom-px left-2 right-2 h-[2px] rounded-full bg-[linear-gradient(90deg,transparent,var(--neon-glow-color)_14%,var(--neon-glow-color)_86%,transparent)] opacity-0 scale-x-0 ct-glow shadow-[0_2px_12px_-2px_var(--neon-glow-color)] transition-all duration-300 ease-out group-focus-within:opacity-100 group-focus-within:scale-x-100"
            />
          </div>
        </div>

        <div className="custom-scrollbar min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-3">
          {groups.length === 0 ? (
            <p className="py-8 text-center text-xs text-[var(--ct-text-3)]">
              {translate('shortcuts_sheet_no_results')}
            </p>
          ) : (
            groups.map((group) => (
              <section key={group.id} aria-label={group.label} className="space-y-1.5">
                <h3 className="font-cyber text-[10px] font-bold uppercase tracking-widest text-[var(--neon-glow-color)]">
                  {group.label}
                </h3>
                <dl>
                  {group.entries.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex items-start justify-between gap-4 border-b border-[var(--ct-border-1)] py-2 last:border-b-0"
                    >
                      <dt className="min-w-0 flex-1 text-[11px] leading-relaxed text-[var(--ct-text-2)]">
                        {entry.label}
                      </dt>
                      <dd className="flex shrink-0 items-center justify-end">
                        {entry.chords.length === 0 ? (
                          <span className="text-[10px] text-[var(--ct-text-4)]">{entry.emptyLabel}</span>
                        ) : (
                          <span className="flex flex-wrap items-center justify-end gap-1.5">
                            {entry.chords.map((chord, index) => (
                              <span key={`${chord}-${index}`} className="inline-flex items-center gap-1.5">
                                {index > 0 && (
                                  <span className="text-[10px] text-[var(--ct-text-4)]" aria-hidden="true">
                                    /
                                  </span>
                                )}
                                <ChordChips chord={chord} />
                              </span>
                            ))}
                          </span>
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))
          )}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-[var(--ct-border-2)] bg-[var(--ct-surface-1)] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--ct-border-2)] bg-[var(--ct-fill-1)] px-3 py-1.5 font-cyber text-[10px] font-bold tracking-widest text-[var(--ct-text-strong)] transition-colors hover:bg-[var(--ct-fill-2)] cursor-pointer"
          >
            {translate('close_btn')}
            <kbd
              aria-hidden="true"
              className="rounded border border-[var(--ct-border-3)] bg-[var(--ct-fill-2)] px-1.5 py-1 font-mono text-[9px] font-bold leading-none text-[var(--ct-text-2)]"
            >
              Esc
            </kbd>
          </button>
        </div>
      </div>
    </div>
  );
}
