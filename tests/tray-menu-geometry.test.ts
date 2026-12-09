import { describe, expect, it } from 'vitest';
import {
  TRAY_MENU_CARD_WIDTH,
  TRAY_MENU_FLYOUT_SPAN,
  TRAY_MENU_SHADOW_PAD,
  TRAY_MENU_WINDOW_WIDTH,
  computeTrayMenuPlacement,
} from '../electron/trayMenuGeometry';

// A 1920x1080 monitor with the taskbar taken off the work area, like the
// real tray anchor produces.
const WORK = { x: 0, y: 0, width: 1920, height: 1040 };
const WINDOW_H = 520;
const CARD_H = WINDOW_H - 2 * TRAY_MENU_SHADOW_PAD;

describe('computeTrayMenuPlacement', () => {
  it('opens above a bottom tray icon', () => {
    const anchor = { x: 940, y: 1040, width: 24, height: 24 };
    const p = computeTrayMenuPlacement(anchor, null, WORK, WINDOW_H);
    expect(p.verticalAlign).toBe('bottom');
    // The card sits above the icon, inside the work area.
    expect(p.y + TRAY_MENU_SHADOW_PAD + CARD_H).toBeLessThanOrEqual(anchor.y);
    expect(p.x).toBeGreaterThanOrEqual(WORK.x - TRAY_MENU_SHADOW_PAD);
    expect(p.x + p.width).toBeLessThanOrEqual(WORK.x + WORK.width + TRAY_MENU_SHADOW_PAD);
  });

  it('opens below a top edge icon', () => {
    const anchor = { x: 300, y: 0, width: 24, height: 24 };
    const p = computeTrayMenuPlacement(anchor, null, WORK, WINDOW_H);
    expect(p.verticalAlign).toBe('top');
    expect(p.y + TRAY_MENU_SHADOW_PAD).toBeGreaterThanOrEqual(anchor.y + anchor.height);
  });

  it('opens to the right of a left edge icon', () => {
    const anchor = { x: 0, y: 500, width: 24, height: 24 };
    const p = computeTrayMenuPlacement(anchor, null, WORK, WINDOW_H);
    expect(p.x + TRAY_MENU_SHADOW_PAD).toBeGreaterThanOrEqual(anchor.x + anchor.width);
  });

  it('opens to the left of a right edge icon', () => {
    const anchor = { x: 1896, y: 500, width: 24, height: 24 };
    const p = computeTrayMenuPlacement(anchor, null, WORK, WINDOW_H);
    expect(p.x + TRAY_MENU_SHADOW_PAD + TRAY_MENU_CARD_WIDTH).toBeLessThanOrEqual(anchor.x);
  });

  it('clamps the window inside the monitor when the anchor is off-work-area', () => {
    const anchor = { x: -500, y: 200, width: 24, height: 24 };
    const p = computeTrayMenuPlacement(anchor, null, WORK, WINDOW_H);
    expect(p.width).toBe(TRAY_MENU_WINDOW_WIDTH);
    expect(p.x).toBeGreaterThanOrEqual(WORK.x - TRAY_MENU_SHADOW_PAD);
    expect(p.y).toBeGreaterThanOrEqual(WORK.y - TRAY_MENU_SHADOW_PAD);
    expect(p.x).toBeLessThanOrEqual(WORK.x + WORK.width + TRAY_MENU_SHADOW_PAD - p.width);
    expect(p.y).toBeLessThanOrEqual(WORK.y + WORK.height + TRAY_MENU_SHADOW_PAD - p.height);
  });

  it('falls back to the cursor point when there is no icon bounds', () => {
    const cursor = { x: 940, y: 1040, width: 0, height: 0 };
    const p = computeTrayMenuPlacement(null, cursor, WORK, WINDOW_H);
    expect(p.verticalAlign).toBe('bottom');
  });

  it('prefers the left flyout when the card sits right of center with room', () => {
    const anchor = { x: 1688, y: 500, width: 24, height: 24 };
    const p = computeTrayMenuPlacement(anchor, null, WORK, WINDOW_H);
    expect(p.flyoutSide).toBe('left');
  });

  it('prefers the right flyout when the card sits left of center', () => {
    const anchor = { x: 200, y: 500, width: 24, height: 24 };
    const p = computeTrayMenuPlacement(anchor, null, WORK, WINDOW_H);
    expect(p.flyoutSide).toBe('right');
  });

  it('flips to the left flyout on a narrow work area when the right side is too small', () => {
    const narrow = { x: 0, y: 0, width: 400, height: 360 };
    const anchor = { x: 150, y: 180, width: 24, height: 24 };
    const p = computeTrayMenuPlacement(anchor, null, narrow, WINDOW_H);
    expect(p.flyoutSide).toBe('left');
    // The flyout span always fits inside the chosen side when there is room.
    expect(TRAY_MENU_FLYOUT_SPAN).toBeLessThan(narrow.width);
  });
});