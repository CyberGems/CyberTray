import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { emptyNotificationState } from './lib/notificationCenter';

const unsubscribe = () => undefined;
const listener = () => unsubscribe;

function setupBridge() {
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
    openExternal: vi.fn(),
    starRepository: vi.fn(async () => 'starred'),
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
  return { bridge };
}

const originalElectron = Object.getOwnPropertyDescriptor(window, 'electronAPI');
const originalMatchMedia = window.matchMedia;
const originalResizeObserver = (globalThis as any).ResizeObserver;
let root: Root | null = null;
let container: HTMLDivElement | null = null;

afterEach(async () => {
  if (root) {
    await act(async () => root!.unmount());
    root = null;
  }
  container?.remove();
  container = null;
});

afterAll(() => {
  if (originalElectron) Object.defineProperty(window, 'electronAPI', originalElectron);
  else delete (window as any).electronAPI;
  window.matchMedia = originalMatchMedia;
  (globalThis as any).ResizeObserver = originalResizeObserver;
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

async function waitFor(predicate: () => boolean, label: string) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (predicate()) return;
    await act(async () => settle());
  }
  throw new Error(`Timed out waiting for ${label}`);
}

const moreDropdown = () =>
  document.querySelector('header [role="menu"]') as HTMLDivElement | null;
const helpFlyout = () =>
  document.querySelector('.cybertray-help-flyout') as HTMLDivElement | null;

describe('App · More Help side flyout', () => {
  it('portals Help to body without growing the More dropdown, and unwinds in layers', async () => {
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

    const { bridge } = setupBridge();
    const { default: App } = await import('./App');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => root!.render(<App />));

    const moreButton = await (async () => {
      await waitFor(() =>
        Boolean([...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'More options')),
        'the More options button');
      return [...document.querySelectorAll('button')].find(
        (b) => b.getAttribute('aria-label') === 'More options') as HTMLButtonElement;
    })();

    await act(async () => {
      moreButton.click();
      await settle();
    });
    await waitFor(() => Boolean(moreDropdown()), 'the More dropdown');

    const dropdownBefore = moreDropdown()!;
    const directRowsBefore = dropdownBefore.querySelectorAll(':scope > button').length;
    const helpTrigger = [...dropdownBefore.querySelectorAll(':scope > button')].find(
      (b) => (b.textContent || '').trim() === 'Help') as HTMLButtonElement;
    expect(helpTrigger).toBeTruthy();

    await act(async () => {
      helpTrigger.click();
      await settle();
    });
    await waitFor(() => Boolean(helpFlyout()), 'the Help flyout');

    const flyout = helpFlyout()!;
    expect(flyout.parentElement).toBe(document.body);
    expect(flyout.getAttribute('role')).toBe('menu');
    expect(flyout.getAttribute('data-surface')).toBe('default');
    expect(flyout.style.position).toBe('fixed');
    expect(helpTrigger.getAttribute('aria-expanded')).toBe('true');
    // The dropdown keeps its top-level rows only; Help does not push Exit down.
    expect(dropdownBefore.querySelectorAll(':scope > button').length).toBe(directRowsBefore);
    expect(flyout.contains(helpTrigger)).toBe(false);

    // A pointer press inside the portaled flyout is not an outside click.
    await act(async () => {
      flyout.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      await settle();
    });
    expect(moreDropdown()).toBeTruthy();
    expect(helpFlyout()).toBeTruthy();

    // ArrowLeft from the flyout folds only the flyout and refocuses Help.
    await act(async () => {
      flyout.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
      await settle();
    });
    expect(helpFlyout()).toBeNull();
    expect(moreDropdown()).toBeTruthy();
    expect(document.activeElement).toBe(helpTrigger);

    // Keyboard ArrowRight on Help opens the flyout again.
    await act(async () => {
      helpTrigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
      await settle();
    });
    await waitFor(() => Boolean(helpFlyout()), 'Help flyout via ArrowRight');
    await waitFor(() => Boolean(helpFlyout()!.contains(document.activeElement)), 'focus inside Help flyout');

    // Escape inside the flyout folds only the flyout, not the whole More menu.
    await act(async () => {
      (document.activeElement as HTMLElement).dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await settle();
    });
    expect(helpFlyout()).toBeNull();
    expect(moreDropdown()).toBeTruthy();

    // Reopen and activate a real flyout row (Website).
    await act(async () => {
      helpTrigger.click();
      await settle();
    });
    await waitFor(() => Boolean(helpFlyout()), 'Help flyout reopened');
    const websiteRow = [...helpFlyout()!.querySelectorAll('button')].find((b) =>
      (b.textContent || '').includes('Official website') || (b.textContent || '').includes('Website'))!;
    expect(websiteRow).toBeTruthy();
    await act(async () => {
      websiteRow.click();
      await settle();
    });
    expect(bridge.openExternal).toHaveBeenCalledWith('https://cybergems.org');
    await waitFor(() => moreDropdown() === null, 'the More dropdown to exit');
    expect(helpFlyout()).toBeNull();
  });
});
