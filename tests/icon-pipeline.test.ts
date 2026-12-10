/**
 * The icon pipeline with a fake context: the fs-backed decisions (PNG
 * persistence, data-URL embedding, the generic-icon migration and the cache
 * queries) are testable without Electron. The PowerShell extraction paths
 * are not exercised here.
 */
import { afterAll, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// store-apps (a dependency of the pipeline) imports Electron at module load;
// the tests never call it, so empty bindings are enough.
vi.mock('electron', () => ({ app: {}, nativeImage: {} }));

import { createIconPipeline, type IconPipelineContext } from '../electron/iconPipeline';
import { createDefaultConfig } from '../src/lib/configDefaults';

const tempRoots: string[] = [];

afterAll(() => {
  for (const root of tempRoots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

function makeCtx(overrides: Partial<IconPipelineContext> = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'iconpipe-'));
  tempRoots.push(root);
  const noElectron = () => { throw new Error('Electron is not available in tests'); };
  const ctx: IconPipelineContext = {
    getPath: () => root,
    getFileIcon: async () => noElectron(),
    readShortcutLink: () => null,
    createImageFromBuffer: () => noElectron(),
    createImageFromDataURL: () => noElectron(),
    createImageFromPath: () => noElectron(),
    getConfig: () => createDefaultConfig(),
    saveConfig: () => true,
    configFile: path.join(root, 'config.json'),
    ...overrides,
  };
  return { ctx, root };
}

/** A local file expressed the way persistPngBuffer writes it. */
function asLocalResourceUrl(filePath: string): string {
  return `local-resource:///${filePath.replace(/\\/g, '/')}`;
}

describe('pure helpers', () => {
  it('iconKeyForPath is deterministic and short', () => {
    const { ctx } = makeCtx();
    const pipeline = createIconPipeline(ctx);
    const key = pipeline.iconKeyForPath('C:/Apps/app.exe');
    expect(key).toMatch(/^[0-9a-f]{16}$/);
    expect(pipeline.iconKeyForPath('C:/Apps/app.exe')).toBe(key);
    expect(pipeline.iconKeyForPath('C:/Apps/other.exe')).not.toBe(key);
  });

  it('toLocalResourceUrl normalizes backslashes', () => {
    const { ctx } = makeCtx();
    const pipeline = createIconPipeline(ctx);
    expect(pipeline.toLocalResourceUrl('C:\\Icons\\app.png')).toBe('local-resource:///C:/Icons/app.png');
  });

  it('localResourceToFsPath rejects non-file URLs and missing files', () => {
    const { ctx, root } = makeCtx();
    const pipeline = createIconPipeline(ctx);
    expect(pipeline.localResourceToFsPath('')).toBeNull();
    expect(pipeline.localResourceToFsPath('data:image/png;base64,AA')).toBeNull();
    expect(pipeline.localResourceToFsPath('http://example.com/a.png')).toBeNull();
    expect(pipeline.localResourceToFsPath('https://example.com/a.png')).toBeNull();
    expect(pipeline.localResourceToFsPath(asLocalResourceUrl(path.join(root, 'gone.png')))).toBeNull();

    const file = path.join(root, 'real.png');
    fs.writeFileSync(file, Buffer.alloc(40, 1));
    expect(pipeline.localResourceToFsPath(asLocalResourceUrl(file))).toBe(file);
  });
});

describe('persistShortcutIconsInPlace', () => {
  it('writes data-URL icons to the icons folder and keeps file URLs', () => {
    const { ctx, root } = makeCtx();
    const pipeline = createIconPipeline(ctx);
    const png = Buffer.alloc(64, 7);
    const dataUrl = 'data:image/png;base64,' + png.toString('base64');

    const result = pipeline.persistShortcutIconsInPlace([
      { id: 1, name: 'A', path: 'C:/a.exe', iconPath: dataUrl },
      { id: 2, name: 'B', path: 'C:/b.exe', iconPath: 'local-resource:///keep.png' },
    ]);

    expect(result).toBeDefined();
    expect(result![0].iconPath).toMatch(/^local-resource:\/\/\//);
    expect(result![1].iconPath).toBe('local-resource:///keep.png');

    const iconsDir = path.join(root, 'icons');
    const files = fs.readdirSync(iconsDir);
    expect(files).toHaveLength(1);
    expect(fs.readFileSync(path.join(iconsDir, files[0]))).toEqual(png);
  });

  it('passes non-array input through', () => {
    const { ctx } = makeCtx();
    const pipeline = createIconPipeline(ctx);
    expect(pipeline.persistShortcutIconsInPlace(undefined)).toBeUndefined();
  });
});

describe('embedIconsInShortcuts / embedIconsInBackupPayload', () => {
  it('embeds an existing icon file as a data URL', () => {
    const { ctx, root } = makeCtx();
    const pipeline = createIconPipeline(ctx);
    const file = path.join(root, 'icon.png');
    const png = Buffer.alloc(64, 3);
    fs.writeFileSync(file, png);

    const embedded = pipeline.embedIconsInShortcuts([
      { id: 1, name: 'A', path: 'C:/a.exe', iconPath: asLocalResourceUrl(file) },
      { id: 2, name: 'B', path: 'C:/b.exe', iconPath: 'http://example.com/remote.png' },
    ]);

    expect(embedded[0].iconPath).toBe('data:image/png;base64,' + png.toString('base64'));
    expect(embedded[1].iconPath).toBe('http://example.com/remote.png');
  });

  it('embeds both shortcut key names inside a backup payload and keeps invalid JSON as-is', () => {
    const { ctx, root } = makeCtx();
    const pipeline = createIconPipeline(ctx);
    const file = path.join(root, 'icon.png');
    const png = Buffer.alloc(64, 5);
    fs.writeFileSync(file, png);
    const dataUrl = 'data:image/png;base64,' + png.toString('base64');

    const payload = JSON.stringify({
      shortcuts: [{ id: 1, iconPath: asLocalResourceUrl(file) }],
      shortcutsList: [{ id: 2, iconPath: asLocalResourceUrl(file) }],
      config: { shortcutsList: [{ id: 3, iconPath: asLocalResourceUrl(file) }] },
    });
    const parsed = JSON.parse(pipeline.embedIconsInBackupPayload(payload));
    expect(parsed.shortcuts[0].iconPath).toBe(dataUrl);
    expect(parsed.shortcutsList[0].iconPath).toBe(dataUrl);
    expect(parsed.config.shortcutsList[0].iconPath).toBe(dataUrl);

    expect(pipeline.embedIconsInBackupPayload('not json')).toBe('not json');
  });
});

describe('migrateGenericUrlIcons', () => {
  it('clears icons shared by two or more .url shortcuts', () => {
    const { ctx, root } = makeCtx();
    const pipeline = createIconPipeline(ctx);
    const shared = path.join(root, 'shared.png');
    fs.writeFileSync(shared, Buffer.alloc(64, 9));
    const sharedUrl = asLocalResourceUrl(shared);
    const other = path.join(root, 'other.png');
    fs.writeFileSync(other, Buffer.alloc(64, 3));
    const otherUrl = asLocalResourceUrl(other);

    const config = createDefaultConfig();
    config.shortcutsList = [
      { id: 1, name: 'Web1', path: 'https://a.example', iconPath: sharedUrl },
      { id: 2, name: 'Web2', path: 'https://b.example', iconPath: sharedUrl },
      { id: 3, name: 'Web3', path: 'https://c.example', iconPath: otherUrl },
    ];

    let saved: { shortcutsList?: unknown[] } | null = null;
    const migrated = createIconPipeline({
      ...ctx,
      getConfig: () => config,
      saveConfig: (patch) => { saved = patch as { shortcutsList?: unknown[] }; return true; },
    });
    migrated.migrateGenericUrlIcons();

    expect(saved).not.toBeNull();
    const list = saved!.shortcutsList as Array<{ iconPath?: string }>;
    expect(list[0].iconPath).toBe('');
    expect(list[1].iconPath).toBe('');
    expect(list[2].iconPath).toBe(otherUrl);
  });

  it('does not save when every icon is unique or there is only one candidate', () => {
    const { ctx, root } = makeCtx();
    const fileA = path.join(root, 'a.png');
    const fileB = path.join(root, 'b.png');
    fs.writeFileSync(fileA, Buffer.alloc(64, 1));
    fs.writeFileSync(fileB, Buffer.alloc(64, 2));

    const config = createDefaultConfig();
    config.shortcutsList = [
      { id: 1, name: 'Web1', path: 'https://a.example', iconPath: asLocalResourceUrl(fileA) },
      { id: 2, name: 'Web2', path: 'https://b.example', iconPath: asLocalResourceUrl(fileB) },
    ];

    let saved = false;
    const pipeline = createIconPipeline({
      ...ctx,
      getConfig: () => config,
      saveConfig: () => { saved = true; return true; },
    });
    pipeline.migrateGenericUrlIcons();
    expect(saved).toBe(false);
  });
});

describe('cache queries', () => {
  it('track packaged-logo misses and never invent logos', () => {
    const { ctx } = makeCtx();
    const pipeline = createIconPipeline(ctx);

    expect(pipeline.getPackagedLogo('Outlook')).toBeUndefined();
    expect(pipeline.hasPackagedLogo('Outlook')).toBe(false);
    expect(pipeline.isPackagedLogoMiss('outlook')).toBe(false);

    pipeline.markPackagedLogoMiss('Outlook');
    expect(pipeline.isPackagedLogoMiss('outlook')).toBe(true);
    pipeline.forgetPackagedLogoMiss('OUTLOOK');
    expect(pipeline.isPackagedLogoMiss('outlook')).toBe(false);

    expect(() => pipeline.clearIconPngCache()).not.toThrow();
    expect(() => pipeline.deletePackagedLogo('Outlook')).not.toThrow();
  });
});