/**
 * Pure placement decisions for the app's windows: which monitor the shelf
 * lives on, which rectangle it occupies, and the retry bounds used when
 * Chromium snaps `setContentBounds` to different pixels.
 *
 * The Electron calls (`screen.*`, `setContentBounds`) stay in main.ts;
 * everything here is decision math, unit-tested in
 * tests/window-placement.test.ts.
 */

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DisplayLike extends Rect {
  id: string;
}

/** Sentinel monitor id meaning "follow the cursor across displays". */
export const MONITOR_FOLLOW_CURSOR = 'follow-cursor';

export function isFollowCursorMonitor(monitorId: string | null | undefined): boolean {
  return monitorId === MONITOR_FOLLOW_CURSOR;
}

export function sameBounds(a: Rect | null | undefined, b: Rect | null | undefined): boolean {
  return !!a && !!b
    && a.x === b.x && a.y === b.y
    && a.width === b.width && a.height === b.height;
}

/** The shelf covers the whole work area of its display. */
export function shelfBounds(display: { workArea: Rect }): Rect {
  const { x, y, width, height } = display.workArea;
  return { x, y, width, height };
}

export interface PickTargetDisplayInput {
  followCursor: boolean;
  /** Resolves the display under a point; follow-cursor mode delegates to it. */
  nearest: (point: Point) => DisplayLike;
  /** Caller-resolved cursor point, used only in follow-cursor mode. */
  point?: Point | null;
  displays: DisplayLike[];
  monitorId?: string | null;
  /** Bounds saved from the last session, as an id-match fallback. */
  savedBounds?: Rect | null;
  primary: DisplayLike;
}

/**
 * Fixed-monitor chain: exact id match, then saved bounds (Windows may hand
 * out different display ids between sessions), then the primary display.
 * Follow-cursor mode ignores the config and asks for the display under the
 * caller's point.
 */
export function pickTargetDisplay(input: PickTargetDisplayInput): DisplayLike {
  if (input.followCursor) {
    return input.nearest(input.point ?? { x: 0, y: 0 });
  }
  if (input.monitorId) {
    const byId = input.displays.find((display) => display.id === input.monitorId);
    if (byId) return byId;
  }
  const saved = input.savedBounds;
  if (saved) {
    const byBounds = input.displays.find(
      (display) => display.x === saved.x && display.y === saved.y
        && display.width === saved.width && display.height === saved.height,
    );
    if (byBounds) return byBounds;
  }
  return input.primary;
}

/**
 * Retry bounds for the overlay: a window that snapped to different pixels is
 * re-applied with the requested rectangle, floored at 1px so a bad clamp can
 * never produce a zero-size window.
 */
export function overlayBoundsWithFloor(desired: Rect): Rect {
  return {
    x: desired.x,
    y: desired.y,
    width: Math.max(1, desired.width),
    height: Math.max(1, desired.height),
  };
}