import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// B8: renderer colors are semantic --ct-* tokens per surface. This guard keeps
// literal Tailwind palette utilities, per-selector surface remaps and incomplete
// token ladders from slipping back into the UI.
const root = path.resolve(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'src', 'index.css'), 'utf8');

function collectSourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectSourceFiles(full, acc);
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\./.test(entry.name)) acc.push(full);
  }
  return acc;
}

function escapeSelector(selector: string): string {
  return selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function readBlockTokens(selector: string): Map<string, string> {
  const match = css.match(new RegExp(`${escapeSelector(selector)}\\s*\\{([\\s\\S]*?)\\n\\}`));
  if (!match) throw new Error(`Theme block not found: ${selector}`);
  const tokens = new Map<string, string>();
  for (const line of match[1].split('\n')) {
    const token = line.match(/--ct-([a-z0-9-]+):\s*([^;]+);/i);
    if (token) tokens.set(`--ct-${token[1]}`, token[2].trim());
  }
  return tokens;
}

const sourceFiles = collectSourceFiles(path.join(root, 'src'));
const PALETTE_PATTERN = /(?<![\w-])((?:[a-z-]+:)*(?:bg|text|border|placeholder|ring|from|via|to|fill|accent)-(?:slate|gray|zinc|neutral|stone|cyan|emerald|blue|purple|amber|red|rose)-\d+(?:\/\d+|\/\[[0-9.]+\])?)/g;

describe('surface theme token coverage', () => {
  it('uses no literal slate or accent palette utilities in the renderer', () => {
    const remaining = new Set<string>();
    for (const file of sourceFiles) {
      const source = fs.readFileSync(file, 'utf8');
      for (const match of source.matchAll(PALETTE_PATTERN)) {
        remaining.add(match[1]);
      }
    }
    expect([...remaining].sort()).toEqual([]);
  });

  it('keeps surface overrides on tokens instead of utility selector remaps', () => {
    const remapSelectors = css
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => /^\[data-surface="(?:light|gray)"\] \./.test(line))
      .filter((line) => /\.(?:bg-|text-|border-|ring-|from-|via-|to-|fill-|accent-|hover\\:|focus)/.test(line));
    expect(remapSelectors).toEqual([]);
  });

  it('defines every --ct-* token consumed by the renderer in the surface blocks', () => {
    const defaults = readBlockTokens('[data-surface="default"]');
    const missing = new Set<string>();
    for (const file of sourceFiles) {
      const source = fs.readFileSync(file, 'utf8');
      for (const match of source.matchAll(/var\((--ct-[a-z0-9-]+)\)/g)) {
        if (!defaults.has(match[1])) missing.add(match[1]);
      }
    }
    expect([...missing].sort()).toEqual([]);
  });

  it('defines the complete default --ct-* token set in Gray, Light and Silver overrides', () => {
    const defaults = readBlockTokens('[data-surface="default"]');
    const gray = readBlockTokens('[data-surface="gray"]');
    const light = readBlockTokens('[data-surface="light"]');
    const silver = readBlockTokens('[data-surface="gray"].theme-silver');

    expect(defaults.size).toBeGreaterThan(80);
    for (const [name, value] of defaults) {
      expect(value, `default ${name} value`).not.toBe('');
      expect(gray.has(name), `Gray is missing ${name}`).toBe(true);
      expect(light.has(name), `Light is missing ${name}`).toBe(true);
    }
    const missingInGray = [...defaults.keys()].filter((name) => !gray.has(name));
    const missingInLight = [...defaults.keys()].filter((name) => !light.has(name));
    const extraInGray = [...gray.keys()].filter((name) => !defaults.has(name));
    const extraInLight = [...light.keys()].filter((name) => !defaults.has(name));
    expect(missingInGray, 'Gray missing tokens').toEqual([]);
    expect(missingInLight, 'Light missing tokens').toEqual([]);
    expect(extraInGray, 'Gray extra tokens').toEqual([]);
    expect(extraInLight, 'Light extra tokens').toEqual([]);
    expect([...silver.keys()].filter((name) => !gray.has(name)), 'Silver overrides unknown tokens').toEqual([]);
  });
});
