import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, type ComponentProps } from 'react';
import { createRoot } from 'react-dom/client';
import SettingsPanel from './SettingsPanel';
import TextFieldContextMenu from './TextFieldContextMenu';
import { setLocale, translate } from '../locales';
import { createDefaultConfig } from '../lib/configDefaults';

const noop = () => undefined;

beforeAll(() => {
  (globalThis as any).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  if (!Element.prototype.scrollTo) {
    (Element.prototype as any).scrollTo = () => {};
  }
  if (!(globalThis as any).requestAnimationFrame) {
    (globalThis as any).requestAnimationFrame = (cb: FrameRequestCallback) =>
      setTimeout(() => cb(Date.now()), 0) as unknown as number;
    (globalThis as any).cancelAnimationFrame = (id: number) => clearTimeout(id);
  }
  if (!window.matchMedia) {
    (window as any).matchMedia = () => ({
      matches: false,
      media: '',
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent() { return false; },
    });
  }
});

const baseProps = {
  showSettings: true,
  setShowSettings: noop,
  settingsTab: 'general' as const,
  setSettingsTab: noop,
  settingsSaved: false,
  config: createDefaultConfig(),
  monitors: [],
  shortcuts: [],
  tempBgPath: '',
  setTempBgPath: noop,
  handleChangeLanguage: noop,
  handleUpdateConfigSetting: noop,
  handleBrowseBgImage: noop,
  handleApplyCustomBg: noop,
  handleExportBackup: noop,
  handleImportBackup: noop,
  onFactoryReset: noop,
  onOpenImportSync: noop,
  onOpenOnboarding: noop,
  playFolderSound: noop,
  playLaunchSound: noop,
  playCyberBeep: noop,
  showAlert: noop,
  showConfirm: noop,
  saveDataToConfig: noop,
  viewMode: 'grid' as const,
  setViewMode: noop,
  iconSortOrder: 'alpha' as const,
  setIconSortOrder: noop,
  handleTogglePin: noop,
  onAutoUpdateChange: noop,
} satisfies ComponentProps<typeof SettingsPanel>;

const mounted: Array<{ root: ReturnType<typeof createRoot>; container: HTMLDivElement }> = [];

afterEach(() => {
  for (const { root, container } of mounted.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
});

function mount(overrides: Partial<ComponentProps<typeof SettingsPanel>> = {}) {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  setLocale('en');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(<SettingsPanel {...baseProps} {...overrides} />);
  });
  mounted.push({ root, container });
  return { container };
}

const searchInput = (container: HTMLElement) =>
  container.querySelector('input[type="search"]') as HTMLInputElement;

const unit = (container: HTMLElement, id: string) =>
  container.querySelector(`[data-settings-search-unit="${id}"]`);

