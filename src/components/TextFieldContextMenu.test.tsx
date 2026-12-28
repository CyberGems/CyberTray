import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { setLocale } from '../locales';
import TextFieldContextMenu from './TextFieldContextMenu';

/**
 * End-to-end wiring of the app's text-field context menu: the delegated
 * listeners, the disabled states, the history and the clipboard bridge.
 * jsdom has no native right-click behavior, so every gesture is dispatched
 * explicitly, exactly like a user would trigger it.
 */

const copied: string[] = [];
let clipboardText = '';

const bridge = {
  copyToClipboard: vi.fn(async (text: string) => {
    copied.push(text);
    return { success: true };
  }),
  readClipboardText: vi.fn(async () => ({ success: true, text: clipboardText })),
};

const originalDescriptor = Object.getOwnPropertyDescriptor(window, 'electronAPI');

beforeAll(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  (window as any).electronAPI = bridge;
});

afterEach(() => {
  // Unmount menus and drop the fields so listeners never leak across tests.
  for (const root of activeRoots.splice(0)) {
    act(() => {
      root.unmount();
    });
  }
  for (const el of activeFields.splice(0)) el.remove();
  copied.length = 0;
  clipboardText = '';
  vi.clearAllMocks();
});

const activeRoots: Array<{ unmount: () => void }> = [];
const activeFields: HTMLElement[] = [];

const mountMenu = () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(<TextFieldContextMenu />);
  });
  activeRoots.push(root);
  return container;
};

const addField = (el: HTMLElement) => {
  document.body.appendChild(el);
  activeFields.push(el);
  return el;
};

const makeInput = (value = '') => {
  const el = document.createElement('input');
  el.type = 'text';
  el.value = value;
  return addField(el) as HTMLInputElement;
};

const openMenu = async (field: HTMLElement) => {
  await act(async () => {
    field.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 12, clientY: 12 })
    );
    // Let the async clipboard read resolve so paste settles too.
    await new Promise(resolve => setTimeout(resolve, 0));
  });
};

const menuItems = () =>
  [...document.querySelectorAll('[role="menuitem"]')] as HTMLButtonElement[];

const itemByLabel = (label: string) =>
  menuItems().find(button => (button.textContent || '').trim() === label);

