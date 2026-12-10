import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { setLocale } from '../locales';
import ShortcutFolderTile from './ShortcutFolderTile';
import type { CyberFolder } from '../lib/appUtils';
import type { ComponentProps } from 'react';
import type { CyberTrayConfig } from '../lib/configDefaults';

/**
 * The folder tile is a pure move out of ShortcutGrid, so its contract is the
 * handlers and the accessible name: this locks them without needing a folder
 * with children in the stored data.
 */

const FOLDER: CyberFolder = { id: 'tools', name: 'Tools', color: '#34d399', parentId: null, order: 0 };

const CONFIG = {
  monitorId: '1',
  shortcut: 'Alt+Shift+T',
  hideOnBlur: true,
  hotspotCorners: [],
  hotspotDelay: 300,
  alwaysOnTop: false,
  iconSize: 60,
  showTaskbarIcon: false,
  autoLaunch: false,
  hideOnDeadZoneClick: true,
  theme: 'cyan',
  blurLevel: 0,
  opacity: 1,
  bgType: 'solid',
  bgSolidColor: '#000',
  bgGradient: '',
  bgImage: '',
  bgCustomPath: '',
} as CyberTrayConfig;

// MarqueeText measures with ResizeObserver, which jsdom lacks.
(globalThis as any).ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const activeRoots: Array<{ unmount: () => void }> = [];

afterEach(() => {
  for (const root of activeRoots.splice(0)) {
    act(() => {
      root.unmount();
    });
  }
});

function mount(props: Partial<ComponentProps<typeof ShortcutFolderTile>> = {}) {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  setLocale('en');
  const onOpenFolder = vi.fn();
  const onFocusFolder = vi.fn();
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const handlers = {
    onOpenFolder,
    onFocusFolder,
    onFolderDragStart: vi.fn(),
    onFolderDragEnd: vi.fn(),
    onDropFolderChange: vi.fn(),
    onFolderDrop: vi.fn(),
    showTooltip: vi.fn(),
    hideTooltip: vi.fn(),
    setActiveFolderId: vi.fn(),
    registerFolder: vi.fn(),
    ...props,
  };
  act(() => {
    root.render(
      <ShortcutFolderTile
        folder={FOLDER}
        index={0}
        viewMode="grid"
        config={CONFIG}
        categories={[FOLDER]}
        folderTiles={[FOLDER]}
        selectionMode={false}
        columnCount={4}
        dropFolderId={null}
        draggingFolderId={null}
        tabbable
        {...handlers}
      />,
    );
  });
  activeRoots.push(root);
  return { onOpenFolder, onFocusFolder, container };
}

describe('ShortcutFolderTile', () => {
  it('announces itself with the open-folder label and the name', () => {
    const { container } = mount();
    const tile = container.querySelector('[aria-label]');
    expect(tile?.getAttribute("aria-label")).toBe('Open folder: Tools');
  });

  it('opens the folder on click and on Enter', () => {
    const { container, onOpenFolder, onFocusFolder } = mount();
    const tile = container.querySelector('[aria-label^="Open folder"]') as HTMLElement;
    act(() => {
      tile.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onOpenFolder).toHaveBeenCalledWith('tools');

    act(() => {
      tile.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(onOpenFolder).toHaveBeenCalledTimes(2);
    expect(onFocusFolder).not.toHaveBeenCalled();
  });

  it('moves focus to the neighbour on arrow keys', () => {
    const sibling: CyberFolder = { ...FOLDER, id: 'games', name: 'Games' };
    const { container, onFocusFolder } = mount({ folderTiles: [FOLDER, sibling] });
    const tile = container.querySelector('[aria-label^="Open folder"]') as HTMLElement;
    act(() => {
      tile.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    expect(onFocusFolder).toHaveBeenCalledWith(sibling);
  });

  it('does not open while in selection mode', () => {
    const { container, onOpenFolder } = mount({ selectionMode: true });
    const tile = container.querySelector('[aria-label^="Open folder"]') as HTMLElement;
    act(() => {
      tile.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onOpenFolder).not.toHaveBeenCalled();
  });
});