import { afterAll, describe, expect, it } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Committed coverage of the dev-server supervisor's relaunch path, which until
 * now was only exercised by hand with stubs: the budget, the exit code and the
 * preserved Vite invocation.
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const supervisor = path.join(root, 'scripts', 'dev-server.mjs');

const stubDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cybertray-devstub-'));

/** Dies inside the taskkill race: the exact crash the supervisor survives. */
const raceStub = path.join(stubDir, 'race-stub.mjs');
fs.writeFileSync(raceStub, [
  'process.stdout.write("argv:" + JSON.stringify(process.argv.slice(2)) + "\\n");',
  'process.stderr.write("Error: Command failed: taskkill /pid 1 /T /F\\n");',
  'process.exit(1);',
].join('\n'));

/** Exits cleanly: nothing to relaunch. */
const okStub = path.join(stubDir, 'ok-stub.mjs');
fs.writeFileSync(okStub, [
  'process.stdout.write("argv:" + JSON.stringify(process.argv.slice(2)) + "\\n");',
  'process.exit(0);',
].join('\n'));

/**
 * The race on a Spanish Windows: taskkill's own error never says "taskkill"
 * and the plugin shuts vite down with exit 0. Both halves used to slip past
 * the supervisor.
 */
const esRaceStub = path.join(stubDir, 'es-race-stub.mjs');
fs.writeFileSync(esRaceStub, [
  'process.stdout.write("argv:" + JSON.stringify(process.argv.slice(2)) + "\\n");',
  // The mangled accent is what taskkill's console-code-page output really
  // looks like once UTF-8 decoding hits it.
  'process.stderr.write("ERROR: no se encontr\\uFFFD el proceso \\"28092\\".\\n");',
  'process.exit(0);',
].join('\n'));

afterAll(() => {
  fs.rmSync(stubDir, { recursive: true, force: true });
});

function runSupervisor(stub: string): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [supervisor], {
      cwd: root,
      env: { ...process.env, CYBERTRAY_DEV_VITE_BIN: stub },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk.toString(); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
    child.on('exit', (code) => resolve({ code, stdout, stderr }));
  });
}

describe('dev-server supervisor', () => {
  it('relaunches on the taskkill race until the budget is exhausted', async () => {
    const run = await runSupervisor(raceStub);
    const relaunches = (run.stderr.match(/relaunching \(\d\/5\)/g) || []).length;
    expect(relaunches).toBe(5);
    expect(run.stderr).toContain('relaunch budget exhausted');
    expect(run.code).toBe(1);
    // The wrapper keeps the documented Vite invocation.
    expect(run.stdout).toContain('--port=3001');
    expect(run.stdout).toContain('--host=127.0.0.1');
  }, 30000);

  it('does not relaunch when the child exits cleanly', async () => {
    const run = await runSupervisor(okStub);
    expect(run.code).toBe(0);
    expect(run.stderr).not.toContain('relaunching');
  }, 30000);

  it('relaunches on the localized race even when vite exits 0', async () => {
    const run = await runSupervisor(esRaceStub);
    const relaunches = (run.stderr.match(/relaunching \(\d\/5\)/g) || []).length;
    expect(relaunches).toBe(5);
    expect(run.stderr).toContain('relaunch budget exhausted');
    // Exhausting the budget is a failure whatever the child's exit code was.
    expect(run.code).toBe(1);
  }, 30000);
});