const clickItem = async (label: string) => {
  const button = itemByLabel(label);
  if (!button) throw new Error(`Menu item not found: ${label}`);
  if (button.disabled) throw new Error(`Menu item disabled: ${label}`);
  await act(async () => {
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
};

const typeInto = (el: HTMLInputElement, value: string) => {
  // Real typing happens in a focused field: focus first so the menu's
  // focusin listener pins the history starting point.
  act(() => {
    el.focus();
  });
  el.value = value;
  act(() => {
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

describe('TextFieldContextMenu', () => {
  it('ignores right clicks outside editable fields', async () => {
    mountMenu();
    const div = addField(document.createElement('div'));
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    await act(async () => {
      div.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(false);
    expect(menuItems()).toHaveLength(0);
  });

  it('opens on text inputs, textarea and contenteditable, and prevents the default menu', async () => {
    mountMenu();
    setLocale('en');
    for (const field of [makeInput(), addField(document.createElement('textarea')), (() => {
      const el = document.createElement('div');
      el.setAttribute('contenteditable', 'true');
      return addField(el);
    })()]) {
      await openMenu(field);
      expect(menuItems()).toHaveLength(7);
      expect(document.querySelector('[role="menu"]')).not.toBeNull();
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
      expect(document.querySelector('[role="menu"]')).toBeNull();
    }
  });

  it('labels every action in the active language', async () => {
    mountMenu();
    const field = makeInput('abc');
    setLocale('es');
    await openMenu(field);
    for (const label of ['Deshacer', 'Rehacer', 'Cortar', 'Copiar', 'Pegar', 'Seleccionar todo', 'Eliminar']) {
      expect(itemByLabel(label)).toBeDefined();
    }
    setLocale('de');
    // Re-open so the labels re-render in the new language.
    await act(async () => {
      field.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    });
    expect(itemByLabel('Rückgängig')).toBeDefined();
    expect(itemByLabel('Alle auswählen')).toBeDefined();
  });

  it('disables actions that cannot apply', async () => {
    mountMenu();
    setLocale('en');
    const field = makeInput('');
    await openMenu(field);
    // Empty field, no selection, empty clipboard: everything but the menu
    // itself is disabled.
    for (const label of ['Undo', 'Redo', 'Cut', 'Copy', 'Paste', 'Select all', 'Delete']) {
      expect(itemByLabel(label)?.disabled, label).toBe(true);
    }
  });

  it('undoes and redoes edits through the menu', async () => {
    mountMenu();
    setLocale('en');
    const field = makeInput();
    typeInto(field, 'ab');
    typeInto(field, 'abc');

    await openMenu(field);
    expect(itemByLabel('Undo')?.disabled).toBe(false);
    await clickItem('Undo');
    expect(field.value).toBe('ab');

    await openMenu(field);
    await clickItem('Undo');
    expect(field.value).toBe('');

    await openMenu(field);
    expect(itemByLabel('Redo')?.disabled).toBe(false);
    await clickItem('Redo');
    expect(field.value).toBe('ab');
  });

  it('copies the selection through the clipboard bridge', async () => {
    mountMenu();
    setLocale('en');
    const field = makeInput('hello world');
    field.setSelectionRange(0, 5);
    await openMenu(field);
    expect(itemByLabel('Copy')?.disabled).toBe(false);
    await clickItem('Copy');
    expect(copied).toEqual(['hello']);
    expect(field.value).toBe('hello world');
  });

  it('cuts: copies the selection and removes it', async () => {
    mountMenu();
    setLocale('en');
    const field = makeInput('hello world');
    field.setSelectionRange(0, 5);
    await openMenu(field);
    await clickItem('Cut');
    expect(copied).toEqual(['hello']);
    expect(field.value).toBe(' world');
  });

  it('pastes the clipboard text at the caret', async () => {
    clipboardText = 'X';
    mountMenu();
    setLocale('en');
    const field = makeInput('ab');
    field.setSelectionRange(1, 1);
    await openMenu(field);
    expect(itemByLabel('Paste')?.disabled).toBe(false);
    await clickItem('Paste');
    expect(field.value).toBe('aXb');
  });

  it('selects all and deletes the selection', async () => {
    mountMenu();
    setLocale('en');
    const field = makeInput('abc');
    await openMenu(field);
    expect(itemByLabel('Select all')?.disabled).toBe(false);
    await clickItem('Select all');
    expect(field.selectionStart).toBe(0);
    expect(field.selectionEnd).toBe(3);

    await openMenu(field);
    await clickItem('Delete');
    expect(field.value).toBe('');
  });

  it('is operable by keyboard: initial focus, arrows, Home/End, Tab and focus restore', async () => {
    mountMenu();
    setLocale('en');
    const field = makeInput('abc');
    typeInto(field, 'abcd');
    await openMenu(field);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });
    const enabled = menuItems().filter(button => !button.disabled);
    expect(enabled.length).toBeGreaterThan(1);
    expect(document.activeElement).toBe(enabled[0]);

    const press = async (target: Element, key: string) => {
      await act(async () => {
        target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      });
    };
    await press(document.activeElement!, 'ArrowDown');
    expect(document.activeElement).toBe(enabled[1]);
    await press(document.activeElement!, 'ArrowUp');
    expect(document.activeElement).toBe(enabled[0]);
    await press(document.activeElement!, 'End');
    expect(document.activeElement).toBe(enabled[enabled.length - 1]);
    await press(document.activeElement!, 'Home');
    expect(document.activeElement).toBe(enabled[0]);
    await press(document.activeElement!, 'Tab');
    expect(document.activeElement).toBe(enabled[1]);
    await act(async () => {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
    });
    expect(document.activeElement).toBe(enabled[0]);

    await act(async () => {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
    expect(document.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(field);
  });

  it('closes on outside click', async () => {
    mountMenu();
    setLocale('en');
    const field = makeInput('abc');
    await openMenu(field);
    const backdrop = document.querySelector('.fixed.inset-0') as HTMLElement;
    expect(backdrop).not.toBeNull();
    await act(async () => {
      backdrop.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(document.querySelector('[role="menu"]')).toBeNull();
  });
});

// Restore the global bridge state once the suite is done.
afterAll(() => {
  if (originalDescriptor) Object.defineProperty(window, 'electronAPI', originalDescriptor);
  else delete (window as any).electronAPI;
});