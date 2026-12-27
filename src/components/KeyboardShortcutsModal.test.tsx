import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import KeyboardShortcutsModal from './KeyboardShortcutsModal';
import TextFieldContextMenu from './TextFieldContextMenu';
import { setLocale, translate } from '../locales';
import { LANGUAGE_CODES } from '../shared/languages';
import type { LibraryShortcut } from '../lib/appUtils';

const originalDescriptor = Object.getOwnPropertyDescriptor(window, 'electronAPI');

beforeAll(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  if (!(globalThis as any).requestAnimationFrame) {
    (globalThis as any).requestAnimationFrame = (cb: FrameRequestCallback) =>
      setTimeout(() => cb(Date.now()), 0) as unknown as number;
    (globalThis as any).cancelAnimationFrame = (id: number) => clearTimeout(id);
  }
  (window as any).electronAPI = {
    readClipboardText: vi.fn(async () => ({ success: true, text: '' })),
    copyToClipboard: vi.fn(async () => ({ success: true })),
  };
});

afterAll(() => {
  if (originalDescriptor) Object.defineProperty(window, 'electronAPI', originalDescriptor);
  else delete (window as any).electronAPI;
});

const mounted: Array<{ root: ReturnType<typeof createRoot>; container: HTMLDivElement }> = [];

afterEach(() => {
  for (const { root, container } of mounted.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
  setLocale('en');
});

const noop = () => undefined;

const flushFrame = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 25));
  });
};

function TestHarness({
  globalShortcut = 'Alt+Shift+T',
  shortcuts = [],
  onCloseSpy,
}: {
  globalShortcut?: string;
  shortcuts?: LibraryShortcut[];
  onCloseSpy?: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        id="sheet-opener"
        type="button"
        onClick={() => setOpen(true)}
      >
        Open sheet
      </button>
      <KeyboardShortcutsModal
        open={open}
        onClose={() => {
          onCloseSpy?.();
          setOpen(false);
        }}
        globalShortcut={globalShortcut}
        shortcuts={shortcuts}
      />
    </div>
  );
}

function mount(node: React.ReactNode) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  mounted.push({ root, container });
  return { container, root };
}

async function openSheet(
  globalShortcut = 'Alt+Shift+T',
  shortcuts: LibraryShortcut[] = [],
  onCloseSpy?: () => void,
) {
  const { container } = mount(
    <TestHarness globalShortcut={globalShortcut} shortcuts={shortcuts} onCloseSpy={onCloseSpy} />,
  );
  const opener = container.querySelector('#sheet-opener') as HTMLButtonElement;
  act(() => opener.focus());
  act(() => opener.dispatchEvent(new MouseEvent('click', { bubbles: true })));
  await flushFrame();
  return { container, opener };
}

const dialog = () => document.querySelector('[role="dialog"][aria-modal="true"]') as HTMLElement | null;
const searchInput = () => document.querySelector('input[type="search"]') as HTMLInputElement | null;

