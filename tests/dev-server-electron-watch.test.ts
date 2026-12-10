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

function setup(poll: () => boolean, overrides: Partial<Parameters<typeof watchElectronAlive>[0]> = {}) {
  vi.useFakeTimers();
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
  it('fires onDead after consecutive misses', () => {
    const { onDead, stop } = setup(() => false);
    vi.advanceTimersByTime(29);
    expect(onDead).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onDead).toHaveBeenCalledTimes(1);
    stop();
  });

  it('resets the counter when the app comes back', () => {
    const polls = [false, false, true, false, false, false];
    let i = 0;
    const { onDead, stop } = setup(() => polls[i++] ?? false);
    vi.advanceTimersByTime(30);
    // two misses, one hit, then two misses: below the threshold of three.
    expect(onDead).not.toHaveBeenCalled();
    vi.advanceTimersByTime(30);
    expect(onDead).toHaveBeenCalledTimes(1);
    stop();
  });

  it('treats a throwing probe as alive', () => {
    const { onDead, log, stop } = setup(() => { throw new Error('poll failed'); });
    vi.advanceTimersByTime(100);
    expect(onDead).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
    stop();
  });

  it('stops watching on demand and never fires twice', () => {
    const { onDead, stop } = setup(() => false);
    vi.advanceTimersByTime(20);
    stop();
    vi.advanceTimersByTime(100);
    expect(onDead).not.toHaveBeenCalled();
  });

  it('logs each miss with the threshold', () => {
    const { log, stop } = setup(() => false, { missingPolls: 2 });
    vi.advanceTimersByTime(20);
    expect(log.mock.calls.map((c) => c[0])).toEqual([
      '[dev-server] electron process not seen (1/2)',
      '[dev-server] electron process not seen (2/2)',
    ]);
    stop();
  });
});