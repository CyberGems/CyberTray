import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { useTelemetryPolling } from './useTelemetryPolling';

/**
 * The polling schedule is the decision worth testing: deferred initial calls,
 * then intervals, all stopped on unmount or when disabled.
 */

const activeRoots: Array<{ unmount: () => void }> = [];

afterEach(() => {
  vi.useRealTimers();
  for (const root of activeRoots.splice(0)) {
    act(() => {
      root.unmount();
    });
  }
});

function mountProbe(enabled: boolean, counts: { light: number; heavy: number }) {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  function Probe() {
    useTelemetryPolling(enabled, {
      light: () => { counts.light += 1; },
      heavy: () => { counts.heavy += 1; },
    });
    return null;
  }
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(<Probe />);
  });
  activeRoots.push(root);
  return root;
}

describe('useTelemetryPolling', () => {
  it('defers the first calls and then polls on the documented cadence', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    const counts = { light: 0, heavy: 0 };
    mountProbe(true, counts);

    await act(async () => { await vi.advanceTimersByTimeAsync(1499); });
    expect(counts).toEqual({ light: 0, heavy: 0 });

    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(counts).toEqual({ light: 1, heavy: 0 });

    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(counts).toEqual({ light: 1, heavy: 1 });

    await act(async () => { await vi.advanceTimersByTimeAsync(2500); });
    expect(counts).toEqual({ light: 2, heavy: 1 });

    await act(async () => { await vi.advanceTimersByTimeAsync(55000); });
    expect(counts.light).toBe(13);
    expect(counts.heavy).toBe(2);
  });

  it('stops every timer on unmount', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    const counts = { light: 0, heavy: 0 };
    const root = mountProbe(true, counts);
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    const before = { ...counts };

    act(() => {
      root.unmount();
    });
    activeRoots.splice(0);
    await act(async () => { await vi.advanceTimersByTimeAsync(120000); });
    expect(counts).toEqual(before);
  });

  it('never schedules while disabled', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    const counts = { light: 0, heavy: 0 };
    mountProbe(false, counts);
    await act(async () => { await vi.advanceTimersByTimeAsync(120000); });
    expect(counts).toEqual({ light: 0, heavy: 0 });
  });
});