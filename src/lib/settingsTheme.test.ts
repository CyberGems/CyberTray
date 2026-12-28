/**
 * Theme guards for the settings surface. The Light surface remaps literal
 * Tailwind classes through a whitelist in index.css, so a new hover state or
 * tinted class can silently turn invisible there. These tests discover the
 * risky classes from the settings components and require a matching remap.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const css = fs.readFileSync(path.join(root, 'src/index.css'), 'utf8');
const lightStart = css.indexOf('/* Light surface: remap the literal palette to warm light values. */');
const lightEnd = css.indexOf('/* Gray surface:');
const grayEnd = css.indexOf('/* Gray + Silver:');
const silverEnd = css.indexOf('/* Branding wordmark:');

const lightBlock = css.slice(lightStart, lightEnd);
const silverBlock = css.slice(grayEnd, silverEnd);

const SETTINGS_COMPONENTS = [
  'SettingsPanel',
  'SettingsGeneralTab',
  'SettingsAppearanceTab',
  'SettingsShortcutsTab',
  'SettingsPrimitives',
  'SettingsWatcherSection',
  'SettingsHotspotsSection',
  'SettingsSoundSection',
  'BackupPanel',
  'TextFieldContextMenu',
  'Toggle',
  'HotkeyInput',
  'ThemePreviewCard',
].map((name) => path.join(root, 'src/components', `${name}.tsx`));

const sources = SETTINGS_COMPONENTS.map((file) => fs.readFileSync(file, 'utf8')).join('\n');

/** Classes that put dark blocks, light text or white-on-light hovers on Light. */
const LIGHT_RISK_RE = /\b((?:hover:)?(?:bg-(?:cyan|red|blue|purple|emerald|amber|slate)-(?:900|950)|bg-black\/\d+|border-(?:cyan|red|amber|purple|slate)-(?:700|800|900)(?:\/\d+)?|(?:hover:)?text-white|(?:hover:)?text-(?:cyan|red|amber|emerald|purple)-(?:200|300)|(?:hover:)?text-[a-z]+-\d+\/\d+|hover:(?:bg|border|text)-[a-z]+-\d+(?:\/\d+)?))\b/g;

function cssSelectorFor(className: string): string {
  // Tailwind escapes "/" and ":" in generated selectors.
  return `.${className.replace(/([:/[])/g, '\\$1')}`;
}

const riskyClasses = [...new Set([...sources.matchAll(LIGHT_RISK_RE)].map((match) => match[1]))].sort();

describe('settings surface theme coverage', () => {
  it('finds the settings components so the scan is not empty', () => {
    expect(SETTINGS_COMPONENTS.length).toBeGreaterThan(10);
    expect(riskyClasses.length).toBeGreaterThan(20);
  });

  it('remaps every light-unsafe color class on the Light surface', () => {
    const missing = riskyClasses.filter((className) => !lightBlock.includes(cssSelectorFor(className)));
    expect(missing).toEqual([]);
  });

  it('neutralizes the slate tone in Gray + Silver and avoids fixed cyan glows in settings', () => {
    expect(silverBlock).toContain('.bg-slate-500\\/10');
    expect(silverBlock).toContain('.border-slate-500\\/20');
    expect(sources).not.toContain('rgba(34,211,238,0.5)');
    expect(sources).not.toContain('accent-cyan-400');
  });
});
