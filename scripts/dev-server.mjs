/**
 * Supervisor for `npm run dev`.
 *
 * vite-plugin-electron restarts the Electron app by taskkill-ing the previous
 * child. When two rebuilds race, or the app already exited on its own, the PID
 * is gone: taskkill exits non-zero, the plugin throws an unhandled error and
 * takes the whole dev server (and the visible window) down with it. This
 * wrapper keeps Vite's stdio intact and relaunches Vite when that specific
 * crash happens, with a bounded retry count so a genuine failure still
 * surfaces instead of looping forever.
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Override only so tooling can point the supervisor at a stub and exercise the
// relaunch path; the default is the real Vite binary.
const viteBin = process.env.CYBERTRAY_DEV_VITE_BIN
  ? path.resolve(process.env.CYBERTRAY_DEV_VITE_BIN)
  : path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');

// Same invocation `npm run dev` always used; the flags live here so the
// supervisor can relaunch Vite identically.
const DEV_ARGS = ['--port=3001', '--host=127.0.0.1'];

const MAX_RELAUNCHES = 5;
const WINDOW_MS = 10 * 60 * 1000;

let relaunches = 0;
let windowStart = Date.now();
let child = null;

/** The plugin dies inside taskkill; anything else must propagate. */
export function isTaskkillRace(stderrText) {
  return /taskkill/i.test(String(stderrText || ''));
}

function run() {
  child = spawn(process.execPath, [viteBin, ...DEV_ARGS], {
    cwd: root,
    stdio: ['inherit', 'inherit', 'pipe'],
  });

  let stderr = '';
  child.stderr.on('data', (chunk) => {
    const text = chunk.toString();
    stderr += text;
    process.stderr.write(text);
  });

  child.on('exit', (code, signal) => {
    if (signal) {
      // Ctrl+C reaches the whole process group; nothing to forward.
      process.exit(signal === 'SIGINT' ? 130 : 1);
    }
    if (code === 0) {
      process.exit(0);
    }
    if (isTaskkillRace(stderr)) {
      if (Date.now() - windowStart > WINDOW_MS) {
        windowStart = Date.now();
        relaunches = 0;
      }
      if (relaunches < MAX_RELAUNCHES) {
        relaunches += 1;
        process.stderr.write(
          `[dev-server] vite died in the electron restart race; relaunching (${relaunches}/${MAX_RELAUNCHES})\n`,
        );
        run();
        return;
      }
      process.stderr.write('[dev-server] relaunch budget exhausted; exiting\n');
    }
    process.exit(code ?? 1);
  });
}

process.on('SIGTERM', () => {
  child?.kill('SIGTERM');
});

// Only start when executed as the main module: the classifier above is
// imported by tests, and spawning Vite there would leak a dev server.
const invokedDirectly = process.argv[1]
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  run();
}