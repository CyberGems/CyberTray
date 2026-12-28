import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// B8: renderer colors are semantic --ct-* tokens per surface. This guard keeps
// literal Tailwind palette utilities and per-selector surface remaps from
// slipping back into the UI.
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
    const defaultBlock = css.match(/\[data-surface="default"\] \{([\s\S]*?)\n\}/)?.[1] ?? '';
    const defined = new Set([...defaultBlock.matchAll(/(--ct-[a-z0-9-]+):/g)].map((match) => match[1]));
    const missing = new Set<string>();
    for (const file of sourceFiles) {
      const source = fs.readFileSync(file, 'utf8');
      for (const match of source.matchAll(/var\((--ct-[a-z0-9-]+)\)/g)) {
        if (!defined.has(match[1])) missing.add(match[1]);
      }
    }
    expect([...missing].sort()).toEqual([]);
  });
});
