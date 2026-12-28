import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, type ComponentProps } from 'react';
import { createRoot } from 'react-dom/client';
import SettingsAppearanceTab from './SettingsAppearanceTab';
import { setLocale, translate } from '../locales';
import { createDefaultConfig } from '../lib/configDefaults';
import { ACCENT_TINTS, accentTintColor } from '../lib/accentTints';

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

describe('SettingsAppearanceTab · unified appearance picker', () => {
  it('places theme and accent in one card with standard copy and before layout controls', () => {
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

    const card = container.querySelector('[data-appearance-card]');
    const surfaceUnit = container.querySelector('[data-settings-search-unit="appearance.surface"]');
    const accentUnit = container.querySelector('[data-settings-search-unit="appearance.accent"]');
    expect(card).not.toBeNull();
    expect(surfaceUnit?.parentElement).toBe(card);
    expect(accentUnit?.parentElement).toBe(card);
    expect(card?.textContent).toContain('Interface Theme');
    expect(card?.textContent).toContain('Toggle between CyberTray, Gray and Light Theme');
    expect(card?.textContent).toContain('Theme accent color');
    expect(card?.textContent).toContain('Choose the main color that defines the overall tone');
  });

  it('renders three theme cards with mini-window previews painted with the live tint', () => {
    const handleUpdateConfigSetting = vi.fn();
    const { container } = mount({
      config: { ...createDefaultConfig(), surfaceTheme: 'gray', theme: 'pink' },
      handleUpdateConfigSetting,
    });
    const surfaceUnit = container.querySelector('[data-settings-search-unit="appearance.surface"]')!;
    const cards = Array.from(surfaceUnit.querySelectorAll<HTMLButtonElement>('[data-theme-card]'));
    expect(cards.map((card) => card.getAttribute('data-theme-card'))).toEqual(['default', 'gray', 'light']);
    expect(cards.map((card) => card.getAttribute('aria-label'))).toEqual(['CyberTray', 'Gray', 'Light']);
    expect(cards.map((card) => card.getAttribute('role'))).toEqual(['radio', 'radio', 'radio']);
    expect(cards.map((card) => card.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false']);
    expect(cards[0]?.getAttribute('data-preview-accent')).toBe(accentTintColor('pink', 'default'));
    expect(cards[1]?.getAttribute('data-preview-accent')).toBe(accentTintColor('pink', 'gray'));
    expect(cards[2]?.getAttribute('data-preview-accent')).toBe(accentTintColor('pink', 'light'));

    act(() => cards[0]!.click());
    expect(handleUpdateConfigSetting).toHaveBeenCalledWith('surfaceTheme', 'default');
  });

  it('renders all ten colour-only accent swatches in canonical order with accessible names', () => {
    const handleUpdateConfigSetting = vi.fn();
    const { container } = mount({
      config: { ...createDefaultConfig(), surfaceTheme: 'gray', theme: 'purple' },
      handleUpdateConfigSetting,
    });
    const accentUnit = container.querySelector('[data-settings-search-unit="appearance.accent"]')!;
    const buttons = Array.from(accentUnit.querySelectorAll<HTMLButtonElement>('[data-tint-id]'));
    expect(buttons.map((button) => button.getAttribute('data-tint-id'))).toEqual(
      ACCENT_TINTS.map((tint) => tint.id),
    );
    expect(buttons.map((button) => button.getAttribute('role'))).toEqual(Array(10).fill('radio'));
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual(
      ACCENT_TINTS.map((tint) => translate(tint.labelKey)),
    );
    for (const button of buttons) {
      expect(button.disabled).toBe(false);
      // Colour only: no visible text label inside the swatch.
      expect(button.textContent?.trim()).toBe('');
    }
    // Legacy id 'purple' normalizes to the canonical violet swatch.
    expect(buttons[2]?.getAttribute('aria-checked')).toBe('true');
    expect(buttons.filter((button) => button.getAttribute('aria-checked') === 'true')).toHaveLength(1);

    act(() => buttons[3]!.click());
    expect(handleUpdateConfigSetting).toHaveBeenCalledWith('theme', 'pink');
  });

  it('keeps the selected accent when switching the surface theme', () => {
    const handleUpdateConfigSetting = vi.fn();
    const { container } = mount({
      config: { ...createDefaultConfig(), surfaceTheme: 'default', theme: 'emerald' },
      handleUpdateConfigSetting,
    });
    const surfaceUnit = container.querySelector('[data-settings-search-unit="appearance.surface"]')!;
    const cards = Array.from(surfaceUnit.querySelectorAll<HTMLButtonElement>('[data-theme-card]'));
    act(() => cards[1]!.click());
    expect(handleUpdateConfigSetting).toHaveBeenCalledTimes(1);
    expect(handleUpdateConfigSetting).toHaveBeenCalledWith('surfaceTheme', 'gray');

    const accentUnit = container.querySelector('[data-settings-search-unit="appearance.accent"]')!;
    const green = accentUnit.querySelector<HTMLButtonElement>('[data-tint-id="green"]');
    expect(green?.getAttribute('aria-checked')).toBe('true');
  });

  it('shows the localized tint name through the shared tooltip on hover and focus', () => {
    const showTooltip = vi.fn();
    const hideTooltip = vi.fn();
    const { container } = mount({ showTooltip, hideTooltip });
    const pink = container.querySelector<HTMLButtonElement>('[data-tint-id="pink"]')!;

    act(() => {
      pink.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    });
    expect(showTooltip).toHaveBeenCalledTimes(1);
    expect(showTooltip.mock.calls[0]?.[1]).toBe('Pink');
    act(() => {
      pink.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
    });
    expect(hideTooltip).toHaveBeenCalled();

    act(() => pink.focus());
    expect(showTooltip.mock.calls.at(-1)?.[1]).toBe('Pink');
    act(() => pink.blur());
    expect(hideTooltip.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('uses roving tabindex inside both radiogroups', () => {
    const { container } = mount({
      config: { ...createDefaultConfig(), surfaceTheme: 'gray', theme: 'pink' },
    });
    const cards = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-theme-card]'));
    expect(cards.map((card) => card.tabIndex)).toEqual([-1, 0, -1]);
    const tints = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-tint-id]'));
    expect(tints.filter((tint) => tint.tabIndex === 0).map((tint) => tint.getAttribute('data-tint-id'))).toEqual(['pink']);
    expect(tints.filter((tint) => tint.tabIndex === -1)).toHaveLength(tints.length - 1);
  });

  it('moves across the tint radiogroup with arrow keys', () => {
    const handleUpdateConfigSetting = vi.fn();
    const { container } = mount({ handleUpdateConfigSetting });
    const cyan = container.querySelector<HTMLButtonElement>('[data-tint-id="cyan"]')!;
    act(() => {
      cyan.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    });
    expect(handleUpdateConfigSetting).toHaveBeenCalledWith('theme', 'blue');

    act(() => {
      cyan.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    });
    expect(handleUpdateConfigSetting).toHaveBeenLastCalledWith('theme', 'silver');
  });
});
