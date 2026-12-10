import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The guard is plain ESM without a type declaration; import it dynamically
// so vitest keeps typechecking the rest of the suite strict.
const { scanIpcChannels, scanPreloadBridge, formatInventory } = await import('../scripts/check-ipc-channels.mjs');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const inventoryPath = path.join(root, 'scripts', 'ipc-channels.json');

describe('ipc channels inventory', () => {
  it('regenerating from the sources produces no diff (idempotency)', () => {
    // git's autocrlf may hand the working tree CRLF endings while the
    // generator writes LF; the comparison is content-true either way.
    const normalize = (s: string) => s.replace(/\r\n/g, '\n');
    const committed = fs.readFileSync(inventoryPath, 'utf8');
    const regenerated = formatInventory(scanIpcChannels(root));
    expect(normalize(regenerated)).toBe(normalize(committed));
  });

  it('the scan finds a healthy channel surface', () => {
    const scan = scanIpcChannels(root);
    // Sanity floors: the app exposes dozens of channels on both directions.
    expect(scan.main.length).toBeGreaterThan(50);
    expect(scan.sent.length).toBeGreaterThan(10);
    expect(scan.main).toEqual([...scan.main].sort());
    expect(scan.sent).toEqual([...scan.sent].sort());
    expect(new Set(scan.main).size).toBe(scan.main.length);
  });

  it('every preload call resolves against a registered channel', () => {
    const scan = scanIpcChannels(root);
    const bridge = scanPreloadBridge(root);
    const mainSet = new Set(scan.main);
    const sentSet = new Set(scan.sent);
    expect(bridge.invoke.length).toBeGreaterThan(50);
    for (const channel of bridge.invoke) {
      expect(mainSet.has(channel), `preload invokes unregistered channel: ${channel}`).toBe(true);
    }
    for (const channel of bridge.sub) {
      expect(sentSet.has(channel), `preload subscribes to unsent event: ${channel}`).toBe(true);
    }
  });
});