import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import ShortcutCard from './ShortcutCard';
import { createDefaultConfig } from '../lib/configDefaults';
import { setLocale } from '../locales';
import type { LibraryShortcut } from '../lib/appUtils';

if (typeof ResizeObserver === 'undefined') {
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = ResizeObserverStub;
}

const mounted: Array<{ root: ReturnType<typeof createRoot>; container: HTMLDivElement }> = [];

afterEach(() => {
  for (const { root, container } of mounted.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
});

function mount(viewMode: 'grid' | 'list', selectionMode = false) {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  setLocale('en');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const item: LibraryShortcut = {
    id: 1,
    name: 'Editor',
    path: 'C:\Apps\editor.exe',
    category: 'all',
    iconPath: '',
    isAdmin: false,
    isFavorite: true,
    delay: 0,
    usageCount: 0,
  };
  const noop = vi.fn();
  act(() => {
    root.render(
      <ShortcutCard
        item={item}
        index={0}
        viewMode={viewMode}
        selectionMode={selectionMode}
        selected={false}
        config={createDefaultConfig()}
        tabbable
        registerItem={noop}
        showTooltip={noop}
        hideTooltip={noop}
        onLaunch={noop}
        onSelect={noop}
        onContextMenu={noop}
        onDragStart={noop}
        onOpenEditModal={noop}
        setActiveId={noop}
        activeCategory="all"
        categories={[]}
      />
    );
  });
  mounted.push({ root, container });
  return container;
}

describe('ShortcutCard', () => {
  it.each(['grid', 'list'] as const)('keeps the edit action as a sibling in %s view, never nested in role=button', (viewMode) => {
    const container = mount(viewMode);
    const card = container.querySelector('[role="button"]');
    expect(card).not.toBeNull();
    expect(card?.querySelector('button')).toBeNull();
    const edit = container.querySelector<HTMLButtonElement>('button[aria-label="Edit shortcut"]');
    expect(edit).not.toBeNull();
    expect(edit?.parentElement).toBe(card?.parentElement);
  });
});
