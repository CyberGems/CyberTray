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
    const { onDead, log, stop } = setup([false], { neverSeenPolls: 100 });
    vi.advanceTimersByTime(100);
    expect(onDead).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
    stop();
  });

  it('warns once when the app never comes up, and never relaunches', () => {
    const { onDead, log, stop } = setup([false], { neverSeenPolls: 3 });
    vi.advanceTimersByTime(30);
    const warnings = log.mock.calls.map((c) => c[0]).filter((line) => line.includes('has not come up'));
    expect(warnings).toHaveLength(1);
    // The minute figure has a floor of 1 even for absurdly small test windows.
    expect(warnings[0]).toContain('~1 min');
    vi.advanceTimersByTime(100);
    expect(log.mock.calls.filter((c) => String(c[0]).includes('has not come up'))).toHaveLength(1);
    expect(onDead).not.toHaveBeenCalled();
    stop();
  });

  it('does not warn when the app booted before the silence', () => {
    // armed first, then gone: the dead-app path logs misses, not the boot notice.
    const { log, stop } = setup([true, false, false, false], { neverSeenPolls: 2 });
    vi.advanceTimersByTime(40);
    expect(log.mock.calls.map((c) => c[0]).some((line) => line.includes('has not come up'))).toBe(false);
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