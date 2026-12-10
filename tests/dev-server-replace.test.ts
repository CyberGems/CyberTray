import { afterAll, describe, expect, it } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * End-to-end coverage of the replacement path: the app comes up (first probe
 * sighting) and then dies while vite stays alive, and the supervisor must
 * SIGTERM the old server and start a new one inside the shared budget. Until
 * now this branch was only exercised by hand.
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const supervisor = path.join(root, 'scripts', 'dev-server.mjs');

const stubDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cybertray-replace-'));
const viteLog = path.join(stubDir, 'vite-log.txt');

/** A vite stand-in that stays alive until SIGTERM. */
const aliveStub = path.join(stubDir, 'alive-vite.mjs');
fs.writeFileSync(aliveStub, [
  'import fs from "node:fs";',
  `const log = ${JSON.stringify(viteLog)};`,
  'fs.appendFileSync(log, "start " + process.pid + "\\n");',
  'process.on("SIGTERM", () => {',
  '  fs.appendFileSync(log, "sigterm\\n");',
  '  process.exit(0);',
  '});',
  'setInterval(() => {}, 1000);',
].join('\n'));

/**
 * A probe that answers "alive" on its first call and "dead" afterwards: the
 * watch only acts after it has seen the app, so the scenario is "the app
 * came up and then died while vite stayed running".
 */
const probeCounter = path.join(stubDir, 'probe-count.txt');
const dyingProbe = path.join(stubDir, 'dying-probe.mjs');
fs.writeFileSync(dyingProbe, [
  'import fs from "node:fs";',
  `const counter = ${JSON.stringify(probeCounter)};`,
  'let n = 0;',
  'try { n = Number.parseInt(fs.readFileSync(counter, "utf8"), 10) || 0; } catch {}',
  'n += 1;',
  'fs.writeFileSync(counter, String(n));',
  'process.stdout.write(n <= 1 ? "1\\n" : "0\\n");',
].join('\n'));

afterAll(() => {
  fs.rmSync(stubDir, { recursive: true, force: true });
});

function waitFor(predicate: () => boolean, timeoutMs: number): Promise<boolean> {
  const started = Date.now();
  return new Promise((resolve) => {
    const tick = () => {
      if (predicate()) { resolve(true); return; }
      if (Date.now() - started > timeoutMs) { resolve(false); return; }
      setTimeout(tick, 50);
    };
    tick();
  });
}

describe('dev-server supervisor replacement path', () => {
  it('replaces a live vite when the app dies after coming up, then shuts down cleanly', async () => {
    const sup = spawn(process.execPath, [supervisor], {
      cwd: root,
      env: {
        ...process.env,
        CYBERTRAY_DEV_VITE_BIN: aliveStub,
        CYBERTRAY_DEV_ELECTRON_PROBE_BIN: dyingProbe,
        CYBERTRAY_DEV_POLL_MS: '50',
        CYBERTRAY_DEV_MISSING_POLLS: '2',
        CYBERTRAY_DEV_NEVER_SEEN_POLLS: '100000',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    sup.stderr.on('data', (chunk) => { stderr += chunk.toString(); });

    // Two vite generations prove the replacement. The stub's SIGTERM marker
    // is NOT asserted: Windows force-terminates the child instead of letting
    // its handler run, so the marker only exists on POSIX systems.
    const replaced = await waitFor(() => {
      if (!fs.existsSync(viteLog)) return false;
      const log = fs.readFileSync(viteLog, 'utf8');
      return log.split('start ').length - 1 >= 2;
    }, 15000);
    expect(replaced).toBe(true);
    expect(stderr).toContain('electron died while vite stayed up; relaunching (1/5)');

    // SIGTERM ends the supervisor: on POSIX its handler forwards the signal
    // to the child and exits 0; on Windows kill('SIGTERM') is a forced
    // TerminateProcess and the exit arrives with code null (signal). Either
    // way the point is that it does not hang.
    const exitCode = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve('timeout'), 5000);
      sup.on('exit', (code) => { clearTimeout(timer); resolve(code); });
      sup.kill('SIGTERM');
    });
    expect(exitCode === 0 || exitCode === null).toBe(true);
  }, 30000);
});