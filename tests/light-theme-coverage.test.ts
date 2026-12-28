import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// B8: Light and Gray themes remap literal Tailwind palette utilities instead of
// using tokens everywhere. A new dark utility without a remap silently stays
// dark in Light, so this guard requires every palette utility used by the
// renderer to have a matching selector in src/index.css.
const root = path.resolve(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'src', 'index.css'), 'utf8');

function escapeClass(token: string): string {
  return token.replace(/[:/.%#[\]()]/g, (ch) => `\\${ch}`);
}

function collectSourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectSourceFiles(full, acc);
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\./.test(entry.name)) acc.push(full);
  }
  return acc;
}

describe('surface theme palette coverage', () => {
  it('remaps every slate/white/hex palette utility used by the renderer', () => {
    const tokenPattern = /(?<![\w-])((?:[a-z-]+:)*(?:bg|text|border|placeholder|ring|from|via|to)-(?:slate|gray|zinc|neutral|stone)-\d+(?:\/\d+)?|(?:[a-z-]+:)*bg-\[#[0-9a-fA-F]+\](?:\/\d+)?)/g;
    const missing = new Set<string>();
    for (const file of collectSourceFiles(path.join(root, 'src'))) {
      const source = fs.readFileSync(file, 'utf8');
      for (const match of source.matchAll(tokenPattern)) {
        const token = match[1];
        if (token.includes('[var(')) continue;
        if (css.includes(token) || css.includes(escapeClass(token))) continue;
        missing.add(token);
      }
    }
    expect([...missing].sort()).toEqual([]);
  });
});
