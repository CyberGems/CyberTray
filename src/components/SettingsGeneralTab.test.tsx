import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { setLocale, translate } from '../locales';
import SettingsGeneralTab from './SettingsGeneralTab';
import { createDefaultConfig } from '../lib/configDefaults';
import type { ComponentProps } from 'react';

/**
 * The general tab is a pure move out of SettingsPanel, so its contract is the
 * handlers it calls per control: this locks the wiring without re-testing the
 * panel shell.
 */

// MarqueeText and friends measure with ResizeObserver, which jsdom lacks.
(globalThis as any).ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const CONFIG = createDefaultConfig();

const activeRoots: Array<{ unmount: () => void }> = [];

afterEach(() => {
  for (const root of activeRoots.splice(0)) {
    act(() => {
      root.unmount();
    });
  }
});

function mount(props: Partial<ComponentProps<typeof SettingsGeneralTab>> = {}) {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  setLocale('en');
  const handleChangeLanguage = vi.fn();
  const handleUpdateConfigSetting = vi.fn();
  const setMonitor = vi.fn();
  const handleTogglePin = vi.fn();
  const onOpenOnboarding = vi.fn();
  const onAutoUpdateChange = vi.fn();
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(
      <SettingsGeneralTab
        config={CONFIG}
        monitors={[]}
        handleChangeLanguage={handleChangeLanguage}
        handleUpdateConfigSetting={handleUpdateConfigSetting}
        setMonitor={setMonitor}
        handleTogglePin={handleTogglePin}
        onOpenOnboarding={onOpenOnboarding}
        onAutoUpdateChange={onAutoUpdateChange}
        playFolderSound={vi.fn()}
        playLaunchSound={vi.fn()}
        playCyberBeep={vi.fn()}
        {...props}
      />,
    );
  });
  activeRoots.push(root);
  return { container, handleChangeLanguage, handleUpdateConfigSetting, setMonitor, handleTogglePin, onOpenOnboarding, onAutoUpdateChange };
}

function clickText(container: HTMLElement, text: string): HTMLElement {
  const button = Array.from(container.querySelectorAll('button'))
    .find((b) => (b.textContent || '').includes(text));
  if (!button) throw new Error('button not found: ' + text);
  act(() => {
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  return button as HTMLElement;
}

function clickAria(container: HTMLElement, label: string): void {
  const button = container.querySelector(`button[aria-label="${label}"]`);
  if (!button) throw new Error('aria button not found: ' + label);
  act(() => {
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

describe('SettingsGeneralTab', () => {
  it('draws every section of the general tab', () => {
    const { container } = mount();
    const text = container.textContent || '';
    for (const title of [
      translate('general_language'),
      translate('general_monitor'),
      translate('general_shortcut'),
      translate('onboarding_replay'),
      translate('general_hide_on_blur'),
      translate('general_always_on_top'),
      translate('general_hide_on_dead_zone'),
      translate('general_show_taskbar'),
      translate('sys_startup'),
      translate('watcher_title'),
      translate('general_hotspots'),
      translate('settings_sound_launch_enable'),
    ]) {
      expect(text).toContain(title);
    }
  });

  it('the language buttons report the chosen locale code', () => {
    const { container, handleChangeLanguage } = mount();
    clickText(container, 'Español');
    expect(handleChangeLanguage).toHaveBeenCalledWith('es');
  });

  it('Follow cursor pins the deployment to the cursor', () => {
    const { container, setMonitor } = mount();
    clickText(container, translate('general_monitor_follow'));
    expect(setMonitor).toHaveBeenCalledWith('follow-cursor');
  });

  it('each quick toggle reports its config key with the negated value', () => {
    const { container, handleUpdateConfigSetting } = mount();
    clickAria(container, translate('general_hide_on_blur'));
    expect(handleUpdateConfigSetting).toHaveBeenCalledWith('hideOnBlur', !CONFIG.hideOnBlur);
    clickAria(container, translate('general_hide_on_dead_zone'));
    expect(handleUpdateConfigSetting).toHaveBeenCalledWith('hideOnDeadZoneClick', !CONFIG.hideOnDeadZoneClick);
    clickAria(container, translate('general_show_taskbar'));
    expect(handleUpdateConfigSetting).toHaveBeenCalledWith('showTaskbarIcon', !CONFIG.showTaskbarIcon);
    clickAria(container, translate('sys_startup'));
    expect(handleUpdateConfigSetting).toHaveBeenCalledWith('autoLaunch', !CONFIG.autoLaunch);
  });

  it('always-on-top delegates to the panel pin handler', () => {
    const { container, handleTogglePin, handleUpdateConfigSetting } = mount();
    clickAria(container, translate('general_always_on_top'));
    expect(handleTogglePin).toHaveBeenCalled();
    expect(handleUpdateConfigSetting).not.toHaveBeenCalled();
  });

  it('the introduction row reopens the onboarding', () => {
    const { container, onOpenOnboarding } = mount();
    clickText(container, translate('onboarding_replay_btn'));
    expect(onOpenOnboarding).toHaveBeenCalled();
  });
});