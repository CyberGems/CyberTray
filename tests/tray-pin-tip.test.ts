import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  clampPinTipHeight,
  computeTrayPinTipBounds,
  isPinTipOnboardingCompleted,
  pickTrayPinTipAnchor,
  resolvePinTipHeight,
  shouldRememberDismissal,
  shouldShowAutomaticPinTip,
  TRAY_PIN_TIP_BLEED,
  TRAY_PIN_TIP_HEIGHT,
  TRAY_PIN_TIP_WIDTH,
} from '../electron/trayPinTip';

describe('shouldShowAutomaticPinTip', () => {
  it('only appears for onboarded users who never saw it', () => {
    expect(shouldShowAutomaticPinTip(false, true)).toBe(true);
    expect(shouldShowAutomaticPinTip(undefined, true)).toBe(true);
    expect(shouldShowAutomaticPinTip(true, true)).toBe(false);
    expect(shouldShowAutomaticPinTip(false, false)).toBe(false);
  });
});

describe('isPinTipOnboardingCompleted', () => {
  it('requires the explicit onboarding flag, not a populated shortcut list', () => {
    expect(isPinTipOnboardingCompleted({ onboardingDone: true })).toBe(true);
    expect(isPinTipOnboardingCompleted({ onboardingDone: false })).toBe(false);
    expect(isPinTipOnboardingCompleted({})).toBe(false);
    expect(isPinTipOnboardingCompleted({
      onboardingDone: false,
      shortcutsList: [{ id: 1, hotkey: 'Ctrl+A', path: 'C:/a.exe' }],
    } as { onboardingDone?: boolean })).toBe(false);
  });
});

describe('shouldRememberDismissal', () => {  it('applies to automatic tips only, once', () => {
    expect(shouldRememberDismissal(true, true, false)).toBe(true);
    expect(shouldRememberDismissal(false, true, false)).toBe(false);
    expect(shouldRememberDismissal(true, 'true', false)).toBe(false);
    expect(shouldRememberDismissal(true, true, true)).toBe(false);
    expect(shouldRememberDismissal(true, undefined, false)).toBe(false);
  });
});

describe('resolvePinTipHeight', () => {
  it('rounds usable heights and falls back for garbage', () => {
    expect(resolvePinTipHeight(250.6)).toBe(251);
    expect(resolvePinTipHeight('300')).toBe(300);
    expect(resolvePinTipHeight(null)).toBe(TRAY_PIN_TIP_HEIGHT);
    expect(resolvePinTipHeight('abc')).toBe(TRAY_PIN_TIP_HEIGHT);
    expect(resolvePinTipHeight('')).toBe(TRAY_PIN_TIP_HEIGHT);
    expect(resolvePinTipHeight(undefined)).toBe(TRAY_PIN_TIP_HEIGHT);
  });
});

describe('clampPinTipHeight', () => {
  it('keeps the tip inside the work area and above the minimum', () => {
    expect(clampPinTipHeight(100, 1040)).toBe(260);
    expect(clampPinTipHeight(400, 1040)).toBe(400);
    expect(clampPinTipHeight(10000, 1040)).toBe(1016);
    // A tiny work area still honors the minimum.
    expect(clampPinTipHeight(100, 200)).toBe(260);
  });
});

describe('computeTrayPinTipBounds', () => {
  const work = { x: 0, y: 0, width: 1920, height: 1040 };

  it('sits bottom-right above the tray corner', () => {
    const bounds = computeTrayPinTipBounds(work);
    expect(bounds.width).toBe(TRAY_PIN_TIP_WIDTH);
    expect(bounds.height).toBe(TRAY_PIN_TIP_HEIGHT);
    expect(bounds.x).toBe(1920 - TRAY_PIN_TIP_WIDTH - 12 + TRAY_PIN_TIP_BLEED);
    expect(bounds.y).toBe(1040 - TRAY_PIN_TIP_HEIGHT - 12 + TRAY_PIN_TIP_BLEED);
  });

  it('follows the work area offset', () => {
    const bounds = computeTrayPinTipBounds({ x: 100, y: 50, width: 1280, height: 720 }, 300);
    expect(bounds.x).toBe(100 + 1280 - TRAY_PIN_TIP_WIDTH - 12 + TRAY_PIN_TIP_BLEED);
    expect(bounds.y).toBe(50 + 720 - 300 - 12 + TRAY_PIN_TIP_BLEED);
  });

  it('clamps oversized heights to the work area', () => {
    const bounds = computeTrayPinTipBounds(work, 5000);
    expect(bounds.height).toBe(1040 - 24);
    expect(bounds.y).toBe(1040 - bounds.height - 12 + TRAY_PIN_TIP_BLEED);
  });
});
describe('pickTrayPinTipAnchor', () => {
  it('uses the center of a real tray icon rect', () => {
    expect(pickTrayPinTipAnchor({ x: 1800, y: 1040, width: 24, height: 40 }, { x: 10, y: 10 }))
      .toEqual({ x: 1812, y: 1060 });
  });

  it('falls back to the cursor when the tray rect is empty or missing', () => {
    expect(pickTrayPinTipAnchor({ x: 0, y: 0, width: 0, height: 0 }, { x: 500, y: 600 }))
      .toEqual({ x: 500, y: 600 });
    expect(pickTrayPinTipAnchor(null, { x: 500, y: 600 })).toEqual({ x: 500, y: 600 });
    expect(pickTrayPinTipAnchor(undefined, undefined)).toBeNull();
  });
});

