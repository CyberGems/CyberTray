/**
 * Theme guards for the settings surface. Settings colors now use semantic
 * --ct-* tokens, so literal Tailwind palette utilities must not come back and
 * Gray + Silver must neutralize functional accents through token overrides.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const css = fs.readFileSync(path.join(root, 'src/index.css'), 'utf8');
const silverStart = css.indexOf('/* Gray + Silver:');
const silverEnd = css.indexOf('/* Branding wordmark:');
const silverBlock = css.slice(silverStart, silverEnd);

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

/** Classes that used to put dark blocks, light text or white-on-light hovers on Light. */
const LIGHT_RISK_RE = /\b((?:hover:)?(?:bg-(?:cyan|red|blue|purple|emerald|amber|slate)-(?:900|950)|bg-black\/\d+|border-(?:cyan|red|amber|purple|slate)-(?:700|800|900)(?:\/\d+)?|(?:hover:)?text-(?:cyan|red|amber|emerald|purple)-(?:200|300)|(?:hover:)?text-[a-z]+-\d+\/\d+|hover:(?:bg|border|text)-[a-z]+-\d+(?:\/\d+)?))\b/g;

const riskyClasses = [...new Set([...sources.matchAll(LIGHT_RISK_RE)].map((match) => match[1]))].sort();

describe('settings surface theme coverage', () => {
  it('finds the settings components so the scan is not empty', () => {
    expect(SETTINGS_COMPONENTS.length).toBeGreaterThan(10);
    expect(sources.length).toBeGreaterThan(1000);
  });

  it('uses semantic tokens instead of literal palette utilities', () => {
    expect(riskyClasses).toEqual([]);
    expect(sources).not.toContain('rgba(34,211,238,0.5)');
    expect(sources).not.toContain('accent-cyan-400');
  });

  it('neutralizes functional accents in Gray + Silver through token overrides', () => {
    expect(silverBlock).toContain('--ct-info-400: #d4d4d8;');
    expect(silverBlock).toContain('--ct-success-400: #d4d4d8;');
    expect(silverBlock).toContain('--ct-blue-400: #d4d4d8;');
    expect(silverBlock).toContain('--ct-violet-400: #d4d4d8;');
    expect(silverBlock).toContain('--ct-warning-400: #d4d4d8;');
    expect(silverBlock).not.toContain('--ct-danger-400:');
    expect(silverBlock).not.toContain('--ct-rose-400:');
  });
});
