/**
 * Placement math for the custom tray menu window.
 *
 * Pure: the caller (main.ts) resolves the icon bounds and the monitor work
 * area through `screen`, this module only decides where the card goes, which
 * side the flyout opens on and where the transparent window is clamped. That
 * split keeps the decisions unit-testable (tests/tray-menu-geometry.test.ts).
 */

export const TRAY_MENU_CARD_WIDTH = 292;
// Wide enough for the longest localized Help label without truncation; the
// tray-menu.css .flyout-slot and .flyout widths must match.
export const TRAY_MENU_FLYOUT_WIDTH = 360;
export const TRAY_MENU_FLYOUT_GAP = 4;
export const TRAY_MENU_FLYOUT_SPAN = TRAY_MENU_FLYOUT_GAP + TRAY_MENU_FLYOUT_WIDTH;
export const TRAY_MENU_SHADOW_PAD = 24;
export const TRAY_MENU_WINDOW_WIDTH = TRAY_MENU_CARD_WIDTH + TRAY_MENU_FLYOUT_SPAN + 2 * TRAY_MENU_SHADOW_PAD;
export const TRAY_MENU_EST_HEIGHT = 520;

export interface TrayPoint {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TrayMenuPlacement {
  x: number;
  y: number;
  width: number;
  height: number;
  flyoutSide: 'left' | 'right';
  verticalAlign: 'bottom' | 'top';
}

/**
 * Picks the quadrant closest to the icon, clamps the card into the work area,
 * then chooses the flyout side with the space the card left behind and clamps
 * the whole (transparent) window so its shadow pad never leaves the monitor.
 */
export function computeTrayMenuPlacement(
  anchor: TrayPoint | null,
  cursor: TrayPoint | null,
  work: { x: number; y: number; width: number; height: number },
  windowH: number,
): TrayMenuPlacement {
  const b = anchor ?? cursor ?? { x: 0, y: 0, width: 0, height: 0 };
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;

  const gap = TRAY_MENU_FLYOUT_GAP;
  const pad = TRAY_MENU_SHADOW_PAD;
  const cardW = TRAY_MENU_CARD_WIDTH;
  const cardH = windowH - 2 * pad;

  let cardX: number;
  let cardY: number;
  let verticalAlign: 'bottom' | 'top' = 'bottom';
  const dLeft = cx - work.x;
  const dRight = (work.x + work.width) - cx;
  const dTop = cy - work.y;
  const dBottom = (work.y + work.height) - cy;

  if (dBottom <= dLeft && dBottom <= dRight && dBottom <= dTop) {
    cardX = cx - cardW / 2;
    cardY = b.y - gap - cardH;
    verticalAlign = 'bottom';
  } else if (dTop <= dLeft && dTop <= dRight) {
    cardX = cx - cardW / 2;
    cardY = b.y + b.height + gap;
    verticalAlign = 'top';
  } else if (dLeft <= dRight) {
    cardX = b.x + b.width + gap;
    cardY = cy - cardH / 2;
    verticalAlign = 'bottom';
  } else {
    cardX = b.x - gap - cardW;
    cardY = cy - cardH / 2;
    verticalAlign = 'bottom';
  }

  cardX = Math.min(Math.max(cardX, work.x + 4), work.x + work.width - cardW - 4);
  cardY = Math.min(Math.max(cardY, work.y + 4), work.y + work.height - cardH - 4);

  const spaceLeft = cardX - work.x;
  const spaceRight = (work.x + work.width) - (cardX + cardW);
  const preferLeft = cx >= work.x + work.width / 2;
  const flyoutSide: 'left' | 'right' = preferLeft
    ? ((spaceLeft >= TRAY_MENU_FLYOUT_SPAN || spaceLeft >= spaceRight) ? 'left' : 'right')
    : ((spaceRight >= TRAY_MENU_FLYOUT_SPAN || spaceRight >= spaceLeft) ? 'right' : 'left');

  const mainWindowX = cardX - pad;
  const rawWindowX = flyoutSide === 'left' ? mainWindowX - TRAY_MENU_FLYOUT_SPAN : mainWindowX;
  const minWindowX = work.x - pad;
  const maxWindowX = Math.max(minWindowX, work.x + work.width + pad - TRAY_MENU_WINDOW_WIDTH);
  const windowX = Math.min(Math.max(rawWindowX, minWindowX), maxWindowX);
  const minWindowY = work.y - pad;
  const maxWindowY = Math.max(minWindowY, work.y + work.height + pad - windowH);
  const windowY = Math.min(Math.max(cardY - pad, minWindowY), maxWindowY);

  return {
    x: Math.round(windowX),
    y: Math.round(windowY),
    width: Math.round(TRAY_MENU_WINDOW_WIDTH),
    height: Math.round(windowH),
    flyoutSide,
    verticalAlign,
  };
}