function setQuery(container: HTMLElement, value: string) {
  const input = searchInput(container);
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    setter!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('SettingsPanel · búsqueda de ajustes', () => {
  it('muestra el buscador y filtra controles reales de la pestaña activa', () => {
    const { container } = mount();
    expect(searchInput(container).placeholder).toBe('Search settings...');
    expect(unit(container, 'general.language')).not.toBeNull();

    setQuery(container, 'unfocused');

    expect(unit(container, 'general.hideOnBlur')).not.toBeNull();
    expect(unit(container, 'general.language')).toBeNull();
    expect(container.querySelector('[data-settings-search-tab="general"]')).not.toBeNull();
    expect(container.querySelector('[data-settings-search-tab="appearance"]')).toBeNull();
    expect(container.textContent).toContain('1 setting found');
  });

  it('busca en todas las pestañas y agrupa por pestaña', () => {
    const { container } = mount();
    setQuery(container, 'windows');

    expect(container.querySelector('[data-settings-search-tab="general"]')).not.toBeNull();
    expect(container.querySelector('[data-settings-search-tab="shortcuts"]')).not.toBeNull();
    expect(unit(container, 'general.showTaskbar')).not.toBeNull();
    expect(unit(container, 'shortcuts.importOpen')).not.toBeNull();
  });

  it('muestra el estado vacío cuando nada coincide', () => {
    const { container } = mount();
    setQuery(container, 'zzzz');

    expect(container.querySelectorAll('[data-settings-search-unit]').length).toBe(0);
    expect(container.textContent).toContain('No settings match your search.');
  });

  it('el botón de limpiar restaura todos los controles de la pestaña', () => {
    const { container } = mount();
    setQuery(container, 'unfocused');
    const clear = container.querySelector('button[aria-label="Clear search"]') as HTMLButtonElement;
    expect(clear).not.toBeNull();

    act(() => clear.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    expect(searchInput(container).value).toBe('');
    expect(unit(container, 'general.language')).not.toBeNull();
    expect(unit(container, 'general.hideOnBlur')).not.toBeNull();
  });

  it('Escape limpia la consulta y un segundo Escape cierra el panel', () => {
    const setShowSettings = vi.fn();
    const { container } = mount({ setShowSettings });
    setQuery(container, 'unfocused');

    act(() => {
      searchInput(container).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(searchInput(container).value).toBe('');
    expect(setShowSettings).not.toHaveBeenCalled();

    act(() => {
      searchInput(container).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(setShowSettings).toHaveBeenCalledWith(false);
  });

  it('Ctrl+F enfoca y selecciona el buscador', () => {
    const { container } = mount();
    const close = container.querySelector(`button[aria-label="${translate('close_btn')}"]`) as HTMLButtonElement;
    expect(close).not.toBeNull();
    act(() => close.focus());
    expect(document.activeElement).toBe(close);

    act(() => {
      close.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true, cancelable: true }));
    });
    expect(document.activeElement).toBe(searchInput(container));
  });

  it('busca sobre los textos localizados y pliega acentos', () => {
    const { container } = mount();
    setLocale('es');
    setQuery(container, 'tamano');

    expect(searchInput(container).placeholder).toBe('Buscar ajustes...');
    expect(unit(container, 'appearance.iconSize')).not.toBeNull();
    expect(container.textContent).toContain('3 ajustes encontrados');
  });

  it('el campo de búsqueda abre el menú contextual de la app', async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    setLocale('en');
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(
        <>
          <TextFieldContextMenu />
          <SettingsPanel {...baseProps} />
        </>,
      );
    });
    mounted.push({ root, container });

    const input = searchInput(container);
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 12, clientY: 12 });
    await act(async () => {
      input.dispatchEvent(event);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(event.defaultPrevented).toBe(true);
    expect(document.querySelector('[role="menu"]')).not.toBeNull();
    expect(document.querySelectorAll('[role="menuitem"]').length).toBe(7);
  });

  it('el buscador usa el patrón de resaltado: sin anillo global y con subrayado de acento', () => {
    const { container } = mount();
    const input = searchInput(container);
    expect(input.getAttribute('data-focus-ring')).toBe('none');

    const wrapper = input.parentElement as HTMLElement;
    expect(wrapper.className).toContain('group');
    expect(wrapper.className).toContain('focus-within:border-[var(--ct-border-2)]');

    const underline = wrapper.querySelector(':scope > span.search-underline');
    expect(underline).not.toBeNull();
    expect(underline!.getAttribute('aria-hidden')).toBe('true');
    expect(underline!.className).toContain('group-focus-within:opacity-100');
    expect(underline!.className).toContain('scale-x-0');
  });

  it('no índice subajustes del vigilante cuando está apagado', () => {
    const off = mount();
    setQuery(off.container, 'desktop');
    expect(unit(off.container, 'general.watcherDesktop')).toBeNull();
    expect(unit(off.container, 'general.watcher')).not.toBeNull();

    const on = mount({ config: { ...createDefaultConfig(), watcherEnabled: true } });
    setQuery(on.container, 'desktop');
    expect(unit(on.container, 'general.watcherDesktop')).not.toBeNull();
  });
});
