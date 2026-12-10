/**
 * Selection and keyboard decisions for the shortcut grid: the roving tabindex
 * rule, the direct-typing buffer, arrow navigation bounds and the lasso
 * geometry used by the hit-test.
 *
 * Pure module: no React, no DOM, unit-tested in src/lib/gridSelection.test.ts.
 * ShortcutGrid and App keep the state and the focus/virtualizer wiring.
 */

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The lasso rectangle, with the width/height keys the drag state uses. */
export interface LassoRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Roving tabindex: only the active item is tabbable, or the first when none. */
export function computeRovingTabbable<T>(activeId: T | null, itemId: T, index: number): boolean {
  if (activeId !== null) return itemId === activeId;
  return index === 0;
}

export interface TypeaheadState {
  text: string;
  at: number;
}

/**
 * Direct typing jumps to the first shortcut starting with what was typed: a
 * pause longer than the window resets the buffer, otherwise keys accumulate.
 */
export function advanceTypeahead(state: TypeaheadState, key: string, now: number, windowMs = 800): TypeaheadState {
  const text = now - state.at > windowMs ? key : state.text + key;
  return { text, at: now };
}

export function resolveTypeaheadMatch<T extends { name?: string }>(items: T[], typed: string): T | null {
  const needle = typed.toLowerCase();
  return items.find(item => String(item.name || '').toLowerCase().startsWith(needle)) ?? null;
}

/**
 * Arrow navigation clamps at the ends; starting from no selection, backwards
 * lands on the last item and forwards on the first.
 */
export function nextIndexAfterStep(currentIndex: number, count: number, step: number, backwardsFirst: boolean): number {
  if (currentIndex < 0) return backwardsFirst ? count - 1 : 0;
  return Math.max(0, Math.min(count - 1, currentIndex + step));
}

/** Two rectangles overlap. */
export function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width
    && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** Lasso form: the drag state keeps width and height under w and h. */
export function lassoIntersects(rect: Rect, lasso: LassoRect): boolean {
  return rectsIntersect(rect, { x: lasso.x, y: lasso.y, width: lasso.w, height: lasso.h });
}