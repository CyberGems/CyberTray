/**
 * Pure decisions around the custom tray menu window: which rectangle anchors
 * it, when a blur should be ignored, when bounds are "already in place", and
 * the shape of the state payload the menu window receives.
 *
 * The Electron side (BrowserWindow lifecycle, webContents sends, nativeImage
 * icons) stays in main.ts; everything here is unit-tested in
 * tests/tray-menu-state.test.ts.
 */

import { brandPaletteForSurface, normalizeAccentTint, type BrandIconPalette } from '../src/lib/accentTints';
import { normalizeSurfaceTheme } from '../src/lib/configDefaults';

/** A tray candidate counts as "under the cursor" within this radius. */
export const TRAY_ANCHOR_CURSOR_TOLERANCE = 80;

/** Blurs inside this window after a reveal are ignored (focus handoff). */
export const TRAY_BLUR_GRACE_MS = 250;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

/** Untrusted right-click bounds become a Rect, or null when unusable. */
export function normalizeEventBounds(eventBounds: unknown): Rect | null {
  if (!eventBounds || typeof eventBounds !== 'object') return null;
  const bounds = eventBounds as Partial<Rect>;
  if (typeof bounds.x !== 'number' || typeof bounds.y !== 'number') return null;
  if (!bounds.width && !bounds.height) return null;
  return {
    x: bounds.x,
    y: bounds.y,
    width: bounds.width || 0,
    height: bounds.height || 0,
  };
}

/** True when the rect center sits within the tolerance of the point. */
export function rectNearPoint(
  rect: Rect,
  point: Point | null,
  tolerance = TRAY_ANCHOR_CURSOR_TOLERANCE,
): boolean {
  if (!point) return true;
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  return Math.abs(cx - point.x) <= tolerance && Math.abs(cy - point.y) <= tolerance;
}

/**
 * Anchor preference: the right-click bounds, then the tray bounds, then the
 * bare cursor point. A candidate is only accepted when it is near the cursor,
 * or when the cursor is unknown.
 */
export function pickTrayAnchor(input: {
  eventBounds?: unknown;
  trayBounds?: Rect | null;
  cursor?: Point | null;
}): Rect {
  const cursor = input.cursor ?? null;
  const fromEvent = normalizeEventBounds(input.eventBounds);
  if (fromEvent && rectNearPoint(fromEvent, cursor)) return fromEvent;
  const tray = input.trayBounds;
  if (tray && (tray.width > 0 || tray.height > 0) && rectNearPoint(tray, cursor)) {
    return { x: tray.x, y: tray.y, width: tray.width, height: tray.height };
  }
  return cursor
    ? { x: cursor.x, y: cursor.y, width: 0, height: 0 }
    : { x: 0, y: 0, width: 0, height: 0 };
}

/** Bounds that differ by at most the tolerance count as "already in place". */
export function boundsClose(a: Rect, b: Rect, tolerance = 2): boolean {
  return Math.abs(a.x - b.x) <= tolerance
    && Math.abs(a.y - b.y) <= tolerance
    && Math.abs(a.width - b.width) <= tolerance
    && Math.abs(a.height - b.height) <= tolerance;
}

/** The blur handler ignores blurs inside the grace window after a reveal. */
export function isWithinBlurGrace(lastShownAt: number, now: number, graceMs = TRAY_BLUR_GRACE_MS): boolean {
  return now - lastShownAt < graceMs;
}

export interface TrayMenuRecentEntry {
  index: number;
  name: string;
  path: string;
  title: string;
  icon: string;
}

export interface TrayMenuStateInput<TItem> {
  version: string;
  /** True only in unpackaged dev builds, for the Dev header chip. */
  dev?: boolean;
  lang: string;
  htmlLang: string;
  isVisible: boolean;
  shortcut: string;
  recents: TItem[];
  /** Native tooltip for the entry; Store apps show their origin instead. */
  titleFor: (item: TItem) => string;
  /** Data URL for the entry icon, '' when it cannot be loaded. */
  iconFor: (item: TItem) => string | undefined;
  flyoutSide: 'left' | 'right';
  verticalAlign: 'bottom' | 'top';
  resetView: boolean;
  /** Surface theme id ('default' | 'gray' | 'light'), normalized on build. */
  surfaceTheme: string;
  /** Accent tint id (canonical suite order; legacy aliases normalize on build). */
  theme: string;
  suiteApps?: { slug: string; name: string; desc: string; site: string }[];
  showSuiteRecommendations?: boolean;
}

/** The `tray-menu-state` payload the menu window receives over IPC. */
export interface TrayMenuState {
  version: string;
  dev?: boolean;
  lang: string;
  htmlLang: string;
  isVisible: boolean;
  shortcut: string;
  recents: TrayMenuRecentEntry[];
  flyoutSide: 'left' | 'right';
  verticalAlign: 'bottom' | 'top';
  resetView: boolean;
  surfaceTheme: string;
  theme: string;
  brandPalette: BrandIconPalette;
  suiteApps: { slug: string; name: string; desc: string; site: string }[];
  showSuiteRecommendations: boolean;
  /** Set when the window must reveal itself right after (re)loading. */
  prepareReveal?: boolean;
}

/**
 * The `tray-menu-state` payload. The recents keep their list order and gain
 * the index the menu window uses for keyboard navigation.
 */
export function buildTrayMenuStatePayload<TItem>(input: TrayMenuStateInput<TItem>): TrayMenuState {
  const recents: TrayMenuRecentEntry[] = input.recents.map((item, index) => ({
    index,
    name: (item as { name?: string }).name ?? '',
    path: (item as { path?: string }).path ?? '',
    title: input.titleFor(item),
    icon: input.iconFor(item) ?? '',
  }));
  const surfaceTheme = normalizeSurfaceTheme(input.surfaceTheme);
  const theme = normalizeAccentTint(input.theme);
  return {
    version: input.version,
    dev: input.dev === true,
    lang: input.lang,
    htmlLang: input.htmlLang,
    isVisible: input.isVisible,
    shortcut: input.shortcut,
    recents,
    flyoutSide: input.flyoutSide,
    verticalAlign: input.verticalAlign,
    resetView: input.resetView,
    surfaceTheme,
    theme,
    brandPalette: brandPaletteForSurface(theme, surfaceTheme),
    suiteApps: input.suiteApps ?? [],
    showSuiteRecommendations: input.showSuiteRecommendations !== false,
  };
}