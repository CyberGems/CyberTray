import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import React, { Profiler, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { emptyNotificationState } from './lib/notificationCenter';

/**
 * S1 regression guard: profiling App showed that telemetry polls and menu
 * toggles re-rendered every mounted ShortcutCard. The grid boundary is now
 * memoized with stable handlers, so unrelated App state updates must commit
 * without re-rendering the cards.
 */

const probe = { cardRenders: 0, commits: 0 };

vi.mock('./components/ShortcutCard', async (importOriginal) => {
  const actual = await importOriginal<{ default: React.ComponentType<any> }>();
  const Actual = actual.default;
  return {
    default: function ProbeCard(props: any) {
      probe.cardRenders += 1;
      return React.createElement(Actual, props);
    },
  };
});

vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 100,
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({ key: index, index, start: index * 100 })),
    measureElement: () => undefined,
    scrollToIndex: () => undefined,
  }),
}));

const unsubscribe = () => undefined;
const listener = () => unsubscribe;

const shortcuts = Array.from({ length: 24 }, (_, index) => ({
  id: index + 1,
  name: `App ${String(index + 1).padStart(2, '0')}`,
  path: `C:/Apps/app-${index + 1}.exe`,
  category: 'uncategorized',
  iconPath: '',
  isAdmin: false,
  isFavorite: false,
  delay: 0,
  usageCount: index,
}));

function setupBridge() {
  let shelfListener: ((visible: boolean) => void) | null = null;
  const bridge: any = {
    loadConfig: vi.fn(async () => ({
      language: 'en',
      onboardingDone: true,
      theme: 'cyan',
      surfaceTheme: 'default',
      folderSchemaVersion: 2,
      categoriesList: [],
      shortcutsList: shortcuts,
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
    onShelfStateChange: (cb: (visible: boolean) => void) => {
      shelfListener = cb;
      return unsubscribe;
    },
    notifications: {
      list: vi.fn(async () => emptyNotificationState()),
      onChanged: listener,
      onOpenCenter: listener,
    },
  };
  const proxied = new Proxy(bridge, {
    get(target, property) {
      if (property in target) return target[property as string];
      if (typeof property === 'string' && /^on[A-Z]/.test(property)) return listener;
      return vi.fn(async () => undefined);
    },
  });
  (window as any).electronAPI = proxied;
  return { bridge, shelf: (visible: boolean) => shelfListener?.(visible) };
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
  vi.useRealTimers();
});

afterAll(() => {
  if (originalElectron) Object.defineProperty(window, 'electronAPI', originalElectron);
  else delete (window as any).electronAPI;
  window.matchMedia = originalMatchMedia;
  (globalThis as any).ResizeObserver = originalResizeObserver;
});

async function waitFor(predicate: () => boolean, label: string) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (predicate()) return;
    await act(async () => { await vi.advanceTimersByTimeAsync(25); });
  }
  throw new Error(`Timed out waiting for ${label}`);
}

describe('App · render isolation', () => {
  it('does not re-render shortcut cards on telemetry polls or menu state changes', async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    window.matchMedia = ((query: string) => ({
      matches: false, media: query, onchange: null,
      addEventListener: () => undefined, removeEventListener: () => undefined,
      addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    (globalThis as any).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };

    probe.cardRenders = 0;
    probe.commits = 0;
    const { bridge, shelf } = setupBridge();
    const { default: App } = await import('./App');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root!.render(
        <Profiler id="app" onRender={() => { probe.commits += 1; }}>
          <App />
        </Profiler>,
      );
    });
    await waitFor(() => Boolean(container!.querySelector('[role="group"]')), 'the shortcut grid');
    expect(probe.cardRenders).toBe(24);

    await act(async () => {
      shelf(true);
      await vi.advanceTimersByTimeAsync(100);
    });
    const beforeTelemetry = { cardRenders: probe.cardRenders, commits: probe.commits };

    // The deferred light poll runs at 1500 ms and updates systemInfo in App.
    await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
    expect(bridge.getSystemInfo).toHaveBeenCalled();
    expect(probe.commits).toBeGreaterThan(beforeTelemetry.commits);
    expect(probe.cardRenders).toBe(beforeTelemetry.cardRenders);

    const beforeMenu = probe.cardRenders;
    const moreButton = [...container.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.getAttribute('aria-label') === 'More options');
    expect(moreButton).toBeDefined();
    await act(async () => {
      moreButton!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(container.querySelector('header [role="menu"]')).not.toBeNull();
    expect(probe.cardRenders).toBe(beforeMenu);
  });
});
