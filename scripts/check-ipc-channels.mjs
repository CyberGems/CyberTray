/**
 * IPC surface guard: the canonical inventory (scripts/ipc-channels.json) must
 * match exactly what the sources register, and the preload bridge may only
 * reference channels from that inventory. Catches a channel dropped or
 * renamed by a refactor without its other side, which no type checker sees.
 *
 * Usage: node scripts/check-ipc-channels.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const ELECTRON_DIR = path.join(ROOT, 'electron');

function walkTs(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkTs(full, acc);
    else if (entry.name.endsWith('.ts')) acc.push(full);
  }
  return acc;
}

const inventoryPath = path.join(ROOT, 'scripts', 'ipc-channels.json');
if (!fs.existsSync(inventoryPath)) {
  console.error('ipc:check FAILED: missing scripts/ipc-channels.json');
  process.exit(1);
}
const inventory = JSON.parse(fs.readFileSync(inventoryPath, 'utf8'));

// Main process: ipcMain registrations and webContents.send events.
const mainFound = new Set();
const sentFound = new Set();
for (const file of walkTs(ELECTRON_DIR).filter((f) => !f.endsWith('preload.ts'))) {
  const src = fs.readFileSync(file, 'utf8');
  for (const m of src.matchAll(/ipcMain\.(?:handle|on)\(\s*'([^']+)'/g)) mainFound.add(m[1]);
  for (const m of src.matchAll(/\.send\(\s*'([^']+)'/g)) sentFound.add(m[1]);
}

// Preload bridge: renderer->main calls and main->renderer subscriptions.
const preloadSrc = fs.readFileSync(path.join(ELECTRON_DIR, 'preload.ts'), 'utf8');
const preloadInvoke = new Set();
for (const m of preloadSrc.matchAll(/ipcRenderer\.(?:invoke|send)\(\s*'([^']+)'/g)) preloadInvoke.add(m[1]);
const preloadSub = new Set();
for (const m of preloadSrc.matchAll(/ipcRenderer\.on\(\s*'([^']+)'/g)) preloadSub.add(m[1]);

const problems = [];
for (const ch of inventory.main) {
  if (!mainFound.has(ch)) problems.push(`inventory main channel not registered in sources: ${ch}`);
}
for (const ch of mainFound) {
  if (!inventory.main.includes(ch)) problems.push(`ipcMain channel missing from the inventory: ${ch}`);
}
for (const ch of inventory.sent) {
  if (!sentFound.has(ch)) problems.push(`inventory sent event never sent by main: ${ch}`);
}
for (const ch of sentFound) {
  if (!inventory.sent.includes(ch)) problems.push(`webContents.send event missing from the inventory: ${ch}`);
}
for (const ch of preloadInvoke) {
  if (!mainFound.has(ch)) problems.push(`preload calls a channel with no ipcMain registration: ${ch}`);
}
for (const ch of preloadSub) {
  if (!sentFound.has(ch)) problems.push(`preload subscribes to a channel main never sends: ${ch}`);
}

if (problems.length > 0) {
  console.error('ipc:check FAILED');
  for (const problem of problems) console.error(`  - ${problem}`);
  console.error('Update scripts/ipc-channels.json in the same commit as the change.');
  process.exit(1);
}

console.log(
  `ipc:check: ${inventory.main.length} main channels + ${inventory.sent.length} sent events match the inventory; `
  + `preload bridge (${preloadInvoke.size + preloadSub.size} calls) fully covered`
);