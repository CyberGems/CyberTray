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
    getAppVersions: vi.fn(async () => ({
      app: '1.12.0',
      electron: '42.0.0',
      chrome: '136.0.0',
      node: '22.0.0',
      platform: 'win32',
      arch: 'x64',
      osRelease: '10.0.19045',
      osType: 'Windows_NT',
      portable: false,
    })),
    getConfigPath: vi.fn(async () => 'C:\\profile\\cyber-tray-config.json'),
    copyToClipboard: vi.fn(async (_text: string) => ({ success: true })),
    showTrayPinTip: vi.fn(),
    checkForUpdates: vi.fn(async () => ({ ok: true, available: false })),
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

    // Fixed suite order, canonical labels and the gem website glyph.
    expect([...flyout.querySelectorAll('[data-help-action]')].map((b) => b.getAttribute('data-help-action')))
      .toEqual([
        'shortcuts', 'docs', 'faq', 'changelog', 'report-issue', 'copy-diagnostics',
        'star', 'website', 'pin-tray', 'check-updates', 'about',
      ]);
    const rowLabels = [...flyout.querySelectorAll('[data-help-action]')]
      .map((b) => (b.querySelector('span')?.textContent || '').trim());
    expect(rowLabels).toEqual([
      'Keyboard shortcuts',
      'Online documentation',
      'FAQ',
      'Changelog',
      'Report an issue',
      'Copy diagnostic info',
      'Star on GitHub',
      'Official website',
      'Keep visible in tray...',
      'Check for updates...',
      'About CyberTray...',
    ]);
    expect(flyout.querySelector('[data-help-action="website"] svg.lucide-gem')).toBeTruthy();
    expect(flyout.textContent).not.toContain('Donate');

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

    const openHelpAgain = async () => {
      await act(async () => {
        moreButton.click();
        await settle();
      });
      await waitFor(() => Boolean(moreDropdown()), 'the More dropdown reopened');
      const trigger = [...moreDropdown()!.querySelectorAll(':scope > button')].find(
        (b) => (b.textContent || '').trim() === 'Help') as HTMLButtonElement;
      await act(async () => {
        trigger.click();
        await settle();
      });
      await waitFor(() => Boolean(helpFlyout()), 'Help flyout reopened');
      return helpFlyout()!;
    };

    // Copy diagnostic info writes the shared block to the clipboard.
    const reopened = await openHelpAgain();
    await act(async () => {
      (reopened.querySelector('[data-help-action="copy-diagnostics"]') as HTMLButtonElement).click();
      await settle();
    });
    await waitFor(() => bridge.copyToClipboard.mock.calls.length > 0, 'the diagnostic copy call');
    const copiedText = bridge.copyToClipboard.mock.calls[0][0] as string;
    expect(copiedText).toContain('CyberTray 1.12.0');
    expect(copiedText).toContain('Electron: 42.0.0');
    expect(copiedText).toContain('Locale: en');
    expect(copiedText).toContain('Config: C:\\profile\\cyber-tray-config.json');

    // Keep visible in tray opens the tray pin tip without a browser URL.
    const forPin = await openHelpAgain();
    await act(async () => {
      (forPin.querySelector('[data-help-action="pin-tray"]') as HTMLButtonElement).click();
      await settle();
    });
    expect(bridge.showTrayPinTip).toHaveBeenCalledTimes(1);
    await waitFor(() => moreDropdown() === null, 'the More dropdown to exit after pin');

    // Check for updates opens About and starts the check.
    const forUpdates = await openHelpAgain();
    await act(async () => {
      (forUpdates.querySelector('[data-help-action="check-updates"]') as HTMLButtonElement).click();
      await settle();
    });
    await waitFor(() => bridge.checkForUpdates.mock.calls.length > 0, 'the update check call');
    expect(document.querySelector('[role="dialog"][aria-label="CyberTray"]')).toBeTruthy();
    // Mounting the full App in jsdom and walking every Help action is the
    // heaviest render test in the suite. Under parallel load it has exceeded
    // the global 15s budget on slower machines, so it gets its own headroom.
  }, 45000);
});
