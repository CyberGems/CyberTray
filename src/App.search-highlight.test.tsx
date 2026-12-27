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

describe('App · search highlight', () => {
  it('draws the standard highlight on the main search and opts out of the global ring', async () => {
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

    setupBridge();
    const { default: App } = await import('./App');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => root!.render(<App />));

    await waitFor(
      () => Boolean(container!.querySelector('input[aria-label="Search shortcuts..."]')),
      'the main search input',
    );

    const input = container.querySelector('input[aria-label="Search shortcuts..."]') as HTMLInputElement;
    expect(input.getAttribute('data-focus-ring')).toBe('none');

    const wrapper = input.parentElement as HTMLElement;
    expect(wrapper.className).toContain('group');
    expect(wrapper.className).toContain('focus-within:w-[');

    const underline = wrapper.querySelector(':scope > span.search-underline');
    expect(underline).not.toBeNull();
    expect(underline!.getAttribute('aria-hidden')).toBe('true');
    expect(underline!.className).toContain('group-focus-within:opacity-100');
    expect(underline!.className).toContain('scale-x-0');
  });
});
