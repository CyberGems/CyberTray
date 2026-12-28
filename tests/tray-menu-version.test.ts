import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// The tray menu is a standalone script loaded before the state IPC arrives, so
// its fallback version is written as a literal. Keep it in sync with
// package.json or the header briefly shows a stale version after an update.
const root = path.resolve(__dirname, '..');

describe('tray menu version fallback', () => {
  it('matches package.json everywhere a semver appears in tray-menu.js', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as { version: string };
    const source = fs.readFileSync(path.join(root, 'public', 'tray', 'tray-menu.js'), 'utf8');
    const versions = [
      ...source.matchAll(/version:\s*'(\d+\.\d+\.\d+)'/g),
      ...source.matchAll(/currentState\.version\)\s*\|\|\s*'(\d+\.\d+\.\d+)'/g),
    ].map((match) => match[1]);
    expect(versions.length).toBeGreaterThan(0);
    expect([...new Set(versions)]).toEqual([pkg.version]);
  });
});
