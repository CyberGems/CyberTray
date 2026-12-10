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
 *
 * The mirror failure leaves Vite alive with the app gone (the race sometimes
 * kills the window without taking the server down). On Windows the supervisor
 * also watches for an electron process from this checkout and relaunches Vite
 * when it stays missing past a grace window, so the visible window comes back
 * without a manual restart. Both paths share the same bounded budget.
 */
import { spawn, execFileSync } from 'node:child_process';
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

// Electron watch: one poll every 5 s, three consecutive misses (~15 s) before
// treating the app as gone. The plugin's own restart race kills and respawns
// the window within seconds, so the grace window avoids false positives; a
// failed poll counts as alive rather than relaunching.
const ELECTRON_POLL_MS = 5000;
const ELECTRON_MISSING_POLLS = 3;
// If the app never comes up at all (~3 min of polling), warn once instead of
// relaunching: a failing build is fixed in the editor, not by restarting the
// server. The watch keeps polling so a late boot still arms it.
const ELECTRON_NEVER_SEEN_POLLS = 36;

// Test overrides (same spirit as CYBERTRAY_DEV_VITE_BIN): a stub probe stands
// in for the Windows process query, and the timings shrink so the end-to-end
// relaunch path runs in CI without waiting minutes.
const envInt = (name, fallback) => {
  const n = Number.parseInt(process.env[name] || '', 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};
const ELECTRON_PROBE_BIN = process.env.CYBERTRAY_DEV_ELECTRON_PROBE_BIN
  ? path.resolve(process.env.CYBERTRAY_DEV_ELECTRON_PROBE_BIN)
  : null;
const WATCH_POLL_MS = envInt('CYBERTRAY_DEV_POLL_MS', ELECTRON_POLL_MS);
const WATCH_MISSING_POLLS = envInt('CYBERTRAY_DEV_MISSING_POLLS', ELECTRON_MISSING_POLLS);
const WATCH_NEVER_SEEN_POLLS = envInt('CYBERTRAY_DEV_NEVER_SEEN_POLLS', ELECTRON_NEVER_SEEN_POLLS);

let relaunches = 0;
let windowStart = Date.now();
let child = null;
let stopElectronWatch = null;
// Set while the current child is being replaced on purpose (the electron-death
// path relaunches vite while it is still up); its exit is not a crash.
let replacingChild = false;
// Set by SIGTERM: the child's resulting exit (a signal on Windows, a clean
// code elsewhere) ends the supervisor quietly instead of reporting failure.
let shuttingDown = false;

/**
 * The plugin dies inside taskkill; anything else must propagate. The taskkill
 * message is localized (Spanish Windows prints "no se encontró el proceso"),
 * and taskkill writes it in the console code page, so the accented letters
 * reach this process mangled: the classifier matches the command name and the
 * ASCII-only shape of the localized errors ("ERROR:" + "proceso" / "The
 * process ... not found"). A vite exit carrying it is the race, whatever the
 * code.
 */
export function isTaskkillRace(stderrText) {
  const s = String(stderrText || '');
  return /taskkill/i.test(s)
    || /ERROR:.*proceso/i.test(s)
    || /ERROR: The process .* not found/i.test(s);
}

/**
 * Watches an injected liveness probe and fires `onDead` after `missingPolls`
 * consecutive misses — but only once the app has been seen alive at least
 * once. A cold start (vite boot, main/preload builds, electron launch) can
 * outlast the grace window, and relaunching vite mid-boot would interrupt
 * the very app being watched. A boot that never produces electron warns once
 * after `neverSeenPolls` polls and keeps watching: the failing build belongs
 * to the developer, not to the supervisor. Pure timer logic: tests drive it
 * with fake polls. Returns the stop function; a throwing probe is treated as
 * alive.
 */
export function watchElectronAlive({
  poll,
  intervalMs = ELECTRON_POLL_MS,
  missingPolls = ELECTRON_MISSING_POLLS,
  neverSeenPolls = ELECTRON_NEVER_SEEN_POLLS,
  onDead,
  log = () => {},
}) {
  let missing = 0;
  let armed = false;
  let polls = 0;
  let neverSeenWarned = false;
  let stopped = false;
  const timer = setInterval(() => {
    if (stopped) return;
    polls += 1;
    let alive = false;
    try {
      alive = poll();
    } catch {
      alive = true;
    }
    if (alive) {
      armed = true;
      missing = 0;
      return;
    }
    if (!armed) {
      if (!neverSeenWarned && polls >= neverSeenPolls) {
        neverSeenWarned = true;
        const minutes = Math.max(1, Math.round((neverSeenPolls * intervalMs) / 60_000));
        log(`[dev-server] the app has not come up after ~${minutes} min of watching; a failing build is the usual cause (no relaunch: it never booted)`);
      }
      return;
    }
    missing += 1;
    log(`[dev-server] electron process not seen (${missing}/${missingPolls})`);
    if (missing >= missingPolls) {
      missing = 0;
      stopped = true;
      clearInterval(timer);
      onDead();
    }
  }, intervalMs);
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}

/**
 * True when an electron.exe from this checkout is running. On Windows the
 * query is a PowerShell CIM count; a test stub (CYBERTRAY_DEV_ELECTRON_PROBE_BIN)
 * prints the count instead, which also enables the watch on other platforms.
 */
function probeElectronProcesses() {
  if (ELECTRON_PROBE_BIN) {
    const out = execFileSync(process.execPath, [ELECTRON_PROBE_BIN], { encoding: 'utf8', timeout: 10_000 });
    return Number.parseInt(String(out).trim(), 10) > 0;
  }
  if (process.platform !== 'win32') return true;
  const pattern = `*${root.replace(/\\/g, '\\\\').replace(/'/g, "''")}*`;
  const out = execFileSync('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-Command',
    "Get-CimInstance Win32_Process -Filter \"Name='electron.exe'\" | "
    + `Where-Object { $_.CommandLine -like '${pattern}' } | Measure-Object | Select-Object -ExpandProperty Count`,
  ], { encoding: 'utf8', timeout: 10_000, windowsHide: true });
  return Number.parseInt(String(out).trim(), 10) > 0;
}

