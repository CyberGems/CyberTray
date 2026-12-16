import { describe, expect, it } from 'vitest';
import { setLocale, translate } from '../locales';
import {
  getSettingsSearchTokens,
  matchSettingsSearch,
  normalizeSettingsSearchText,
  SETTINGS_SEARCH_ENTRIES,
  SETTINGS_SEARCH_TAB_ORDER,
  settingsTextMatchesTokens,
  type SettingsSearchAvailability,
} from './settingsSearch';

const availability = (overrides: Partial<SettingsSearchAvailability> = {}): SettingsSearchAvailability => ({
  isDesktop: false,
  supportsAutoUpdates: false,
  watcherEnabled: false,
  bgType: 'gradient',
  ...overrides,
});

describe('settingsSearch', () => {
  it('normaliza mayúsculas, acentos y espacios sobrantes', () => {
    expect(normalizeSettingsSearchText('  Configuración   AVANZADA ')).toBe('configuracion avanzada');
    expect(normalizeSettingsSearchText('Tamaño de iconos')).toBe('tamano de iconos');
  });

  it('divide la consulta en tokens únicos y trata solo espacios como vacío', () => {
    expect(getSettingsSearchTokens('  Hide   hide  UNFOCUSED ')).toEqual(['hide', 'unfocused']);
    expect(getSettingsSearchTokens('   ')).toEqual([]);
    expect(getSettingsSearchTokens('')).toEqual([]);
  });

  it('exige que todos los tokens aparezcan en el texto del ajuste', () => {
    expect(settingsTextMatchesTokens('Hide when unfocused', ['hide', 'unfocused'])).toBe(true);
    expect(settingsTextMatchesTokens('Hide when unfocused', ['hide', 'missing'])).toBe(false);
    expect(settingsTextMatchesTokens('Hide when unfocused', [])).toBe(false);
  });

  it('mantiene ids únicos y una pestaña válida para cada entrada', () => {
    const ids = SETTINGS_SEARCH_ENTRIES.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const entry of SETTINGS_SEARCH_ENTRIES) {
      expect(SETTINGS_SEARCH_TAB_ORDER).toContain(entry.tab);
    }
  });

  it('encuentra un ajuste por su etiqueta en inglés', () => {
    setLocale('en');
    const result = matchSettingsSearch('hotkey', translate, availability());
    expect(result.matchedIds.has('general.shortcut')).toBe(true);
    expect(result.matchedTabs.has('general')).toBe(true);
    // The factory reset description also mentions hotkeys in another tab.
    expect(result.matchedIds.has('shortcuts.reset')).toBe(true);
  });

  it('busca en todas las pestañas y devuelve las pestañas con coincidencias', () => {
    setLocale('en');
    const result = matchSettingsSearch('windows', translate, availability());
    expect(result.matchedTabs.has('general')).toBe(true);
    expect(result.matchedTabs.has('shortcuts')).toBe(true);
    expect(result.matchedIds.has('general.showTaskbar')).toBe(true);
    expect(result.matchedIds.has('shortcuts.importOpen')).toBe(true);
  });

  it('encuentra el tinte plata en inglés y español bajo appearance.accent', () => {
    setLocale('en');
    expect(matchSettingsSearch('silver', translate, availability()).matchedIds.has('appearance.accent')).toBe(true);
    setLocale('es');
    expect(matchSettingsSearch('plata', translate, availability()).matchedIds.has('appearance.accent')).toBe(true);
  });

  it('pliega acentos sobre los textos localizados', () => {
    setLocale('es');
    const result = matchSettingsSearch('tamano', translate, availability());
    expect(result.matchedIds.has('appearance.iconSize')).toBe(true);
  });

  it('usa las etiquetas del idioma activo al cambiar de locale', () => {
    setLocale('de');
    const result = matchSettingsSearch('sprache', translate, availability());
    expect(result.matchedIds.has('general.language')).toBe(true);
    setLocale('en');
    const english = matchSettingsSearch('sprache', translate, availability());
    expect(english.matchedIds.has('general.language')).toBe(false);
  });

  it('no indexa ajustes condicionales inactivos', () => {
    setLocale('en');
    const watcherOff = matchSettingsSearch('microsoft store', translate, availability());
    expect(watcherOff.matchedIds.has('general.watcherStore')).toBe(false);
    const watcherOn = matchSettingsSearch('microsoft store', translate, availability({ watcherEnabled: true }));
    expect(watcherOn.matchedIds.has('general.watcherStore')).toBe(true);

    const gradient = matchSettingsSearch('gradient', translate, availability({ bgType: 'gradient' }));
    expect(gradient.matchedIds.has('appearance.bgGradients')).toBe(true);
    const image = matchSettingsSearch('gradient', translate, availability({ bgType: 'image' }));
    expect(image.matchedIds.has('appearance.bgGradients')).toBe(false);

    const browser = matchSettingsSearch('frequency', translate, availability({ isDesktop: false }));
    expect(browser.matchedIds.has('backups.frequency')).toBe(false);
    const desktop = matchSettingsSearch('frequency', translate, availability({ isDesktop: true }));
    expect(desktop.matchedIds.has('backups.frequency')).toBe(true);
  });

  it('una consulta vacía no filtra nada', () => {
    const result = matchSettingsSearch('   ', translate, availability());
    expect(result.tokens).toEqual([]);
    expect(result.matchedIds.size).toBe(0);
    expect(result.matchedTabs.size).toBe(0);
  });
});
