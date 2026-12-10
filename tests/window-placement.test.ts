import { describe, expect, it } from 'vitest';
import {
  MONITOR_FOLLOW_CURSOR,
  isFollowCursorMonitor,
  overlayBoundsWithFloor,
  pickTargetDisplay,
  sameBounds,
  shelfBounds,
  type DisplayLike,
} from '../electron/windowPlacement';

const DISPLAY_A: DisplayLike = { id: 'a', x: 0, y: 0, width: 1920, height: 1080 };
const DISPLAY_B: DisplayLike = { id: 'b', x: 1920, y: 0, width: 2560, height: 1440 };
const DISPLAYS = [DISPLAY_A, DISPLAY_B];

describe('MONITOR_FOLLOW_CURSOR / isFollowCursorMonitor', () => {
  it('recognizes only the sentinel id', () => {
    expect(MONITOR_FOLLOW_CURSOR).toBe('follow-cursor');
    expect(isFollowCursorMonitor('follow-cursor')).toBe(true);
    expect(isFollowCursorMonitor('1')).toBe(false);
    expect(isFollowCursorMonitor(undefined)).toBe(false);
    expect(isFollowCursorMonitor(null)).toBe(false);
  });
});

describe('sameBounds', () => {
  it('compares all four sides and rejects nullish input', () => {
    expect(sameBounds({ x: 1, y: 2, width: 3, height: 4 }, { x: 1, y: 2, width: 3, height: 4 })).toBe(true);
    expect(sameBounds({ x: 1, y: 2, width: 3, height: 4 }, { x: 1, y: 2, width: 3, height: 5 })).toBe(false);
    expect(sameBounds(null, { x: 0, y: 0, width: 1, height: 1 })).toBe(false);
    expect(sameBounds({ x: 0, y: 0, width: 1, height: 1 }, undefined)).toBe(false);
  });
});

describe('shelfBounds', () => {
  it('covers the whole work area', () => {
    expect(shelfBounds({ workArea: { x: 0, y: 40, width: 1920, height: 1000 } }))
      .toEqual({ x: 0, y: 40, width: 1920, height: 1000 });
  });
});

describe('pickTargetDisplay', () => {
  const base = {
    followCursor: false,
    displays: DISPLAYS,
    primary: DISPLAY_B,
    nearest: () => DISPLAY_B,
  };

  it('matches the configured id exactly', () => {
    expect(pickTargetDisplay({ ...base, monitorId: 'b' })).toBe(DISPLAY_B);
  });

  it('falls back to saved bounds when the id is gone', () => {
    const chosen = pickTargetDisplay({
      ...base,
      monitorId: 'renamed-by-windows',
      savedBounds: { x: 0, y: 0, width: 1920, height: 1080 },
    });
    expect(chosen).toBe(DISPLAY_A);
  });

  it('falls back to the primary display when nothing matches', () => {
    expect(pickTargetDisplay({ ...base, monitorId: 'nope', savedBounds: { x: 9, y: 9, width: 9, height: 9 } })).toBe(DISPLAY_B);
    expect(pickTargetDisplay({ ...base, monitorId: null, savedBounds: null })).toBe(DISPLAY_B);
  });

  it('delegates to the nearest resolver in follow-cursor mode', () => {
    const seen: Array<{ x: number; y: number }> = [];
    const chosen = pickTargetDisplay({
      ...base,
      followCursor: true,
      monitorId: MONITOR_FOLLOW_CURSOR,
      point: { x: 2000, y: 100 },
      nearest: (point) => {
        seen.push(point);
        return DISPLAY_B;
      },
    });
    expect(chosen).toBe(DISPLAY_B);
    expect(seen).toEqual([{ x: 2000, y: 100 }]);
  });

  it('uses the origin when follow-cursor mode has no point', () => {
    let asked: { x: number; y: number } | null = null;
    pickTargetDisplay({
      ...base,
      followCursor: true,
      point: null,
      nearest: (point) => {
        asked = point;
        return DISPLAY_A;
      },
    });
    expect(asked).toEqual({ x: 0, y: 0 });
  });
});

describe('overlayBoundsWithFloor', () => {
  it('keeps the requested rectangle', () => {
    expect(overlayBoundsWithFloor({ x: 0, y: 40, width: 1920, height: 1000 }))
      .toEqual({ x: 0, y: 40, width: 1920, height: 1000 });
  });

  it('floors degenerate sizes at one pixel', () => {
    expect(overlayBoundsWithFloor({ x: 5, y: 5, width: 0, height: -3 }))
      .toEqual({ x: 5, y: 5, width: 1, height: 1 });
  });
});