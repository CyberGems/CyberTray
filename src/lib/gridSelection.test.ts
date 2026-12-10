import { describe, expect, it } from 'vitest';
import {
  advanceTypeahead,
  computeRovingTabbable,
  lassoIntersects,
  nextIndexAfterStep,
  rectsIntersect,
  resolveTypeaheadMatch,
} from './gridSelection';

const items = [{ id: 1, name: 'Alpha' }, { id: 2, name: 'amber' }, { id: 3, name: 'Bolt' }];

describe('computeRovingTabbable', () => {
  it('makes the active item tabbable and the first one when none is active', () => {
    expect(computeRovingTabbable(2, 2, 1)).toBe(true);
    expect(computeRovingTabbable(2, 1, 0)).toBe(false);
    expect(computeRovingTabbable(null, 3, 2)).toBe(false);
    expect(computeRovingTabbable(null, 1, 0)).toBe(true);
  });
});

describe('advanceTypeahead / resolveTypeaheadMatch', () => {
  it('accumulates keys inside the window and resets after it', () => {
    const start = { text: '', at: 1000 };
    expect(advanceTypeahead(start, 'a', 1200)).toEqual({ text: 'a', at: 1200 });
    expect(advanceTypeahead({ text: 'a', at: 1200 }, 'm', 1500)).toEqual({ text: 'am', at: 1500 });
    expect(advanceTypeahead({ text: 'am', at: 1500 }, 'b', 2600)).toEqual({ text: 'b', at: 2600 });
  });

  it('matches by prefix, case-insensitive, and returns null without a match', () => {
    expect(resolveTypeaheadMatch(items, 'AL')?.id).toBe(1);
    expect(resolveTypeaheadMatch(items, 'bo')?.id).toBe(3);
    expect(resolveTypeaheadMatch(items, 'zz')).toBeNull();
    expect(resolveTypeaheadMatch([], 'a')).toBeNull();
  });
});

describe('nextIndexAfterStep', () => {
  it('clamps at the ends and wraps from no selection', () => {
    expect(nextIndexAfterStep(1, 3, 1, false)).toBe(2);
    expect(nextIndexAfterStep(2, 3, 1, false)).toBe(2);
    expect(nextIndexAfterStep(0, 3, -1, true)).toBe(0);
    expect(nextIndexAfterStep(-1, 3, -1, true)).toBe(2);
    expect(nextIndexAfterStep(-1, 3, 1, false)).toBe(0);
  });
});

describe('rectsIntersect / lassoIntersects', () => {
  const a = { x: 0, y: 0, width: 10, height: 10 };

  it('detects overlap and rejects touching or disjoint rects', () => {
    expect(rectsIntersect(a, { x: 5, y: 5, width: 10, height: 10 })).toBe(true);
    expect(rectsIntersect(a, { x: 10, y: 0, width: 10, height: 10 })).toBe(false);
    expect(rectsIntersect(a, { x: -20, y: -20, width: 5, height: 5 })).toBe(false);
  });

  it('accepts the lasso width/height shape', () => {
    expect(lassoIntersects(a, { x: 8, y: 8, w: 4, h: 4 })).toBe(true);
    expect(lassoIntersects(a, { x: 12, y: 12, w: 4, h: 4 })).toBe(false);
  });
});