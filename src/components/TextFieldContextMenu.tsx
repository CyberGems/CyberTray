import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { ClipboardPaste, Copy, Redo2, Scissors, TextSelect, Trash2, Undo2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { translate } from '../locales';
import {
  canRedo,
  canUndo,
  deleteSelection,
  ensureHistory,
  fieldValue,
  hasSelection,
  insertText,
  isEditableField,
  recordFieldInput,
  redoField,
  selectAllField,
  selectedText,
  undoField,
} from '../lib/textFieldHistory';

/**
 * The app's own context menu for editable text fields (suite standard).
 *
 * Every editable field (input, textarea, contenteditable and text-like input
 * types) opens this themed menu on right click instead of the browser or
 * Windows default: Undo, Redo, Cut, Copy, Paste, Select all and Delete, each
 * with its icon and label in every shipped language. Actions act on the field
 * that opened the menu and are disabled when they cannot apply (empty history,
 * no selection, empty or unreadable clipboard). Existing keyboard shortcuts
 * keep working: the menu mirrors them, it does not replace them.
 *
 * The edit history itself lives in `lib/textFieldHistory`; this component only
 * wires the delegated listeners, the clipboard bridge and the menu UI. Styling
 * follows the same tokens as the rest of the app's menus (see ShelfOverlays),
 * so it tracks the current palette.
 */

interface MenuState {
  x: number;
  y: number;
  field: HTMLElement;
  canUndo: boolean;
  canRedo: boolean;
  hasSelection: boolean;
  fieldEmpty: boolean;
  /** Clipboard text snapshot; null when empty or unreadable. */
  pasteText: string | null;
}

type MenuItem =
  | { kind: 'separator' }
  | {
      kind: 'item';
      key: string;
      icon: LucideIcon;
      label: string;
      disabled: boolean;
      danger?: boolean;
      run: () => void;
    };

const MENU_WIDTH = 176;
const MENU_HEIGHT_ESTIMATE = 236;

/** Clipboard read: the IPC bridge first, the web API as a browser fallback. */
async function readClipboardText(): Promise<string | null> {
  try {
    const api = window.electronAPI;
    if (api?.readClipboardText) {
      const result = await api.readClipboardText();
      return result?.success && result.text ? result.text : null;
    }
  } catch {
    // Fall through to the web API.
  }
  try {
    if (navigator.clipboard?.readText) {
      const text = await navigator.clipboard.readText();
      return text ? text : null;
    }
  } catch {
    // Permission denied or unsupported host.
  }
  return null;
}

/** Clipboard write: the same bridge the rest of the app already uses. */
async function writeClipboardText(text: string): Promise<void> {
  if (!text) return;
  try {
    const api = window.electronAPI;
    if (api?.copyToClipboard) {
      await api.copyToClipboard(text);
      return;
    }
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
  } catch {
    // Clipboard unavailable: the action simply does not stick.
  }
}

export default function TextFieldContextMenu() {
  const [menu, setMenu] = useState<MenuState | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const openFieldRef = useRef<HTMLElement | null>(null);
  const menuFieldRef = useRef<HTMLElement | null>(null);
  menuFieldRef.current = menu?.field ?? null;
  const isOpen = menu !== null;

  // Move focus into the menu when it opens and return it to the field when it
  // closes, so keyboard users never lose their place in the document.
  useEffect(() => {
    if (!isOpen) return;
    openFieldRef.current = menuFieldRef.current;
    const raf = requestAnimationFrame(() => {
      const first = itemRefs.current.find((button) => button && !button.disabled);
      (first ?? menuRef.current)?.focus();
    });
    return () => {
      cancelAnimationFrame(raf);
      const field = openFieldRef.current;
      openFieldRef.current = null;
      if (field && field.isConnected) field.focus();
    };
  }, [isOpen]);

  // Delegated listeners: one pair for the whole document, so every field the
  // app adds later is covered without wiring each one.
  useEffect(() => {
    const onContextMenu = (event: MouseEvent) => {
      if (!isEditableField(event.target)) return;
      event.preventDefault();
      const field = event.target as HTMLElement;
      ensureHistory(field);
      setMenu({
        x: event.clientX,
        y: event.clientY,
        field,
        canUndo: canUndo(field),
        canRedo: canRedo(field),
        hasSelection: hasSelection(field),
        fieldEmpty: fieldValue(field).length === 0,
        pasteText: null,
      });
      // The clipboard read is async: paste stays disabled until it resolves.
      void readClipboardText().then((text) => {
        setMenu((current) =>
          current && current.field === field ? { ...current, pasteText: text } : current
        );
      });
    };
    const onInput = (event: Event) => {
      if (isEditableField(event.target)) recordFieldInput(event.target as HTMLElement);
    };
    // The history snapshot must exist before the first edit: `input` fires
    // after the value already changed, so focus is what pins the starting
    // point of the undo stack.
    const onFocusIn = (event: FocusEvent) => {
      if (isEditableField(event.target)) ensureHistory(event.target as HTMLElement);
    };
    document.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('input', onInput);
    document.addEventListener('focusin', onFocusIn);
    return () => {
      document.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('input', onInput);
      document.removeEventListener('focusin', onFocusIn);
    };
  }, []);

  // Escape, outside clicks and viewport changes close the menu.
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // The menu consumes Escape before the panel or modal behind it.
      event.stopPropagation();
      close();
    };
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [menu]);

  if (!menu) return null;
  const { field } = menu;

  const close = () => setMenu(null);
  /** Close first, then act: the menu must never act on a stale field. */
  const closeAndRun = (action: () => void) => {
    setMenu(null);
    action();
  };

  const items: MenuItem[] = [
    {
      kind: 'item', key: 'undo', icon: Undo2, label: translate('menu_undo'),
      disabled: !menu.canUndo,
      run: () => closeAndRun(() => undoField(field)),
    },
    {
      kind: 'item', key: 'redo', icon: Redo2, label: translate('menu_redo'),
      disabled: !menu.canRedo,
      run: () => closeAndRun(() => redoField(field)),
    },
    { kind: 'separator' },
    {
      kind: 'item', key: 'cut', icon: Scissors, label: translate('menu_cut'),
      disabled: !menu.hasSelection,
      run: () => {
        // Read the selection before focus moves to the menu button.
        const text = selectedText(field);
        closeAndRun(() => {
          void writeClipboardText(text).then(() => deleteSelection(field));
        });
      },
    },
    {
      kind: 'item', key: 'copy', icon: Copy, label: translate('menu_copy'),
      disabled: !menu.hasSelection,
      run: () => {
        const text = selectedText(field);
        closeAndRun(() => {
          void writeClipboardText(text);
        });
      },
    },
    {
      kind: 'item', key: 'paste', icon: ClipboardPaste, label: translate('menu_paste'),
      disabled: !menu.pasteText,
      run: () => closeAndRun(() => {
        if (menu.pasteText) insertText(field, menu.pasteText);
      }),
    },
    { kind: 'separator' },
    {
      kind: 'item', key: 'select-all', icon: TextSelect, label: translate('menu_select_all'),
      disabled: menu.fieldEmpty,
      run: () => closeAndRun(() => selectAllField(field)),
    },
    {
      kind: 'item', key: 'delete', icon: Trash2, label: translate('menu_delete'), danger: true,
      disabled: !menu.hasSelection,
      run: () => closeAndRun(() => deleteSelection(field)),
    },
  ];

  let firstEnabledKey: string | undefined;
  for (const item of items) {
    if (item.kind === 'item' && !item.disabled) {
      firstEnabledKey = item.key;
      break;
    }
  }

  const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const buttons = itemRefs.current.filter(
      (button): button is HTMLButtonElement => Boolean(button && !button.disabled)
    );
    if (buttons.length === 0) {
      if (event.key === 'Tab') event.preventDefault();
      return;
    }
    const active = document.activeElement;
    const currentIndex = buttons.findIndex((button) => button === active);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      const next = currentIndex < 0 ? 0 : (currentIndex + delta + buttons.length) % buttons.length;
      buttons[next].focus();
      return;
    }
    if (event.key === 'Home') {
      event.preventDefault();
      buttons[0].focus();
      return;
    }
    if (event.key === 'End') {
      event.preventDefault();
      buttons[buttons.length - 1].focus();
      return;
    }
    if (event.key === 'Tab') {
      event.preventDefault();
      const delta = event.shiftKey ? -1 : 1;
      const start = currentIndex < 0 ? (event.shiftKey ? 0 : -1) : currentIndex;
      const next = (start + delta + buttons.length) % buttons.length;
      buttons[next].focus();
    }
  };

  const left = Math.max(4, Math.min(menu.x, window.innerWidth - MENU_WIDTH - 8));
  const top = Math.max(4, Math.min(menu.y, window.innerHeight - MENU_HEIGHT_ESTIMATE - 8));

  return (
    <>
      <div
        className="fixed inset-0 z-[70] cursor-default"
        onClick={close}
        onContextMenu={(event) => {
          event.preventDefault();
          close();
        }}
      />
      <div
        ref={menuRef}
        role="menu"
        tabIndex={-1}
        onKeyDown={handleMenuKeyDown}
        className="ct-modal fixed z-[70] bg-[var(--ct-bg-deep)] border border-[var(--neon-glow-border)] rounded-lg shadow-[var(--ct-modal-shadow)] p-1 text-left font-mono w-44 focus:outline-none"
        style={{ left, top }}
      >
        {items.map((item, index) =>
          item.kind === 'separator' ? (
            <div key={`separator-${index}`} role="separator" className="my-1 border-t border-[var(--ct-border-raised)]" />
          ) : (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              tabIndex={item.disabled ? -1 : item.key === firstEnabledKey ? 0 : -1}
              ref={(node) => { itemRefs.current[index] = node; }}
              onClick={item.run}
              className={
                item.danger
                  ? 'w-full py-1.5 px-3 text-left text-xs rounded hover:bg-[var(--ct-danger-deep-solid)] hover:text-[var(--ct-danger-400)] disabled:opacity-40 disabled:hover:bg-transparent text-[var(--ct-danger-500)] flex items-center gap-2 cursor-pointer border-0 bg-transparent'
                  : 'w-full py-1.5 px-3 text-left text-xs rounded hover:bg-[var(--ct-bg-elevated)] hover:text-[var(--ct-text)] disabled:opacity-40 disabled:hover:bg-transparent text-[var(--ct-text-2)] flex items-center gap-2 cursor-pointer border-0 bg-transparent'
              }
            >
              <item.icon className={`w-3.5 h-3.5${item.danger ? '' : ' text-[var(--ct-text-4)]'}`} />
              {item.label}
            </button>
          )
        )}
      </div>
    </>
  );
}