describe('tray pin tip contract', () => {
  const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
  const css = read('public/tray/tray-pin-tip.css');
  const html = read('public/tray/tray-pin-tip.html');
  const js = read('public/tray/tray-pin-tip.js');

  it('keeps a shadow bleed, no source highlight and the top-row pickup', () => {
    expect(css).toMatch(/\.shell\s*\{[^}]*padding:\s*44px/);
    expect(css).toMatch(/\.tray-pin-anim-stage:not\(\.is-ready\)/);
    expect(css).toMatch(/\.tray-pin-anim-tile\.is-source\s*\{[^}]*background:\s*transparent/);
    expect(css).toMatch(/\.tray-pin-anim-drag\s*\{[^}]*bottom:\s*72px/);
    expect(css).toMatch(/@keyframes trayPinDrag[\s\S]*?translate\(var\(--ct-anim-drag-end-x, 23px\), var\(--ct-anim-drag-end-y, 67px\)\)/);
    expect(css).toMatch(/14%\s*\{[^}]*translate\(var\(--ct-anim-cursor-chev-x, 0px\), calc\(var\(--ct-anim-cursor-chev-y, 0px\) \+ 1px\)\) scale\(0\.92\)/);
    expect(css).toMatch(/@keyframes trayPinCursor[\s\S]*?translate\(var\(--ct-anim-cursor-pick-x, 1px\), var\(--ct-anim-cursor-pick-y, -66px\)\)/);
  });

  it('measures the slot, chevron and pointer boxes before starting', () => {
    expect(js).toContain('function measureChoreography()');
    expect(js.replace(/\r\n/g, '\n')).toContain("measureChoreography();\n    stageEl.classList.add('is-ready');");
    expect(js).toMatch(/set\('drag-end'/);
    expect(js).toMatch(/set\('cursor-chev'/);
    expect(js).toMatch(/set\('cursor-pick'/);
    expect(js).toMatch(/set\('cursor-drop'/);
    expect(js).toContain('--ct-anim-${name}-x');
  });

  it('waits for the decoded icon and picks from the second flyout tile', () => {
    expect(js).toContain('SHELL_PADDING');
    expect(js).toContain("classList.add('is-ready')");
    const sourceIndex = html.indexOf('is-source');
    const plainBefore = (html.slice(0, sourceIndex).match(/class="tray-pin-anim-tile"/g) ?? []).length;
    expect(plainBefore).toBe(1);
  });

  it('keeps both action buttons on one row, dismiss primary on the right', () => {
    expect(TRAY_PIN_TIP_WIDTH).toBe(468);
    expect(css).toMatch(/\.card\s*\{[^}]*width:\s*380px/);
    expect(css).toMatch(/\.actions\s*\{[^}]*flex-wrap:\s*nowrap/);
    expect(css).toMatch(/\.btn\s*\{[^}]*white-space:\s*nowrap[^}]*flex-shrink:\s*0/);
    expect(css).toMatch(/\.btn-icon\s*\{[^}]*width:\s*12px[^}]*height:\s*12px/);
    const settingsIndex = html.indexOf('id="openSettings"');
    const gotItIndex = html.indexOf('id="gotIt"');
    expect(settingsIndex).toBeGreaterThan(-1);
    expect(gotItIndex).toBeGreaterThan(settingsIndex);
    expect(html.slice(settingsIndex, gotItIndex)).toContain('class="btn btn-ghost"');
    const settingsMarkup = html.slice(settingsIndex, html.indexOf('id="openSettingsLabel"'));
    expect(settingsMarkup).toContain('class="btn-icon"');
    expect(settingsMarkup).toContain('<circle cx="12" cy="12" r="3"');
    expect(settingsMarkup).not.toContain('M18 13v6');
    const gotItMarkup = html.slice(gotItIndex, html.indexOf('id="gotItLabel"'));
    expect(gotItMarkup).toContain('class="btn-icon"');
    expect(gotItMarkup).toContain('class="btn btn-accent"');
    expect(gotItMarkup).toContain('M7 10v12');
    expect(js).toContain("const gotItLabel = document.getElementById('gotItLabel');");
    expect(js).toContain("gotItLabel.textContent = t('gotIt');");
    expect(js).toContain("openSettingsLabel.textContent = t('openSettings');");
  });

  it('fades the slot highlight out fully before it collapses', () => {
    const keyframes = css.slice(css.indexOf('@keyframes trayPinSlotGlow'));
    expect(keyframes).toMatch(/^@keyframes trayPinSlotGlow\s*\{\s*0%,\s*35%\s*\{[^}]*border-color:\s*transparent[^}]*opacity:\s*0/);
    expect(keyframes).toMatch(/93%\s*\{\s*width:\s*24px[^}]*opacity:\s*0/);
    expect(keyframes).toMatch(/97%,\s*100%\s*\{[^}]*width:\s*0[^}]*border-color:\s*transparent[^}]*opacity:\s*0/);
  });
});
