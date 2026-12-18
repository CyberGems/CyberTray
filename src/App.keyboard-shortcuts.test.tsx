import { afterAll, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { emptyNotificationState } from './lib/notificationCenter';

const unsubscribe = () => undefined;
const listener = () => unsubscribe;

function setupBridge() {
  const keyboardShortcutsListeners: Array<() => void> = [];
  const bridge = {
    loadConfig: vi.fn(async () => ({
      language: 'en',
      onboardingDone: true,
      theme: 'cyan',
      surfaceTheme: 'default',
      folderSchemaVersion: 2,
      categoriesList: [],
      shortcutsList: [],
    })),
    saveConfig: vi.fn(async () => ({ success: true, revision: 1 })),
    getMonitors: vi.fn(async () => []),
    getSystemInfo: vi.fn(async () => ({
      memory: { total: 16, used: 8, percent: 50 },
      cpu: { model: 'Test CPU', cores: 8 },
      vram: null,
      uptime: 60,
    })),
    getDiskInfo: vi.fn(async () => []),
    getRunningProcesses: vi.fn(async () => []),
    getBundledAssetUrl: vi.fn(async () => ''),
    getUpdateStatus: vi.fn(async () => null),
    getAppVersions: vi.fn(async () => ({ app: '1.0.0' })),
    onOpenKeyboardShortcuts: (callback: () => void) => {
      keyboardShortcutsListeners.push(callback);
      return () => {
        const index = keyboardShortcutsListeners.indexOf(callback);
        if (index >= 0) keyboardShortcutsListeners.splice(index, 1);
      };
    },
    notifications: {
      list: vi.fn(async () => emptyNotificationState()),
      onChanged: listener,
      onOpenCenter: listener,
    },
  };
  const proxied = new Proxy(bridge as Record<string, unknown>, {
    get(target, property) {
      if (property in target) return target[property as string];
      if (typeof property === 'string' && /^on[A-Z]/.test(property)) return listener;
      return vi.fn(async () => undefined);
    },
  });
  (window as any).electronAPI = proxied;
  return { bridge, keyboardShortcutsListeners };
}

const originalElectron = Object.getOwnPropertyDescriptor(window, 'electronAPI');
const originalMatchMedia = window.matchMedia;
const originalResizeObserver = (globalThis as any).ResizeObserver;

afterAll(() => {
  if (originalElectron) Object.defineProperty(window, 'electronAPI', originalElectron);
  else delete (window as any).electronAPI;
  window.matchMedia = originalMatchMedia;
  (globalThis as any).ResizeObserver = originalResizeObserver;
});

const text = () => document.body.textContent || '';
const buttonByLabel = (label: string) =>
  [...document.querySelectorAll('button')].find((button) =>
    (button.getAttribute('aria-label') || button.textContent || '').trim() === label) as HTMLButtonElement | undefined;
const buttonByText = (label: string) =>
  [...document.querySelectorAll('[role="menuitem"], button')].find((button) =>
    (button.textContent || '').trim().includes(label)) as HTMLButtonElement | undefined;

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}

async function waitFor(predicate: () => boolean, label: string) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (predicate()) return;
    await settle();
  }
  throw new Error(`Timed out waiting for ${label}. Body: ${text().slice(0, 500)}`);
}

describe('App · keyboard shortcuts sheet entries', () => {
  it('opens from Help, restores focus to the More button after the menu item unmounts, and toggles with Ctrl+/', async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    if (!(globalThis as any).requestAnimationFrame) {
      (globalThis as any).requestAnimationFrame = (cb: FrameRequestCallback) =>
        setTimeout(() => cb(Date.now()), 0) as unknown as number;
      (globalThis as any).cancelAnimationFrame = (id: number) => clearTimeout(id);
    }
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    (globalThis as any).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };

    const { keyboardShortcutsListeners } = setupBridge();
    const { default: App } = await import('./App');
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(<App />);
    });
    await waitFor(() => Boolean(buttonByLabel('More options')), 'the More options button');

    const moreButton = buttonByLabel('More options') as HTMLButtonElement;
    act(() => {
      moreButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await waitFor(() => Boolean(buttonByText('Help')), 'the Help submenu trigger');
    act(() => {
      (buttonByText('Help') as HTMLButtonElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await waitFor(() => Boolean(buttonByText('Keyboard shortcuts')), 'the Keyboard shortcuts menu item');
    act(() => {
      (buttonByText('Keyboard shortcuts') as HTMLButtonElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await waitFor(() => Boolean(document.querySelector('[role="dialog"][aria-modal="true"]')), 'the shortcuts sheet');
    expect(document.body.textContent).toContain('Open keyboard shortcuts');

    // Escape closes the sheet and restores focus to the persistent More
    // button, even though the menu item that opened it is gone.
    const input = document.querySelector('input[type="search"]') as HTMLInputElement;
    expect(input).not.toBeNull();
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
    await waitFor(() => !document.querySelector('[role="dialog"][aria-modal="true"]'), 'the sheet to close');
    expect(document.activeElement).toBe(moreButton);

    // Ctrl+/ opens the same sheet, ignores focused text fields, and closes back
    // to the element that had focus.
    const shelfSearch = document.querySelector('input[placeholder="Search shortcuts..."]') as HTMLInputElement;
    expect(shelfSearch).not.toBeNull();
    act(() => shelfSearch.focus());
    act(() => {
      shelfSearch.dispatchEvent(new KeyboardEvent('keydown', { key: '/', ctrlKey: true, bubbles: true, cancelable: true }));
    });
    await settle();
    expect(document.querySelector('[role="dialog"][aria-modal="true"]')).toBeNull();

    act(() => moreButton.focus());
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '/', ctrlKey: true, bubbles: true, cancelable: true }));
    });
    await waitFor(() => Boolean(document.querySelector('[role="dialog"][aria-modal="true"]')), 'Ctrl+/ to open the sheet');
    const sheetInput = document.querySelector('[role="dialog"] input[type="search"]') as HTMLInputElement;
    act(() => {
      sheetInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
    await waitFor(() => !document.querySelector('[role="dialog"][aria-modal="true"]'), 'Ctrl+/ sheet to close');
    expect(document.activeElement).toBe(moreButton);

    // The tray listener opens the same sheet through the shared helper.
    await act(async () => {
      for (const callback of keyboardShortcutsListeners) callback();
    });
    await waitFor(() => Boolean(document.querySelector('[role="dialog"][aria-modal="true"]')), 'the tray sheet event');
    const trayInput = document.querySelector('[role="dialog"] input[type="search"]') as HTMLInputElement;
    act(() => {
      trayInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
    await waitFor(() => !document.querySelector('[role="dialog"][aria-modal="true"]'), 'the tray sheet to close');

    await act(async () => {
      root.unmount();
    });
    container.remove();
  }, 30000);
});
