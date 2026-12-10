import { afterEach, describe, expect, it, vi } from 'vitest';

// The supervisor is plain ESM without a type declaration; import it dynamically
// so vitest keeps typechecking the rest of the suite strict.
const { watchElectronAlive } = await import('../scripts/dev-server.mjs');

/**
 * The electron watch drives the "vite alive, app gone" relaunch. The probe is
 * injected, so the timer logic is testable without Windows or a real app.
 */

afterEach(() => {
  vi.useRealTimers();
});

function setup(polls: Array<boolean | (() => boolean)>, overrides: Record<string, unknown> = {}) {
  vi.useFakeTimers();
  let i = 0;
  const poll = () => {
    const entry = polls[Math.min(i, polls.length - 1)] ?? false;
    i += 1;
    return typeof entry === 'function' ? entry() : entry;
  };
  const onDead = vi.fn();
  const log = vi.fn();
  const stop = watchElectronAlive({
    poll,
    intervalMs: 10,
    missingPolls: 3,
    onDead,
    log,
    ...overrides,
  });
  return { onDead, log, stop };
}

describe('watchElectronAlive', () => {
  it('stays silent until the app has been seen once', () => {
    // A cold start outlasts the grace window: relaunching mid-boot would
    // interrupt the very app being watched.
    const { onDead, log, stop } = setup([false]);
    vi.advanceTimersByTime(100);
    expect(onDead).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
    stop();
  });

  it('fires onDead after consecutive misses following the first sighting', () => {
    const { onDead, stop } = setup([true, false, false, false]);
    vi.advanceTimersByTime(30);
    expect(onDead).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10);
    expect(onDead).toHaveBeenCalledTimes(1);
    stop();
  });

  it('resets the counter when the app comes back', () => {
    const { onDead, stop } = setup([true, false, false, true, false, false, false]);
    vi.advanceTimersByTime(30);
    // one miss pair so far: below the threshold of three.
    expect(onDead).not.toHaveBeenCalled();
    vi.advanceTimersByTime(30);
    // a sighting resets, then two more misses: still below the threshold.
    expect(onDead).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10);
    expect(onDead).toHaveBeenCalledTimes(1);
    stop();
  });

  it('treats a throwing probe as alive', () => {
    const { onDead, log, stop } = setup([() => { throw new Error('poll failed'); }]);
    vi.advanceTimersByTime(100);
    expect(onDead).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
    stop();
  });

  it('stops watching on demand and never fires twice', () => {
    const { onDead, stop } = setup([true, false, false, false, false]);
    vi.advanceTimersByTime(20);
    stop();
    vi.advanceTimersByTime(100);
    expect(onDead).not.toHaveBeenCalled();
  });

  it('logs each miss with the threshold', () => {
    const { log, stop } = setup([true, false, false], { missingPolls: 2 });
    vi.advanceTimersByTime(30);
    expect(log.mock.calls.map((c) => c[0])).toEqual([
      '[dev-server] electron process not seen (1/2)',
      '[dev-server] electron process not seen (2/2)',
    ]);
    stop();
  });
});