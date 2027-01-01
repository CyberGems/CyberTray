/**
 * Decisions for the tray pin tip: when the automatic tip may appear, whether
 * a dismissal should be remembered, and the tip window geometry inside the
 * work area. The BrowserWindow lifecycle stays in main.ts; everything here is
 * pure and unit-tested in tests/tray-pin-tip.test.ts.
 */
import type { BrandIconPalette } from '../src/lib/accentTints';

export const TRAY_PIN_TIP_HEIGHT = 360;
/** Window width: the 380 px card plus the 44 px transparent bleed on each
    side (a single row of both action buttons at any locale). */
export const TRAY_PIN_TIP_WIDTH = 468;
export const TRAY_PIN_TIP_MARGIN = 12;
/** Transparent shadow bleed on every side of the card inside the window. */
export const TRAY_PIN_TIP_BLEED = 44;
/** The tip never shrinks below this height. */
export const TRAY_PIN_TIP_MIN_HEIGHT = 260;
/** Slack kept between the tip and the bottom edge of the work area. */
export const TRAY_PIN_TIP_WORK_AREA_SLACK = 24;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The automatic tip only appears for onboarded users who never saw it. */
export function shouldShowAutomaticPinTip(
  hasSeenTrayPinTip: boolean | undefined,
  onboardingCompleted: boolean,
): boolean {
  return !hasSeenTrayPinTip && onboardingCompleted;
}

/**
 * Onboarding is completed only when the explicit flag says so. A populated
 * shortcut list does not prove it: an import during onboarding or a legacy
 * profile can carry shortcuts while the flag is still false.
 */
export function isPinTipOnboardingCompleted(config: { onboardingDone?: boolean }): boolean {
  return config.onboardingDone === true;
}

/** "Do not show again" only applies to automatic tips, and only once. */
export function shouldRememberDismissal(
  automatic: boolean,
  dontShow: unknown,
  hasSeenTrayPinTip: boolean | undefined,
): boolean {
  return automatic && dontShow === true && !hasSeenTrayPinTip;
}

/** The renderer reports the content height; garbage falls back to the default. */
export function resolvePinTipHeight(requested: unknown): number {
  return Math.round(Number(requested) || TRAY_PIN_TIP_HEIGHT);
}

/** Clamps a height between the minimum and the work area minus the slack. */
export function clampPinTipHeight(height: number, workAreaHeight: number): number {
  const rounded = Math.round(height || TRAY_PIN_TIP_HEIGHT);
  const max = Math.max(TRAY_PIN_TIP_MIN_HEIGHT, workAreaHeight - TRAY_PIN_TIP_WORK_AREA_SLACK);
  return Math.min(Math.max(rounded, TRAY_PIN_TIP_MIN_HEIGHT), max);
}

/** Center of the tray icon, or the cursor when the tray rect is unavailable. */
export function pickTrayPinTipAnchor(
  trayBounds: Rect | null | undefined,
  cursor: { x: number; y: number } | null | undefined,
): { x: number; y: number } | null {
  if (trayBounds && (trayBounds.width > 0 || trayBounds.height > 0)) {
    return { x: trayBounds.x + trayBounds.width / 2, y: trayBounds.y + trayBounds.height / 2 };
  }
  if (cursor && Number.isFinite(cursor.x) && Number.isFinite(cursor.y)) {
    return { x: cursor.x, y: cursor.y };
  }
  return null;
}

/** Bottom-right of the work area, above the tray corner the tip points at. */
export function computeTrayPinTipBounds(workArea: Rect, height = TRAY_PIN_TIP_HEIGHT): Rect {
  const clampedH = clampPinTipHeight(height, workArea.height);
  return {
    x: workArea.x + workArea.width - TRAY_PIN_TIP_WIDTH - TRAY_PIN_TIP_MARGIN + TRAY_PIN_TIP_BLEED,
    y: workArea.y + workArea.height - clampedH - TRAY_PIN_TIP_MARGIN + TRAY_PIN_TIP_BLEED,
    width: TRAY_PIN_TIP_WIDTH,
    height: clampedH,
  };
}

/** The `tray-pin-tip-state` payload the tip window receives over IPC. */
export interface TrayPinTipState {
  lang: string;
  theme: string;
  surfaceTheme: string;
  brandPalette: BrandIconPalette;
  automatic: boolean;
}