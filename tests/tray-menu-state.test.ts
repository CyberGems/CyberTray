import { describe, expect, it } from 'vitest';
import { brandPaletteForSurface } from '../src/lib/accentTints';
import {
  boundsClose,
  buildTrayMenuStatePayload,
  isWithinBlurGrace,
  normalizeEventBounds,
  pickTrayAnchor,
  rectNearPoint,
} from '../electron/trayMenuState';

describe('normalizeEventBounds', () => {
  it('accepts usable right-click bounds and normalizes zero sides', () => {
    expect(normalizeEventBounds({ x: 10, y: 20, width: 0, height: 30 }))
      .toEqual({ x: 10, y: 20, width: 0, height: 30 });
    expect(normalizeEventBounds({ x: 1, y: 2, width: 3, height: 4 }))
      .toEqual({ x: 1, y: 2, width: 3, height: 4 });
  });

  it('rejects unusable payloads', () => {
    expect(normalizeEventBounds(null)).toBeNull();
    expect(normalizeEventBounds('bounds')).toBeNull();
    expect(normalizeEventBounds({ y: 2, width: 3, height: 4 })).toBeNull();
    expect(normalizeEventBounds({ x: 1, y: 2, width: 0, height: 0 })).toBeNull();
  });
});

describe('rectNearPoint', () => {
  const rect = { x: 0, y: 0, width: 20, height: 20 };

  it('accepts centers inside the tolerance and rejects those outside', () => {
    expect(rectNearPoint(rect, { x: 10, y: 10 })).toBe(true);
    expect(rectNearPoint(rect, { x: 10 + 80, y: 10 })).toBe(true);
    expect(rectNearPoint(rect, { x: 10 + 81, y: 10 })).toBe(false);
  });

  it('honors a custom tolerance and an unknown cursor', () => {
    expect(rectNearPoint(rect, { x: 30, y: 10 }, 5)).toBe(false);
    expect(rectNearPoint(rect, null)).toBe(true);
  });
});

describe('pickTrayAnchor', () => {
  const cursor = { x: 950, y: 1030 };
  const tray = { x: 940, y: 1028, width: 24, height: 24 };

  it('prefers event bounds near the cursor', () => {
    const picked = pickTrayAnchor({
      eventBounds: { x: 940, y: 1028, width: 24, height: 24 },
      trayBounds: tray,
      cursor,
    });
    expect(picked).toEqual(tray);
  });

  it('falls back to tray bounds when the event bounds are elsewhere', () => {
    const picked = pickTrayAnchor({
      eventBounds: { x: 100, y: 100, width: 24, height: 24 },
      trayBounds: tray,
      cursor,
    });
    expect(picked).toEqual(tray);
    expect(picked).not.toBe(tray);
  });

  it('falls back to the bare cursor point when nothing matches', () => {
    const picked = pickTrayAnchor({
      eventBounds: { x: 100, y: 100, width: 24, height: 24 },
      trayBounds: { x: 200, y: 200, width: 24, height: 24 },
      cursor,
    });
    expect(picked).toEqual({ x: cursor.x, y: cursor.y, width: 0, height: 0 });
  });

  it('accepts any candidate when the cursor is unknown', () => {
    const picked = pickTrayAnchor({
      eventBounds: { x: 5, y: 6, width: 7, height: 8 },
      trayBounds: tray,
      cursor: null,
    });
    expect(picked).toEqual({ x: 5, y: 6, width: 7, height: 8 });
  });

  it('returns the origin rectangle when there is no cursor at all', () => {
    expect(pickTrayAnchor({ eventBounds: null, trayBounds: null, cursor: null }))
      .toEqual({ x: 0, y: 0, width: 0, height: 0 });
  });
});

describe('boundsClose', () => {
  const a = { x: 0, y: 0, width: 100, height: 50 };

  it('treats sub-tolerance differences as already in place', () => {
    expect(boundsClose(a, { x: 2, y: -2, width: 101, height: 49 })).toBe(true);
    expect(boundsClose(a, { x: 3, y: 0, width: 100, height: 50 })).toBe(false);
    expect(boundsClose(a, a, 0)).toBe(true);
  });
});

describe('isWithinBlurGrace', () => {
  it('guards the reveal handoff window', () => {
    expect(isWithinBlurGrace(1000, 1249)).toBe(true);
    expect(isWithinBlurGrace(1000, 1250)).toBe(false);
    expect(isWithinBlurGrace(1000, 1100, 50)).toBe(false);
  });
});

describe('buildTrayMenuStatePayload', () => {
  const recents = [
    { name: 'Alpha', path: 'C:\\Apps\\Alpha.exe', iconPath: 'data:image/png;base64,aa' },
    { name: 'Store app', path: 'com.ms.aumid', iconPath: '' },
  ];

  it('maps recents with index, resolved title and icon fallback', () => {
    const state = buildTrayMenuStatePayload({
      version: '1.10.0',
      lang: 'es',
      htmlLang: 'es-ES',
      isVisible: true,
      shortcut: 'Alt+Shift+T',
      recents,
      titleFor: (item) => (item.path.startsWith('com.') ? 'Microsoft Store app' : item.path),
      iconFor: (item) => (item.iconPath ? item.iconPath : undefined),
      flyoutSide: 'left',
      verticalAlign: 'bottom',
      resetView: true,
      surfaceTheme: 'light',
      theme: 'purple',
    });

    expect(state.version).toBe('1.10.0');
    expect(state.lang).toBe('es');
    expect(state.htmlLang).toBe('es-ES');
    expect(state.isVisible).toBe(true);
    expect(state.shortcut).toBe('Alt+Shift+T');
    expect(state.flyoutSide).toBe('left');
    expect(state.verticalAlign).toBe('bottom');
    expect(state.resetView).toBe(true);
    expect(state.surfaceTheme).toBe('light');
    expect(state.theme).toBe('violet');
    expect(state.brandPalette).toEqual(brandPaletteForSurface('violet', 'light'));
    expect(state.recents).toEqual([
      { index: 0, name: 'Alpha', path: 'C:\\Apps\\Alpha.exe', title: 'C:\\Apps\\Alpha.exe', icon: 'data:image/png;base64,aa' },
      { index: 1, name: 'Store app', path: 'com.ms.aumid', title: 'Microsoft Store app', icon: '' },
    ]);
  });

  it('keeps list order and defaults missing names/paths', () => {
    const state = buildTrayMenuStatePayload({
      version: 'v',
      lang: 'en',
      htmlLang: 'en',
      isVisible: false,
      shortcut: '',
      recents: [{}, { name: 'B', path: 'b' }] as Array<{ name?: string; path?: string }>,
      titleFor: () => 't',
      iconFor: () => undefined,
      flyoutSide: 'right',
      verticalAlign: 'top',
      resetView: false,
      surfaceTheme: 'bogus',
      theme: '',
    });
    expect(state.surfaceTheme).toBe('default');
    expect(state.theme).toBe('cyan');
    expect(state.brandPalette).toEqual(brandPaletteForSurface('cyan', 'default'));
    expect(state.recents.map((entry) => entry.index)).toEqual([0, 1]);
    expect(state.recents[0].name).toBe('');
    expect(state.recents[0].icon).toBe('');
  });
});