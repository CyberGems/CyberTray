import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

type WindowsHotspotSample = { x: number; y: number } | 'inactive-desktop';

/**
 * A warm helper answers in ~2ms, so 300ms is a generous per-request budget.
 * A cold .NET start is not: measured at ~1.1s on this machine. The old code
 * applied the warm budget to the first sample, killed the helper on every
 * timeout and waited out a 5s cooldown before spawning it again, so each read
 * paid the start cost again and the log filled with "cursor sample timed out"
 * forever. Now the connection is primed at spawn, the first sample gets a
 * cold-start grace period, and only a helper that misses the warm budget (or
 * never answers at all) is torn down and reported.
 */
const COLD_SAMPLE_TIMEOUT_MS = 5000;
const WARM_SAMPLE_TIMEOUT_MS = 300;

/** One request at a time. The helper exits if its parent closes stdin. */
export function createWindowsHotspotCursor(exePath: string, reportFailure: (reason: string) => void) {
  let connection: ReturnType<typeof start> | null = null;
  let pending: ((sample: WindowsHotspotSample | null) => void) | null = null;
  let retryAfter = 0;

  function stop() {
    const child = connection?.child;
    connection = null;
    pending?.(null);
    child?.kill();
  }

  function start() {
    const child = spawn(exePath, [], { windowsHide: true });
    child.stderr.resume();
    const lines = createInterface({ input: child.stdout });
    let warmed = false;

    function fail(reason: string) {
      if (connection?.child !== child) return;
      retryAfter = performance.now() + 5000;
      stop();
      reportFailure(reason);
    }

    child.on('error', (error) => fail(error.message));
    child.stdin.on('error', (error) => fail(error.message));
    child.once('close', (code) => fail(`exit ${code}`));
    lines.on('line', (line) => {
      if (connection?.child !== child || !pending) return;
      warmed = true;
      if (line === 'unavailable') {
        pending(null);
        return;
      }
      if (line === 'inactive-desktop') {
        pending('inactive-desktop');
        return;
      }
      const match = /^(-?\d+) (-?\d+)$/u.exec(line);
      if (!match) {
        fail('invalid cursor sample');
        return;
      }
      pending({ x: Number(match[1]), y: Number(match[2]) });
    });

    // Prime the helper so its start cost is paid once, while no read is
    // waiting on the warm budget.
    child.stdin.write('cursor\n');

    return { child, fail, isWarmed: () => warmed };
  }

  function read(): Promise<WindowsHotspotSample | null> {
    if (pending || performance.now() < retryAfter) return Promise.resolve(null);
    const conn = connection ??= start();

    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        pending = null;
        resolve(null);
        conn.fail('cursor sample timed out');
      }, conn.isWarmed() ? WARM_SAMPLE_TIMEOUT_MS : COLD_SAMPLE_TIMEOUT_MS);
      pending = (sample) => {
        clearTimeout(timeout);
        pending = null;
        resolve(sample);
      };
      conn.child.stdin.write('cursor\n');
    });
  }

  return { read, stop };
}