/**
 * True while the child is still running and can be replaced on purpose. The
 * race path reaches the relaunch with an already-exited child (nothing to
 * replace); the electron-death path arrives with vite alive.
 */
export function shouldReplaceChild(childProcess) {
  return Boolean(childProcess) && childProcess.exitCode === null && childProcess.signalCode === null;
}

/** Shared bounded relaunch: the same budget covers both failure modes. */
function relaunchVite(reason, exitCode = 1) {
  if (Date.now() - windowStart > WINDOW_MS) {
    windowStart = Date.now();
    relaunches = 0;
  }
  if (relaunches >= MAX_RELAUNCHES) {
    process.stderr.write('[dev-server] relaunch budget exhausted; exiting\n');
    // Exhausting the budget is a failure even when the child exited 0.
    process.exit(exitCode || 1);
  }
  relaunches += 1;
  process.stderr.write(`[dev-server] ${reason}; relaunching (${relaunches}/${MAX_RELAUNCHES})\n`);
  // The electron-death path relaunches while vite is still up: replace it, or
  // two servers compete for the port and the app. On the race path vite has
  // already exited and there is nothing to replace.
  if (shouldReplaceChild(child)) {
    replacingChild = true;
    child.kill('SIGTERM');
  }
  run();
}

function run() {
  stopElectronWatch?.();
  stopElectronWatch = null;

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
    if (replacingChild) {
      // The intentional replacement's own shutdown; the new child takes over.
      replacingChild = false;
      return;
    }
    if (shuttingDown) {
      process.exit(0);
    }
    if (signal) {
      // Ctrl+C reaches the whole process group; nothing to forward.
      process.exit(signal === 'SIGINT' ? 130 : 1);
    }
    // The race wins over the exit code: the plugin sometimes shuts vite down
    // cleanly (exit 0) after taskkill hits an already-dead PID.
    if (isTaskkillRace(stderr)) {
      relaunchVite('vite died in the electron restart race', code ?? 1);
      return;
    }
    if (code === 0) {
      process.exit(0);
    }
    process.exit(code ?? 1);
  });

  // The watch needs a real probe: the Windows query, or a test stub that
  // enables the same path on any platform.
  if (process.platform === 'win32' || ELECTRON_PROBE_BIN) {
    stopElectronWatch = watchElectronAlive({
      poll: probeElectronProcesses,
      intervalMs: WATCH_POLL_MS,
      missingPolls: WATCH_MISSING_POLLS,
      neverSeenPolls: WATCH_NEVER_SEEN_POLLS,
      onDead: () => relaunchVite('electron died while vite stayed up'),
      log: (line) => process.stderr.write(line + '\n'),
    });
  }
}

process.on('SIGTERM', () => {
  shuttingDown = true;
  child?.kill('SIGTERM');
});

// Only start when executed as the main module: the classifiers above are
// imported by tests, and spawning Vite there would leak a dev server.
const invokedDirectly = process.argv[1]
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  run();
}