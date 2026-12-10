import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import SettingsPanel from './SettingsPanel';
import { LANGUAGE_OPTIONS, resolveLanguage } from '../shared/languages';
import { setLocale } from '../locales';
import { createDefaultConfig } from '../lib/configDefaults';

const noop = () => undefined;

const labelOf = (code: string) => LANGUAGE_OPTIONS.find(option => option.value === code)!.label;
const languageLabels = new Set(LANGUAGE_OPTIONS.map(option => option.label));

// Lo que hace el arranque: normaliza el idioma guardado y lo fija en el
// catálogo antes de que se pinte Ajustes.
const bootWith = (saved: string | undefined) => {
  setLocale(resolveLanguage(saved));
};

// Entre los botones con aria-pressed="true" (los interruptores de la pestaña
// también lo usan), los de idioma se reconocen por su etiqueta nativa.
const pressedLanguages = (html: string) => {
  const matches = [...html.matchAll(/<button[^>]*aria-pressed="true"[^>]*>([\s\S]*?)<\/button>/g)];
  return matches
    .map(match => match[1].replace(/<[^>]+>/g, '').trim())
    .filter(label => languageLabels.has(label));
};

const props = {
  showSettings: true,
  setShowSettings: noop,
  settingsTab: 'general' as const,
  setSettingsTab: noop,
  settingsSaved: false,
  config: {
    ...createDefaultConfig(),
    monitorId: 'follow-cursor',
    shortcut: 'Alt+Shift+T',
    hideOnBlur: true,
    alwaysOnTop: false,
    hideOnDeadZoneClick: false,
    showTaskbarIcon: true,
    autoLaunch: false,
    autoUpdate: true,
    watcherEnabled: false,
    watcherWatchDesktop: true,
    watcherWatchStartMenu: true,
    watcherWatchStore: true,
    watcherPromptSeconds: 10,
    hotspotCorners: [],
    hotspotDelay: 300,
  },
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
  playPinBlockSound: noop,
  showAlert: noop,
  showConfirm: noop,
  saveDataToConfig: noop,
  showChangePinForm: false,
  setShowChangePinForm: noop,
  currentPinInput: '',
  setCurrentPinInput: noop,
  newPinInput: '',
  setNewPinInput: noop,
  confirmPinInput: '',
  setConfirmPinInput: noop,
  changePinError: '',
  setChangePinError: noop,
  changePinSuccess: false,
  setChangePinSuccess: noop,
  showDisablePinPrompt: false,
  setShowDisablePinPrompt: noop,
  disablePinInput: '',
  setDisablePinInput: noop,
  disablePinError: '',
  setDisablePinError: noop,
  showEnablePinPrompt: false,
  setShowEnablePinPrompt: noop,
  enablePinInput: '',
  setEnablePinInput: noop,
  enableConfirmPinInput: '',
  setEnableConfirmPinInput: noop,
  enablePinError: '',
  setEnablePinError: noop,
  viewMode: 'grid' as const,
  setViewMode: noop,
  iconSortOrder: 'alpha' as const,
  setIconSortOrder: noop,
  handleTogglePin: noop,
  onAutoUpdateChange: noop,
};

describe('SettingsPanel · selector de idioma', () => {
  it('destaca el idioma guardado al arrancar en lugar del inglés', () => {
    bootWith('de');
    const pressed = pressedLanguages(renderToString(<SettingsPanel {...props} />));
    expect(pressed).toEqual([labelOf('de')]);
    expect(pressed).not.toContain(labelOf('en'));
  });

  it('normaliza un valor heredado del config antes de destacarlo', () => {
    bootWith('pt-BR');
    expect(pressedLanguages(renderToString(<SettingsPanel {...props} />))).toEqual([labelOf('pt')]);
  });

  it('sin idioma guardado destaca inglés y solo uno', () => {
    bootWith(undefined);
    expect(pressedLanguages(renderToString(<SettingsPanel {...props} />))).toEqual([labelOf('en')]);
  });
});
