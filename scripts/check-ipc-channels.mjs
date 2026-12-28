/**
 * IPC surface guard: the canonical inventory (scripts/ipc-channels.json) must
 * match exactly what the sources register, and the preload bridge may only
 * reference channels from that inventory. Catches a channel dropped or
 * renamed by a refactor without its other side, which no type checker sees.
 *
 * Usage:
 *   node scripts/check-ipc-channels.mjs            verify (exit 1 on drift)
 *   node scripts/check-ipc-channels.mjs --update   rewrite the inventory from
 *                                                  the sources and report the
 *                                                  added/removed channels
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const INVENTORY_COMMENT = 'Canonical IPC inventory for scripts/check-ipc-channels.mjs. main = ipcMain.handle/on channels (renderer to main); sent = webContents.send events (main to renderer). Both sides must match this list exactly; preload must only reference channels listed here.';

function walkTs(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkTs(full, acc);
    else if (entry.name.endsWith('.ts')) acc.push(full);
  }
  return acc;
}

/**
 * Scan the electron sources: every ipcMain registration (main list) and every
 * webContents.send event (sent list), sorted. The preload bridge is scanned
 * separately by the caller because its channels are references, not claims.
 */
export function scanIpcChannels(root) {
  const electronDir = path.join(root, 'electron');
  const mainFound = new Set();
  const sentFound = new Set();
  for (const file of walkTs(electronDir).filter((f) => !f.endsWith('preload.ts'))) {
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/(?:ipcMain\.(?:handle|on)|(?:handleIpc|onIpc))\(\s*'([^']+)'/g)) mainFound.add(m[1]);
    for (const m of src.matchAll(/\.send\(\s*'([^']+)'/g)) sentFound.add(m[1]);
  }
  return { main: [...mainFound].sort(), sent: [...sentFound].sort() };
}

/** The preload bridge: renderer->main calls and main->renderer subscriptions. */
export function scanPreloadBridge(root) {
  const preloadSrc = fs.readFileSync(path.join(root, 'electron', 'preload.ts'), 'utf8');
  const invoke = new Set();
  const sub = new Set();
  for (const m of preloadSrc.matchAll(/ipcRenderer\.(?:invoke|send)\(\s*'([^']+)'/g)) invoke.add(m[1]);
  for (const m of preloadSrc.matchAll(/ipcRenderer\.on\(\s*'([^']+)'/g)) sub.add(m[1]);
  return { invoke: [...invoke].sort(), sub: [...sub].sort() };
}

/** The inventory file content for a scan: stable key order and formatting. */
export function formatInventory(scan) {
  return JSON.stringify({
    $comment: INVENTORY_COMMENT,
    main: scan.main,
    sent: scan.sent,
  }, null, 2) + '\n';
}

function main() {
  const root = process.cwd();
  const inventoryPath = path.join(root, 'scripts', 'ipc-channels.json');
  const scan = scanIpcChannels(root);
  const update = process.argv.includes('--update');

  if (update) {
    const previous = fs.existsSync(inventoryPath)
      ? JSON.parse(fs.readFileSync(inventoryPath, 'utf8'))
      : { main: [], sent: [] };
    fs.writeFileSync(inventoryPath, formatInventory(scan));
    const addedMain = scan.main.filter((c) => !previous.main.includes(c));
    const removedMain = (previous.main || []).filter((c) => !scan.main.includes(c));
    const addedSent = scan.sent.filter((c) => !previous.sent.includes(c));
    const removedSent = (previous.sent || []).filter((c) => !scan.sent.includes(c));
    console.log(`ipc:check --update: inventory rewritten (${scan.main.length} main + ${scan.sent.length} sent)`);
    for (const [label, list] of [['main +', addedMain], ['main -', removedMain], ['sent +', addedSent], ['sent -', removedSent]]) {
      for (const ch of list) console.log(`  ${label} ${ch}`);
    }
    if (addedMain.length + removedMain.length + addedSent.length + removedSent.length === 0) {
      console.log('  no channel changes');
    }
    return 0;
  }

  if (!fs.existsSync(inventoryPath)) {
    console.error('ipc:check FAILED: missing scripts/ipc-channels.json');
    return 1;
  }
  const inventory = JSON.parse(fs.readFileSync(inventoryPath, 'utf8'));
  const mainFound = new Set(scan.main);
  const sentFound = new Set(scan.sent);
  const bridge = scanPreloadBridge(root);

  const problems = [];
  for (const ch of inventory.main) {
    if (!mainFound.has(ch)) problems.push(`inventory main channel not registered in sources: ${ch}`);
  }
  for (const ch of scan.main) {
    if (!inventory.main.includes(ch)) problems.push(`ipcMain channel missing from the inventory: ${ch}`);
  }
  for (const ch of inventory.sent) {
    if (!sentFound.has(ch)) problems.push(`inventory sent event never sent by main: ${ch}`);
  }
  for (const ch of scan.sent) {
    if (!inventory.sent.includes(ch)) problems.push(`webContents.send event missing from the inventory: ${ch}`);
  }
  for (const ch of bridge.invoke) {
    if (!mainFound.has(ch)) problems.push(`preload calls a channel with no ipcMain registration: ${ch}`);
  }
  for (const ch of bridge.sub) {
    if (!sentFound.has(ch)) problems.push(`preload subscribes to a channel main never sends: ${ch}`);
  }

  if (problems.length > 0) {
    console.error('ipc:check FAILED');
    for (const problem of problems) console.error(`  - ${problem}`);
    console.error('Regenerate with: node scripts/check-ipc-channels.mjs --update (same commit as the change).');
    return 1;
  }

  console.log(
    `ipc:check: ${inventory.main.length} main channels + ${inventory.sent.length} sent events match the inventory; `
    + `preload bridge (${bridge.invoke.length + bridge.sub.length} calls) fully covered`
  );
  return 0;
}

// Only run when executed as the main module: the scanners above are imported
// by the idempotency test.
const invokedDirectly = process.argv[1]
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  process.exit(main());
}