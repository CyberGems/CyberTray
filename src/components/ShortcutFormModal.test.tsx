import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import ShortcutFormModal from './ShortcutFormModal';
import { setLocale, translate } from '../locales';

const mounted: Array<{ root: ReturnType<typeof createRoot>; container: HTMLDivElement }> = [];

afterEach(() => {
  for (const { root, container } of mounted.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
});

function mount() {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  setLocale('en');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const setShortcutModal = vi.fn();
  const noop = vi.fn();
  act(() => {
    root.render(
      <ShortcutFormModal
        shortcutModal={{ open: true }}
        setShortcutModal={setShortcutModal}
        categories={[]}
        formName="Editor"
        setFormName={noop}
        formPath="C:\\Apps\\editor.exe"
        setFormPath={noop}
        formArgs=""
        setFormArgs={noop}
        formCwd=""
        setFormCwd={noop}
        formDelay={0}
        setFormDelay={noop}
        formCategory="all"
        setFormCategory={noop}
        formAdmin={false}
        setFormAdmin={noop}
        formHotkey=""
        setFormHotkey={noop}
        formIconPath=""
        setFormIconPath={noop}
        formFavorite={false}
        setFormFavorite={noop}
        formPinToTaskbar={false}
        setFormPinToTaskbar={noop}
        handleSaveShortcut={noop}
        handleBrowseFile={noop}
        handleBrowseIcon={noop}
        handleDeleteShortcut={noop}
        showTooltip={noop}
        hideTooltip={noop}
      />
    );
  });
  mounted.push({ root, container });
  return { container, setShortcutModal };
}

describe('ShortcutFormModal hotkey recording', () => {
  it('cancels recording on Escape without closing the modal', async () => {
    const { container, setShortcutModal } = mount();
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });

    const showAdvanced = container.querySelector<HTMLButtonElement>(
      `button[aria-label="${translate('app_advanced_show')}"]`
    );
    expect(showAdvanced).not.toBeNull();
    await act(async () => {
      showAdvanced!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    const recordButton = [...container.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => (button.textContent || '').trim() === translate('app_shortcut_none'));
    expect(recordButton).toBeDefined();
    await act(async () => {
      recordButton!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(recordButton!.getAttribute('data-hotkey-recording')).toBe('true');

    await act(async () => {
      recordButton!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
    expect(setShortcutModal).not.toHaveBeenCalled();
    expect(recordButton!.getAttribute('data-hotkey-recording')).toBeNull();
  });
});
