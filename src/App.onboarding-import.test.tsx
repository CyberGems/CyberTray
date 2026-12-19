import { afterAll, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { emptyNotificationState } from './lib/notificationCenter';

const IMPORTED = [
  { id: 101, name: 'Imported Alpha', path: 'C:/Apps/Alpha.exe', category: 'uncategorized' },
  { id: 102, name: 'Imported Beta', path: 'C:/Apps/Beta.exe', category: 'uncategorized' },
];

const unsubscribe = () => undefined;
// Subscription methods return their own unsubscribe function.
const listener = () => unsubscribe;

// Only what this flow needs: the startup normalizer fills in the rest.
const startupConfig = () => ({
  language: 'en',
  onboardingDone: false,
  categoriesList: [],
  shortcutsList: [],
});

/**
 * The onboarding imports into the config file, so the shelf only shows the
 * result if the renderer reloads it. This walks the real flow with a fake
 * electron bridge: onboarding on an empty install, import, and the imported
 * shortcuts visible while the assistant is still open (no restart).
 */
const setupBridge = () => {
  let loads = 0;
  const bridge = {
    loadConfig: vi.fn(async () => {
      loads += 1;
      return loads === 1 ? startupConfig() : { ...startupConfig(), __rev: 1, shortcutsList: IMPORTED };
    }),
    saveConfig: vi.fn(async () => ({ success: true })),
    getMonitors: vi.fn(async () => []),
    getSystemInfo: vi.fn(async () => ({
      memory: { total: 16, used: 8, percent: 50 },
      cpu: { model: 'Test CPU', cores: 8 },
      vram: null,
      uptime: 60,
    })),
    getDiskInfo: vi.fn(async () => ({ drives: [] })),
    getRunningProcesses: vi.fn(async () => []),
    getBundledAssetUrl: vi.fn(async () => ''),
    getUpdateStatus: vi.fn(async () => null),
    getAppVersions: vi.fn(async () => ({})),
    checkForUpdates: vi.fn(async () => null),
    scanImportSources: vi.fn(async (_sources: unknown[]) => ({ plan: { folders: [], shortcuts: [] }, errors: [] })),
    applyImportPlan: vi.fn(async () => ({ success: true, created: IMPORTED.length, updated: 0 })),
    undoLastImport: vi.fn(async () => ({ success: true })),
    setShelfHold: vi.fn(),
    notifications: {
      list: vi.fn(async () => emptyNotificationState()),
      addItems: vi.fn(async () => undefined),
      clear: vi.fn(async () => undefined),
      remove: vi.fn(async () => undefined),
      markSeen: vi.fn(async () => undefined),
      onChanged: listener,
      onOpenCenter: listener,
    },
    onReloadConfig: listener,
    onShelfStateChange: listener,
    onPlayLaunchSound: listener,
    onImportProgress: listener,
    onAlwaysOnTopBlurAttempt: listener,
    onOpenOnboarding: listener,
    onUpdateStatus: listener,
  };
  // Components can subscribe to more events than this flow needs; unknown
  // listeners get a no-op unsubscribe and unknown calls a resolved promise.
  const proxied = new Proxy(bridge as Record<string, unknown>, {
    get(target, property) {
      if (property in target) return target[property as string];
      if (typeof property === 'string' && /^on[A-Z]/.test(property)) return listener;
      return vi.fn(async () => undefined);
    },
  });
  (window as any).electronAPI = proxied;
  return bridge;
};

const text = () => document.body.textContent || '';

const findButton = (label: string) =>
  [...document.querySelectorAll('button')].find(button =>
    (button.getAttribute('aria-label') || button.textContent || '').trim() === label
  );

const click = async (label: string) => {
  const button = findButton(label);
  if (!button) throw new Error(`Button not found: ${label}`);
  await act(async () => {
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
};

// Every wait moves the fake clock installed by the test instead of sleeping
// on wall time, so the flow cannot flake into a timeout on a loaded machine.
const waitFor = async (predicate: () => boolean, label: string) => {
  for (let attempt = 0; attempt < 600; attempt += 1) {
    if (predicate()) return;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
  }
  throw new Error(`Timed out waiting for ${label}. Body: ${text().slice(0, 600)}`);
};

const originalDescriptor = Object.getOwnPropertyDescriptor(window, 'electronAPI');

afterAll(() => {
  vi.useRealTimers();
  if (originalDescriptor) Object.defineProperty(window, 'electronAPI', originalDescriptor);
  else delete (window as any).electronAPI;
});

describe('App · onboarding import', () => {
  it('shows the imported shortcuts on the shelf without restarting', async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    // Fake only the clock APIs the flow depends on. rAF, performance and the
    // microtask queue stay real: React's scheduler and promise-based bridge
    // calls must keep working, and the app reads performance.now() for the
    // boot minimum duration.
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
    });
    const bridge = setupBridge();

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
    (globalThis as any).IntersectionObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    Element.prototype.scrollIntoView = () => undefined;
    HTMLMediaElement.prototype.play = () => Promise.resolve();
    HTMLMediaElement.prototype.pause = () => undefined;
    HTMLMediaElement.prototype.load = () => undefined;

    // `isElectron` is read when App.tsx loads, so the bridge has to exist first.
    const { default: App } = await import('./App');
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await act(async () => {
      root.render(<App />);
    });

    await waitFor(() => text().includes('Welcome to CyberTray'), 'the onboarding assistant');
    expect(bridge.loadConfig).toHaveBeenCalledTimes(1);
    expect(text()).not.toContain('Imported Alpha');

    // The grid virtualizes rows, and jsdom reports a zero-height viewport, so
    // selection mode is the non-virtualized view where every name is rendered.
    await click('Selection mode');

    await click('CONTINUE');
    await waitFor(() => text().includes('Bring your shortcuts'), 'the import step');
    await click('IMPORT AND CONTINUE');

    await waitFor(() => text().includes('Imported Alpha'), 'the imported shortcut on the shelf');
    expect(bridge.scanImportSources).toHaveBeenCalledTimes(1);
    expect(bridge.scanImportSources.mock.calls[0][0]).toHaveLength(2);
    // The import writes to disk; the renderer has to read it back to refresh
    // the shelf before the assistant closes.
    expect(bridge.loadConfig).toHaveBeenCalledTimes(2);
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();

    await click('START USING CYBERTRAY');
    await waitFor(() => document.querySelector('[role="dialog"]') === null, 'the assistant to close');
    expect(text()).toContain('Imported Alpha');
    expect(text()).toContain('Imported Beta');

    await act(async () => {
      root.unmount();
    });
    container.remove();
    const keyWarnings = consoleError.mock.calls.filter(([message]) =>
      String(message).includes('unique "key"'),
    );
    expect(keyWarnings).toEqual([]);
    consoleError.mockRestore();
    // The flow itself no longer consumes wall time; the budget only covers
    // CPU-bound jsdom rendering of the whole App tree on slow CI runners.
  }, 45000);
});
