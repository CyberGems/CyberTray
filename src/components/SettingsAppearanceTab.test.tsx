import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, type ComponentProps } from 'react';
import { createRoot } from 'react-dom/client';
import SettingsAppearanceTab from './SettingsAppearanceTab';
import { setLocale } from '../locales';
import { createDefaultConfig } from '../lib/configDefaults';

const noop = () => undefined;

const mounted: Array<{ root: ReturnType<typeof createRoot>; container: HTMLDivElement }> = [];

afterEach(() => {
  for (const { root, container } of mounted.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
});

function mount(overrides: Partial<ComponentProps<typeof SettingsAppearanceTab>> = {}) {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  setLocale('en');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const baseProps: ComponentProps<typeof SettingsAppearanceTab> = {
    config: createDefaultConfig(),
    handleUpdateConfigSetting: noop,
    playCyberBeep: noop,
    setViewMode: noop,
    setIconSortOrder: noop,
    setTempBgPath: noop,
    viewMode: 'grid',
    iconSortOrder: 'alpha',
    tempBgPath: '',
    handleApplyCustomBg: noop,
    handleBrowseBgImage: noop,
    ...overrides,
  };
  act(() => {
    root.render(<SettingsAppearanceTab {...baseProps} />);
  });
  mounted.push({ root, container });
  return { container };
}

describe('SettingsAppearanceTab · accent tints & layout order', () => {
  it('places the accent selector right below surface theme and before layout controls', () => {
    const { container } = mount();
    const units = Array.from(container.querySelectorAll('[data-settings-search-unit]')).map((el) =>
      el.getAttribute('data-settings-search-unit'),
    );
    const surfaceIndex = units.indexOf('appearance.surface');
    const accentIndex = units.indexOf('appearance.accent');
    const iconSizeIndex = units.indexOf('appearance.iconSize');

    expect(surfaceIndex).toBe(0);
    expect(accentIndex).toBe(surfaceIndex + 1);
    expect(iconSizeIndex).toBe(accentIndex + 1);
  });

  it('renders all 6 accent presets in order (Cyan first, Silver last) and keeps them active on Gray', () => {
    const handleUpdateConfigSetting = vi.fn();
    const { container } = mount({
      config: { ...createDefaultConfig(), surfaceTheme: 'gray', theme: 'purple' },
      handleUpdateConfigSetting,
    });

    const accentUnit = container.querySelector('[data-settings-search-unit="appearance.accent"]');
    expect(accentUnit).not.toBeNull();

    const buttons = Array.from(accentUnit!.querySelectorAll('button'));
    expect(buttons.map((b) => b.textContent?.trim())).toEqual([
      'Cyan',
      'Purple',
      'Amber',
      'Crimson',
      'Emerald',
      'Silver',
    ]);
    for (const button of buttons) {
      expect(button.disabled).toBe(false);
    }
    expect(buttons[1]?.getAttribute('aria-pressed')).toBe('true');

    act(() => {
      buttons[5]!.click();
    });
    expect(handleUpdateConfigSetting).toHaveBeenCalledWith('theme', 'silver');
  });

  it('preserves the selected accent tint when switching to Gray surface', () => {
    const handleUpdateConfigSetting = vi.fn();
    const { container } = mount({
      config: { ...createDefaultConfig(), surfaceTheme: 'default', theme: 'emerald' },
      handleUpdateConfigSetting,
    });

    const surfaceUnit = container.querySelector('[data-settings-search-unit="appearance.surface"]');
    const surfaceButtons = Array.from(surfaceUnit!.querySelectorAll('button'));
    act(() => {
      surfaceButtons[1]!.click();
    });

    expect(handleUpdateConfigSetting).toHaveBeenCalledTimes(1);
    expect(handleUpdateConfigSetting).toHaveBeenCalledWith('surfaceTheme', 'gray');
  });
});