function setQuery(value: string) {
  const input = searchInput();
  if (!input) throw new Error('search input not found');
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    setter!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function pressEscape() {
  const input = searchInput();
  if (!input) throw new Error('search input not found');
  act(() => {
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  });
}

describe('KeyboardShortcutsModal', () => {
  it('is an accessible dialog with a localized title and subtitle', async () => {
    setLocale('en');
    await openSheet();
    const panel = dialog();
    expect(panel).not.toBeNull();
    expect(panel!.getAttribute('aria-modal')).toBe('true');
    const titleId = panel!.getAttribute('aria-labelledby');
    expect(titleId).toBeTruthy();
    expect(document.getElementById(titleId!)?.textContent).toBe('Keyboard shortcuts');
    expect(panel!.textContent).toContain(translate('shortcuts_sheet_subtitle'));
    expect(searchInput()).not.toBeNull();
    expect(document.activeElement).toBe(searchInput());
    expect(panel!.textContent).toContain('General');
    expect(panel!.textContent).toContain('Shortcut grid and folders');
    expect(panel!.textContent).toContain('Tray menu');
    expect(panel!.textContent).toContain('Global hotkeys');
  });

  it('draws the search highlight itself instead of the global focus ring', async () => {
    setLocale('en');
    await openSheet();
    const input = searchInput();
    expect(input).not.toBeNull();
    expect(input!.getAttribute('data-focus-ring')).toBe('none');
    const field = input!.closest('.group');
    expect(field).not.toBeNull();
    expect(field!.querySelector('.search-underline')).not.toBeNull();
  });

  it('uses real translations in every shipped language', () => {
    const renderIn = (code: string) => {
      setLocale(code);
      return renderToString(
        <KeyboardShortcutsModal open onClose={noop} globalShortcut="Alt+Shift+T" shortcuts={[]} />,
      );
    };
    const english = renderIn('en');
    for (const code of LANGUAGE_CODES) {
      const html = renderIn(code);
      expect(html, code).toContain(translate('shortcuts_sheet_title'));
      expect(html, code).toContain(translate('shortcuts_sheet_subtitle'));
      expect(html, code).toContain(translate('shortcuts_sheet_group_global'));
      expect(html, code).toContain(translate('shortcuts_sheet_grid_launch'));
      if (code !== 'en') {
        expect(translate('shortcuts_sheet_title'), code).not.toBe('Keyboard shortcuts');
        expect(translate('shortcuts_sheet_subtitle'), code).not.toBe(
          'Every fixed key combination CyberTray listens to, plus your global hotkeys.',
        );
        expect(translate('shortcuts_sheet_grid_launch'), code).not.toBe(
          'Launch the focused shortcut or open a folder',
        );
        expect(html, code).not.toBe(english);
      }
    }
  });

  it('filters groups and entries by label or chord, folding accents', async () => {
    setLocale('es');
    await openSheet();
    setQuery('dialogos');
    let panel = dialog();
    expect(panel!.textContent).toContain('Diálogos y búsqueda');
    expect(panel!.textContent).not.toContain('Cuadrícula de accesos y carpetas');

    setQuery('ctrl+a');
    panel = dialog();
    expect(panel!.textContent).toContain('Seleccionar todos los accesos visibles');
    expect(panel!.textContent).not.toContain('Salir de CyberTray');

    setQuery('zzzz');
    panel = dialog();
    expect(panel!.textContent).toContain('Ningún atajo coincide con tu búsqueda.');
    expect(panel!.querySelectorAll('section')).toHaveLength(0);
  });

  it('clears the active search on Escape and closes on the next Escape, restoring focus', async () => {
    const onCloseSpy = vi.fn();
    const { opener } = await openSheet('Alt+Shift+T', [], onCloseSpy);
    setQuery('tray');
    expect(searchInput()!.value).toBe('tray');

    pressEscape();
    expect(searchInput()!.value).toBe('');
    expect(dialog()).not.toBeNull();
    expect(onCloseSpy).not.toHaveBeenCalled();

    pressEscape();
    expect(dialog()).toBeNull();
    expect(onCloseSpy).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(opener);
  });

  it('closes with the close button and the backdrop and restores focus to the opener', async () => {
    const first = await openSheet();
    const closeButton = dialog()!.querySelector('button[aria-label="Close sheet"], button[aria-label="Close"]')
      ?? document.querySelector('button[aria-label="Close"]');
    expect(closeButton).not.toBeNull();
    act(() => {
      (closeButton as HTMLButtonElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(first.opener);

    const second = await openSheet();
    const overlay = document.querySelector('[data-shortcuts-sheet-overlay]') as HTMLElement;
    act(() => {
      overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(second.opener);
  });

  it('lists global hotkeys from config and the shortcut library', async () => {
    setLocale('en');
    const shortcuts: LibraryShortcut[] = [
      { id: 1, name: 'Editor', path: 'C:/Editor.exe', hotkey: 'Ctrl+Alt+E' },
      { id: 2, name: 'Terminal', path: 'C:/Terminal.exe' },
    ];
    await openSheet('Alt+Shift+T', shortcuts);
    const panel = dialog()!;
    expect(panel.textContent).toContain('Show or hide CyberTray');
    expect(panel.textContent).toContain('Alt+Shift+T');
    expect(panel.textContent).toContain('Launch Editor');
    expect(panel.textContent).toContain('Ctrl+Alt+E');
    expect(panel.textContent).not.toContain('Launch Terminal');

    await openSheet('', shortcuts);
    const panels = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
    const latest = panels[panels.length - 1];
    expect(latest.textContent).toContain('No hotkey set');
  });

  it('opens the app text-field context menu on the search field', async () => {
    setLocale('en');
    const { container } = mount(
      <>
        <TextFieldContextMenu />
        <KeyboardShortcutsModal open onClose={noop} globalShortcut="Alt+Shift+T" shortcuts={[]} />
      </>,
    );
    const input = searchInput();
    expect(input).not.toBeNull();
    const event = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 12,
      clientY: 12,
    });
    await act(async () => {
      input!.dispatchEvent(event);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(event.defaultPrevented).toBe(true);
    expect(document.querySelector('[role="menu"]')).not.toBeNull();
    expect(document.querySelectorAll('[role="menuitem"]')).toHaveLength(7);
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
  });
});
