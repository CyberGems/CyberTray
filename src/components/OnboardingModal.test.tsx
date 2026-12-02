import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import OnboardingModal from './OnboardingModal';
import { setLocale } from '../locales';

const noop = () => undefined;

const render = (open: boolean, lang: string = 'es') => {
  setLocale(lang);
  return renderToString(
    <OnboardingModal
      open={open}
      shortcut="Alt+Shift+T"
      onSelectLanguage={noop}
      onShortcutChange={noop}
      onFinish={noop}
      playCyberBeep={noop}
    />
  );
};

// El botón del idioma activo es el único con aria-pressed="true".
const pressedLanguages = (html: string) => {
  const matches = [...html.matchAll(/<button[^>]*aria-pressed="true"[^>]*>([\s\S]*?)<\/button>/g)];
  return matches.map(match => match[1].replace(/<[^>]+>/g, '').trim());
};

describe('OnboardingModal', () => {
  it('no renderiza nada cuando está cerrado', () => {
    expect(render(false)).toBe('');
  });

  it('arranca en el paso de bienvenida e idioma', () => {
    const html = render(true);
    expect(html).toContain('Bienvenido a CyberTray');
    expect(html).toContain('IDIOMA');
    expect(html).toContain('Español');
    expect(html).toContain('English');
  });

  it('usa los textos en inglés cuando el idioma activo es inglés', () => {
    const html = render(true, 'en');
    expect(html).toContain('Welcome to CyberTray');
    expect(html).toContain('LANGUAGE');
  });

  it('marca el idioma activo y no muestra los pasos siguientes', () => {
    const html = render(true);
    expect(html).toContain('CONTINUAR');
    expect(html).not.toContain('Trae tus accesos');
    expect(html).not.toContain('Tu atajo global');
  });

  it('resalta el idioma del catálogo, no un valor heredado del config', () => {
    const html = render(true, 'de');
    expect(pressedLanguages(html)).toEqual(['Deutsch']);
  });
});
