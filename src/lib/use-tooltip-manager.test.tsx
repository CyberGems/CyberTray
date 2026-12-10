import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import {
  computeTooltipPlacement,
  TOOLTIP_SHOW_DELAY_MS,
  useTooltipManager,
} from './useTooltipManager';

const activeRoots: Array<{ unmount: () => void }> = [];

afterEach(() => {
  vi.useRealTimers();
  for (const root of activeRoots.splice(0)) {
    act(() => {
      root.unmount();
    });
  }
});

describe('computeTooltipPlacement', () => {
  const rect = { left: 100, top: 200, bottom: 240, width: 50 };

  it('centers the anchor and keeps the box below when there is room', () => {
    expect(computeTooltipPlacement(rect, undefined, 768)).toEqual({ x: 125, y: 248, placement: 'bottom' });
  });

  it('flips above the anchor near the bottom edge', () => {
    const nearBottom = { left: 100, top: 700, bottom: 740, width: 50 };
    expect(computeTooltipPlacement(nearBottom, undefined, 768)).toEqual({ x: 125, y: 692, placement: 'top' });
  });

  it('counts sub-text lines in the estimated height', () => {
    // Two extra lines push the estimate past the room at y=248 in a 300px viewport.
    const placed = computeTooltipPlacement(rect, 'one\ntwo', 300);
    expect(placed.placement).toBe('top');
  });
});

describe('useTooltipManager', () => {
  it('reveals after the hover delay and hides immediately', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

    let api: ReturnType<typeof useTooltipManager> | null = null;
    function Probe() {
      api = useTooltipManager();
      return null;
    }
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(<Probe />);
    });
    activeRoots.push(root);

    const event = {
      currentTarget: { getBoundingClientRect: () => ({ left: 100, top: 200, bottom: 240, width: 50 }) },
    } as unknown as ReactMouseEvent;

    act(() => {
      api!.showTooltip(event, 'Launch');
    });
    expect(api!.tooltip.visible).toBe(false);

    await act(async () => { await vi.advanceTimersByTimeAsync(TOOLTIP_SHOW_DELAY_MS); });
    expect(api!.tooltip.visible).toBe(true);
    expect(api!.tooltip.text).toBe('Launch');

    act(() => {
      api!.hideTooltip();
    });
    expect(api!.tooltip.visible).toBe(false);

    // A pending show is cancelled by the hide.
    act(() => {
      api!.showTooltip(event, 'Second');
      api!.hideTooltip();
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(TOOLTIP_SHOW_DELAY_MS * 2); });
    expect(api!.tooltip.visible).toBe(false);
  });
});