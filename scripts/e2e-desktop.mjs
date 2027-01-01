// Desktop end-to-end test for CyberTray (Electron).
//
// It launches the real built app on a throwaway profile, adds a shortcut
// through the app's own form with real clicks and typing, proves the row
// reached the config file on disk, restarts the app over the same profile and
// proves the tile came back from disk rather than from memory.
//
// Why the config file is the assertion: CyberTray stores everything in
// `userData/cyber-tray-config.json`, and that file is what a user's data
// actually is. Checking only the DOM would pass even if the write silently
// failed.
//
// Usage: node scripts/e2e-desktop.mjs [--keep-profile]
// Requires a built app: npm run build (vite builds the renderer and electron/main.ts).
import { _electron as electron } from "@playwright/test";
import { attachLaunchDiagnostics, formatLaunchDiagnostics, waitForMainWindow, writeFailureArtifacts } from "./e2e-diagnostics.mjs";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const PROFILE_PREFIX = "cybertray-desktop-e2e-";
const CONFIG_FILE = "cyber-tray-config.json";
const keepProfile = process.argv.includes("--keep-profile");
let activePage = null;
let failureArtifactsWritten = false;

async function reportFailure(error) {
  if (failureArtifactsWritten) return;
  try {
    const artifact = await writeFailureArtifacts(activePage, 'desktop-failure', error);
    failureArtifactsWritten = true;
    console.error(`[e2e] failure artifacts: ${artifact.reportPath}${artifact.screenshotPath ? `, ${artifact.screenshotPath}` : ''}`);
  } catch (artifactError) {
    console.error('[e2e] could not write failure artifacts:', artifactError?.message || artifactError);
  }
}

// A run without these tags is a broken checkout, not a test result.
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function waitFor(check, message, timeoutMs = 30000) {
  const started = Date.now();
  for (;;) {
    // The check may be sync or async; wrap it so both shapes behave the same.
    const value = await Promise.resolve()
      .then(() => check())
      .catch(() => null);
    if (value) return value;
    if (Date.now() - started > timeoutMs)
      throw new Error(`Timed out: ${message}`);
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

/** A profile that already finished onboarding, so the shelf is usable. */
function createProfile() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), PROFILE_PREFIX));
  const config = {
    __rev: 1,
    language: "en",
    onboardingDone: true,
    hasSeenTrayPinTip: true,
    theme: "cyan",
    surfaceTheme: "default",
    iconSize: 59,
    sidebarCollapsed: false,
    hideOnBlur: false,
    folderSchemaVersion: 2,
    categoriesList: [
      { id: "all", name: "All", color: "#a1a1a1", parentId: null, order: -1 },
      {
        id: "e2e-folder",
        name: "E2E Folder",
        color: "#22d3ee",
        parentId: null,
        order: 1,
      },
    ],
    shortcutsList: [],
  };
  fs.writeFileSync(
    path.join(profile, CONFIG_FILE),
    JSON.stringify(config, null, 2),
    "utf-8",
  );
  return profile;
}

function readConfig(profile) {
  const file = path.join(profile, CONFIG_FILE);
  return JSON.parse(fs.readFileSync(file, "utf-8"));
}

/** Launches the real app over `profile`, isolated from the user's data. */
async function launchApp(profile) {
  assert(
    fs.existsSync(path.join(ROOT, "dist-electron", "main.js")),
    "dist-electron/main.js is missing. Build first: npm run build",
  );
  const env = {
    ...process.env,
    CYBERTRAY_USER_DATA_DIR: profile,
    // Exposes the app's own tray-menu show hook so the Help flyout can be
    // measured in the real tray window without a physical tray click.
    CYBERTRAY_SHOTS_HOOK: "1",
  };
  delete env.ELECTRON_RUN_AS_NODE;
  activePage = null;
  const app = await electron.launch({ args: [ROOT], env });
  const page = await waitForMainWindow(app);
  activePage = page;
  attachLaunchDiagnostics(app, page);
  try {
    await page.waitForLoadState("domcontentloaded", { timeout: 45000 });
  } catch (error) {
    console.error(await formatLaunchDiagnostics(page, error));
    throw error;
  }
  return { app, page };
}

/** The shelf is ready once the search field and the ADD control are up. */
async function waitForShelf(page) {
  try {
    await page
      .locator('input[placeholder="Search shortcuts..."]')
      .waitFor({ state: "visible", timeout: 45000 });
    await page
      .getByRole("button", { name: "ADD", exact: true })
      .waitFor({ state: "visible", timeout: 45000 });
  } catch (error) {
    console.error(await formatLaunchDiagnostics(page, error));
    throw error;
  }
}

/** Removes the profile, retrying while Electron still holds a handle. */
async function removeProfile(profile) {
  if (keepProfile) {
    console.log(`Profile kept at ${profile}`);
    return;
  }
  const started = Date.now();
  for (;;) {
    try {
      fs.rmSync(profile, { recursive: true, force: true });
      return;
    } catch (error) {
      if (Date.now() - started > 15000) {
        console.warn(
          `Could not remove the test profile at ${profile}: ${error.message}`,
        );
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
}

const SHORTCUT_NAME = `E2E ${crypto.randomUUID().slice(0, 8)}`;

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const AUX_SURFACES = ['default', 'gray', 'light'];
const AUX_TINTS = ['cyan', 'blue', 'violet', 'pink', 'rose', 'red', 'coral', 'amber', 'green', 'silver'];
const AUX_PANELS = {
  default: '#0f172a',
  gray: '#18181b',
  light: '#eef1f6',
};
const APPEARANCE_PREVIEW_PALETTES = {
  default: {
    bg: '#070b13',
    sidebar: '#0c121e',
    surface: '#0f172a',
    text: '#f1f5f9',
    muted: '#94a3b8',
    border: '#22303f',
  },
  gray: {
    bg: '#0c0c0e',
    sidebar: '#161618',
    surface: '#1b1b1e',
    text: '#fafafa',
    muted: '#a1a1aa',
    border: '#3a3a42',
  },
  light: {
    bg: '#eef1f6',
    sidebar: '#f7f9fc',
    surface: '#ffffff',
    text: '#1f2733',
    muted: '#475569',
    border: '#cbd5e1',
  },
};
const APPEARANCE_GRADIENT_STOPS = {
  'preset-1': {
    dark: ['#061826', '#070b13', '#042f40'],
    light: ['#d9ecf7', '#eef1f6', '#c4e2f2'],
  },
  'preset-2': {
    dark: ['#12072b', '#070b13', '#24083b'],
    light: ['#eaddfa', '#eef1f6', '#d8c6f5'],
  },
  'preset-3': {
    dark: ['#1c0d02', '#070b13', '#3a1a03'],
    light: ['#f9ecca', '#eef1f6', '#f3dfae'],
  },
  'preset-4': {
    dark: ['#1c0202', '#070b13', '#3d0303'],
    light: ['#f9e2dc', '#eef1f6', '#f3cec6'],
  },
};

function parseCssColor(value) {
  const text = String(value || '').trim().toLowerCase();
  if (!text) throw new Error('Empty CSS color');
  if (text === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  const hex = text.match(/^#([0-9a-f]{3,8})$/);
  if (hex) {
    let digits = hex[1];
    if (digits.length === 3 || digits.length === 4) {
      digits = digits.split('').map((digit) => digit + digit).join('');
    }
    if (digits.length !== 6 && digits.length !== 8) throw new Error(`Unsupported color: ${value}`);
    return {
      r: parseInt(digits.slice(0, 2), 16),
      g: parseInt(digits.slice(2, 4), 16),
      b: parseInt(digits.slice(4, 6), 16),
      a: digits.length === 8 ? parseInt(digits.slice(6, 8), 16) / 255 : 1,
    };
  }
  const rgb = text.match(/^rgba?\(([^)]+)\)$/);
  if (rgb) {
    const parts = rgb[1].split(/[,\s/]+/).filter(Boolean);
    if (parts.length < 3) throw new Error(`Unsupported color: ${value}`);
    const channel = (part) => Math.max(0, Math.min(255,
      part.endsWith('%') ? parseFloat(part) * 2.55 : parseFloat(part)));
    const alpha = parts[3] === undefined ? 1 : (parts[3].endsWith('%')
      ? parseFloat(parts[3]) / 100
      : parseFloat(parts[3]));
    return { r: channel(parts[0]), g: channel(parts[1]), b: channel(parts[2]), a: alpha };
  }
  const srgb = text.match(/^color\(srgb\s+([^)]+)\)$/);
  if (srgb) {
    const parts = srgb[1].split(/[\s/]+/).filter(Boolean);
    if (parts.length < 3) throw new Error(`Unsupported color: ${value}`);
    return {
      r: Math.round(parseFloat(parts[0]) * 255),
      g: Math.round(parseFloat(parts[1]) * 255),
      b: Math.round(parseFloat(parts[2]) * 255),
      a: parts[3] === undefined ? 1 : parseFloat(parts[3]),
    };
  }
  throw new Error(`Unsupported color: ${value}`);
}

function compositeCssColor(over, under) {
  const alpha = over.a;
  return {
    r: over.r * alpha + under.r * (1 - alpha),
    g: over.g * alpha + under.g * (1 - alpha),
    b: over.b * alpha + under.b * (1 - alpha),
    a: 1,
  };
}

function cssLuminance(color) {
  const channels = [color.r, color.g, color.b].map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function cssContrast(first, second) {
  const [light, dark] = [cssLuminance(first), cssLuminance(second)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

function assertCssColor(label, actual, expected) {
  const left = parseCssColor(actual);
  const right = parseCssColor(expected);
  const matches = Math.abs(left.r - right.r) <= 1
    && Math.abs(left.g - right.g) <= 1
    && Math.abs(left.b - right.b) <= 1
    && Math.abs(left.a - right.a) <= 0.02;
  assert(matches, `${label}: ${actual} does not match ${expected}`);
}

function assertLayeredContrast(label, foreground, layers, minimum = 4.5) {
  const resolved = layers.map(parseCssColor);
  let background = resolved[resolved.length - 1];
  for (let index = resolved.length - 2; index >= 0; index -= 1) {
    const layer = resolved[index];
    background = layer.a < 1 ? compositeCssColor(layer, background) : layer;
  }
  const foregroundColor = parseCssColor(foreground);
  const solidForeground = foregroundColor.a < 1
    ? compositeCssColor(foregroundColor, background)
    : foregroundColor;
  const ratio = cssContrast(solidForeground, background);
  assert(
    ratio >= minimum,
    `${label}: contrast ${ratio.toFixed(2)} is below ${minimum} (${foreground} on ${layers.join(' / ')})`,
  );
  return ratio;
}

function assertCssContrast(label, foreground, background, options = {}) {
  const layers = [background];
  if (options.base) layers.push(options.base);
  return assertLayeredContrast(label, foreground, layers, options.minimum ?? 4.5);
}

async function readAuxiliaryStyles(page, selectors, pseudoSelectors = {}) {
  return page.evaluate(({ selectors: elementSelectors, pseudoSelectors: pseudo }) => {
    const rootStyle = getComputedStyle(document.documentElement);
    const tokenNames = [
      '--ct-bg-panel', '--ct-text', '--ct-text-3', '--ct-text-4', '--ct-text-hover',
      '--ct-accent', '--ct-accent-rgb', '--ct-accent-solid',
      '--ct-tooltip-bg', '--ct-tooltip-text', '--ct-danger-text', '--ct-danger-solid',
      '--ct-danger-tint', '--ct-danger-hover-text', '--ct-success-solid',
      '--ct-bg-popover', '--ct-bg-input', '--ct-warning-text', '--ct-warning-tint',
      '--ct-anim-cursor-fill', '--ct-anim-cursor-stroke',
      '--brand-base', '--brand-mid', '--brand-bright', '--brand-tab', '--brand-line',
    ];
    const tokens = {};
    for (const name of tokenNames) tokens[name] = rootStyle.getPropertyValue(name).trim();
    const read = (selector, pseudoElement) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const style = getComputedStyle(el, pseudoElement || null);
      return {
        color: style.color,
        backgroundColor: style.backgroundColor,
        backgroundImage: style.backgroundImage,
        fill: style.fill,
        stroke: style.stroke,
      };
    };
    const elements = {};
    for (const [key, selector] of Object.entries(elementSelectors)) elements[key] = read(selector);
    for (const [key, [selector, pseudoElement]] of Object.entries(pseudo)) {
      elements[key] = read(selector, pseudoElement);
    }
    return {
      surface: document.documentElement.dataset.surface || '',
      theme: document.documentElement.dataset.theme || '',
      tokens,
      elements,
    };
  }, { selectors, pseudoSelectors });
}

function requireElements(styles, label, keys) {
  for (const key of keys) {
    assert(styles.elements[key], `${label} is missing rendered element: ${key}`);
  }
  return styles.elements;
}

async function auxiliaryPage(app, urlPart, label) {
  const page = await waitFor(
    () => app.windows().find((win) => !win.isClosed() && win.url().includes(urlPart)),
    `${label} window`,
    15000,
  );
  await page.waitForLoadState('domcontentloaded').catch(() => {});
  return page;
}

async function hideAuxiliaryWindow(app, hookName, urlPart) {
  await app.evaluate((_electron, name) => globalThis.__cybertrayShots?.[name]?.(), hookName);
  await waitFor(
    () => app.evaluate(({ BrowserWindow }, part) => {
      const win = BrowserWindow.getAllWindows().find((candidate) => {
        if (candidate.isDestroyed()) return false;
        return candidate.webContents.getURL().includes(part);
      });
      return !win || !win.isVisible();
    }, urlPart),
    `${urlPart} hidden`,
    5000,
  );
}

async function applyAuxiliaryConfig(page, surface, theme) {
  await page.evaluate(async ({ surfaceTheme, themeId }) => {
    await window.electronAPI.saveConfig({ language: 'en', surfaceTheme, theme: themeId }, { broadcastReload: true });
  }, { surfaceTheme: surface, themeId: theme });
  await waitFor(async () => page.evaluate(({ expectedSurface }) => {
    const root = document.querySelector('[data-surface]');
    return root?.getAttribute('data-surface') === expectedSurface;
  }, { expectedSurface: surface }), `auxiliary config ${surface}/${theme}`);
  await delay(150);
}

async function readExpectedAuxiliaryTheme(app) {
  const expected = await app.evaluate(() => globalThis.__cybertrayShots?.expectedAuxiliaryTheme?.());
  assert(expected, 'Auxiliary theme expectation hook is unavailable');
  assert(
    expected.surfaceTheme && expected.theme && expected.accent && expected.brandPalette,
    'Auxiliary theme expectation payload is incomplete',
  );
  return expected;
}

async function checkTraySurfaceRender(trayPage, expected) {
  const context = `tray menu ${expected.surfaceTheme}/${expected.theme}`;
  const styles = await readAuxiliaryStyles(trayPage, {
    card: '#card',
    statusText: '.status-text',
    headVer: '.head-ver',
    itemLabel: '#group button.item .item-label',
    itemIcon: '#group button.item .item-ico',
    dangerLabel: '.item-danger .item-label',
    dangerIcon: '.item-danger .item-ico',
    sectionLabel: '.section-label',
    brandBasePath: '.head-logo path:nth-of-type(1)',
    brandTabPath: '.head-logo path:nth-of-type(2)',
    brandBrightPath: '.head-logo path:nth-of-type(3)',
    brandMidPath: '.head-logo rect:nth-of-type(1)',
  }, { tooltip: ['#head', '::after'] });
  const elements = requireElements(styles, context, [
    'card', 'statusText', 'headVer', 'itemLabel', 'itemIcon',
    'dangerLabel', 'dangerIcon', 'sectionLabel', 'brandBasePath',
    'brandTabPath', 'brandBrightPath', 'brandMidPath', 'tooltip',
  ]);
  assert(styles.surface === expected.surfaceTheme, `${context}: surface is ${styles.surface}`);
  assert(styles.theme === expected.theme, `${context}: theme is ${styles.theme}`);
  assertCssColor(`${context} panel token`, styles.tokens['--ct-bg-panel'], AUX_PANELS[expected.surfaceTheme]);
  assertCssColor(`${context} accent token`, styles.tokens['--ct-accent'], expected.accent);
  for (const [key, value] of Object.entries(expected.brandPalette)) {
    assertCssColor(`${context} --brand-${key}`, styles.tokens[`--brand-${key}`], value);
  }
  assertCssColor(`${context} brand base svg`, elements.brandBasePath.fill, expected.brandPalette.base);
  assertCssColor(`${context} brand tab svg`, elements.brandTabPath.fill, expected.brandPalette.tab);
  assertCssColor(`${context} brand bright svg`, elements.brandBrightPath.fill, expected.brandPalette.bright);
  assertCssColor(`${context} brand mid svg`, elements.brandMidPath.fill, expected.brandPalette.mid);
  assert(
    (elements.card.backgroundImage || '').includes('gradient'),
    `${context}: card has no gradient background`,
  );
  const panel = AUX_PANELS[expected.surfaceTheme];
  assertCssContrast(`${context} status`, elements.statusText.color, panel);
  assertCssContrast(`${context} version`, elements.headVer.color, panel);
  assertCssContrast(`${context} item label`, elements.itemLabel.color, panel);
  assertCssContrast(`${context} item icon`, elements.itemIcon.color, panel);
  assertCssContrast(`${context} danger label`, elements.dangerLabel.color, panel);
  assertCssContrast(`${context} danger icon`, elements.dangerIcon.color, panel);
  assertCssContrast(`${context} section label`, elements.sectionLabel.color, panel);
  assertCssContrast(
    `${context} tooltip`,
    elements.tooltip.color,
    elements.tooltip.backgroundColor,
    { base: panel },
  );
}

async function checkPinTipSurfaceRender(app, expected) {
  const context = `tray pin tip ${expected.surfaceTheme}/${expected.theme}`;
  await app.evaluate(() => globalThis.__cybertrayShots?.showTrayPinTip());
  const pinPage = await auxiliaryPage(app, 'tray-pin-tip', 'tray pin tip');
  await waitFor(
    () => pinPage.evaluate(({ expectedSurface, expectedTheme }) => document.documentElement.dataset.surface === expectedSurface
      && document.documentElement.dataset.theme === expectedTheme
      && (document.querySelector('#title')?.textContent || '').includes('Keep CyberTray'), {
      expectedSurface: expected.surfaceTheme,
      expectedTheme: expected.theme,
    }),
    `tray pin tip state for ${context}`,
    10000,
  );
  await delay(250);
  const styles = await readAuxiliaryStyles(pinPage, {
    card: '.card',
    title: '.title',
    body: '.body-text',
    checkLabel: '.check-label',
    ghost: '.btn-ghost',
    accent: '.btn-accent',
    brandBasePath: '.title-icon path:nth-of-type(1)',
    brandTabPath: '.title-icon path:nth-of-type(2)',
    brandBrightPath: '.title-icon path:nth-of-type(3)',
    brandMidPath: '.title-icon rect:nth-of-type(1)',
    cursorPath: '.tray-pin-anim-cursor path',
  });
  const elements = requireElements(styles, context, [
    'card', 'title', 'body', 'checkLabel', 'ghost', 'accent',
    'brandBasePath', 'brandTabPath', 'brandBrightPath', 'brandMidPath', 'cursorPath',
  ]);
  assert(styles.surface === expected.surfaceTheme, `${context}: surface is ${styles.surface}`);
  assert(styles.theme === expected.theme, `${context}: theme is ${styles.theme}`);
  assertCssColor(`${context} panel token`, styles.tokens['--ct-bg-panel'], AUX_PANELS[expected.surfaceTheme]);
  assertCssColor(`${context} accent token`, styles.tokens['--ct-accent'], expected.accent);
  for (const [key, value] of Object.entries(expected.brandPalette)) {
    assertCssColor(`${context} --brand-${key}`, styles.tokens[`--brand-${key}`], value);
  }
  assertCssColor(`${context} brand base svg`, elements.brandBasePath.fill, expected.brandPalette.base);
  assertCssColor(`${context} brand tab svg`, elements.brandTabPath.fill, expected.brandPalette.tab);
  assertCssColor(`${context} brand bright svg`, elements.brandBrightPath.fill, expected.brandPalette.bright);
  assertCssColor(`${context} brand mid svg`, elements.brandMidPath.fill, expected.brandPalette.mid);
  assertCssColor(
    `${context} cursor fill`,
    elements.cursorPath.fill,
    styles.tokens['--ct-anim-cursor-fill'],
  );
  assertCssColor(
    `${context} cursor stroke`,
    elements.cursorPath.stroke,
    styles.tokens['--ct-anim-cursor-stroke'],
  );
  assert(
    (elements.card.backgroundImage || '').includes('gradient'),
    `${context}: card has no gradient background`,
  );
  const panel = AUX_PANELS[expected.surfaceTheme];
  assertCssContrast(`${context} title`, elements.title.color, panel);
  assertCssContrast(`${context} body`, elements.body.color, panel);
  assertCssContrast(`${context} checkbox label`, elements.checkLabel.color, panel);
  assertCssContrast(
    `${context} ghost button`,
    elements.ghost.color,
    elements.ghost.backgroundColor,
    { base: panel },
  );
  const accentSolid = styles.tokens['--ct-accent-solid'];
  assert(accentSolid, `${context}: no computed --ct-accent-solid`);
  assertCssColor(`${context} accent button background`, elements.accent.backgroundColor, accentSolid);
  assertCssContrast(
    `${context} accent button label`,
    elements.accent.color,
    elements.accent.backgroundColor,
    { base: panel },
  );
}

async function checkWatcherPromptSurfaceRender(app, expected) {
  const context = `watcher ${expected.surfaceTheme}/${expected.theme}`;
  await app.evaluate(() => globalThis.__cybertrayShots?.showWatcherPrompt());
  const watcherPage = await auxiliaryPage(app, 'watcher-prompt', 'watcher prompt');
  await waitFor(
    () => watcherPage.evaluate(({ expectedSurface, expectedTheme }) => document.documentElement.dataset.surface === expectedSurface
      && document.documentElement.dataset.theme === expectedTheme
      && document.querySelectorAll('#items .item').length === 2
      && (document.querySelector('#title')?.textContent || '') === 'New items detected', {
      expectedSurface: expected.surfaceTheme,
      expectedTheme: expected.theme,
    }),
    `watcher prompt state for ${context}`,
    10000,
  );
  await delay(250);
  const baseStyles = await readAuxiliaryStyles(watcherPage, {
    card: '.card',
    title: '.title',
    countdown: '.countdown',
    itemName: '.item-name',
    itemPath: '.item-path',
    folderLabel: '.folder-label',
    pickerTrigger: '.picker-trigger',
    ghost: '.btn-ghost',
    accent: '.btn-accent',
  });
  const base = requireElements(baseStyles, context, [
    'card', 'title', 'countdown', 'itemName', 'itemPath',
    'folderLabel', 'pickerTrigger', 'ghost', 'accent',
  ]);
  assert(baseStyles.surface === expected.surfaceTheme, `${context}: surface is ${baseStyles.surface}`);
  assert(baseStyles.theme === expected.theme, `${context}: theme is ${baseStyles.theme}`);
  assertCssColor(`${context} panel token`, baseStyles.tokens['--ct-bg-panel'], AUX_PANELS[expected.surfaceTheme]);
  assertCssColor(`${context} accent token`, baseStyles.tokens['--ct-accent'], expected.accent);
  assert(
    (base.card.backgroundImage || '').includes('gradient'),
    `${context}: card has no gradient background`,
  );
  const panel = AUX_PANELS[expected.surfaceTheme];
  assertCssContrast(`${context} title`, base.title.color, panel);
  assertCssContrast(`${context} countdown`, base.countdown.color, base.countdown.backgroundColor, { base: panel });
  assertCssContrast(`${context} item name`, base.itemName.color, panel);
  assertCssContrast(`${context} item path`, base.itemPath.color, panel);
  assertCssContrast(`${context} folder label`, base.folderLabel.color, panel);
  assertCssContrast(
    `${context} picker trigger`,
    base.pickerTrigger.color,
    base.pickerTrigger.backgroundColor,
    { base: panel },
  );
  assertCssContrast(
    `${context} ghost button`,
    base.ghost.color,
    base.ghost.backgroundColor,
    { base: panel },
  );
  assertCssContrast(
    `${context} accent button`,
    base.accent.color,
    base.accent.backgroundColor,
    { base: panel },
  );

  await watcherPage.click('#folder-button');
  await watcherPage.waitForSelector('#folder-menu:not([hidden])', { state: 'visible', timeout: 5000 });
  await delay(180);
  const expanded = await watcherPage.evaluate(() => document.getElementById('folder-button')?.getAttribute('aria-expanded'));
  assert(expanded === 'true', `${context}: folder picker did not expand`);
  const menuStyles = await readAuxiliaryStyles(watcherPage, {
    menu: '.picker-menu',
    selected: '.picker-option[aria-selected="true"]',
    idle: '.picker-option:not([aria-selected="true"])',
  });
  const menu = requireElements(menuStyles, `${context} picker`, ['menu', 'selected', 'idle']);
  assertLayeredContrast(
    `${context} picker idle option`,
    menu.idle.color,
    [menu.idle.backgroundColor, menu.menu.backgroundColor, panel],
  );
  assertLayeredContrast(
    `${context} picker selected option`,
    menu.selected.color,
    [menu.selected.backgroundColor, menu.menu.backgroundColor, panel],
  );
}

async function checkAuxiliarySurfaceRender(app, page) {
  const work = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().workArea);
  const savedCursor = await app.evaluate(({ screen }) => screen.getCursorScreenPoint());
  let previousTrayPage = null;
  let checked = 0;
  try {
    for (const surface of AUX_SURFACES) {
      await applyAuxiliaryConfig(page, surface, 'cyan');
      const expected = await readExpectedAuxiliaryTheme(app);
      assert(expected.surfaceTheme === surface && expected.theme === 'cyan',
        `Auxiliary surface ${surface}: unexpected config ${expected.surfaceTheme}/${expected.theme}`);
      moveCursor({
        x: work.x + Math.round(work.width * 0.25),
        y: work.y + Math.round(work.height * 0.45),
      });
      await delay(120);
      const trayPage = await openTrayMenu(app, previousTrayPage);
      previousTrayPage = trayPage;
      try {
        await checkTraySurfaceRender(trayPage, expected);
      } finally {
        await hideTrayMenu(trayPage);
      }
      try {
        await checkPinTipSurfaceRender(app, expected);
      } finally {
        await hideAuxiliaryWindow(app, 'hideTrayPinTip', 'tray-pin-tip');
      }
      try {
        await checkWatcherPromptSurfaceRender(app, expected);
      } finally {
        await hideAuxiliaryWindow(app, 'hideWatcherPrompt', 'watcher-prompt');
      }
      checked += 1;
    }
  } finally {
    moveCursor(savedCursor);
  }
  assert(checked === AUX_SURFACES.length, `Checked ${checked} auxiliary surfaces instead of ${AUX_SURFACES.length}`);
  assert(previousTrayPage?.isClosed(), 'The last auxiliary tray menu window stayed open');
  console.log(`Auxiliary render matrix checked: ${AUX_SURFACES.join(', ')}`);
}

async function checkAuxiliaryAccentMatrix(app, page) {
  const work = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().workArea);
  const savedCursor = await app.evaluate(({ screen }) => screen.getCursorScreenPoint());
  let previousTrayPage = null;
  let checked = 0;
  try {
    moveCursor({
      x: work.x + Math.round(work.width * 0.25),
      y: work.y + Math.round(work.height * 0.45),
    });
    await delay(120);
    for (const surface of AUX_SURFACES) {
      for (const theme of AUX_TINTS) {
        await applyAuxiliaryConfig(page, surface, theme);
        const expected = await readExpectedAuxiliaryTheme(app);
        assert(expected.surfaceTheme === surface && expected.theme === theme,
          `Auxiliary accent ${surface}/${theme}: unexpected config ${expected.surfaceTheme}/${expected.theme}`);
        const trayPage = await openTrayMenu(app, previousTrayPage);
        previousTrayPage = trayPage;
        try {
          await checkTraySurfaceRender(trayPage, expected);
        } finally {
          await hideTrayMenu(trayPage);
        }
        try {
          await checkPinTipSurfaceRender(app, expected);
        } finally {
          await hideAuxiliaryWindow(app, 'hideTrayPinTip', 'tray-pin-tip');
        }
        try {
          await checkWatcherPromptSurfaceRender(app, expected);
        } finally {
          await hideAuxiliaryWindow(app, 'hideWatcherPrompt', 'watcher-prompt');
        }
        checked += 1;
      }
    }
  } finally {
    moveCursor(savedCursor);
  }
  assert(checked === AUX_SURFACES.length * AUX_TINTS.length,
    `Checked ${checked} auxiliary accent combinations instead of ${AUX_SURFACES.length * AUX_TINTS.length}`);
  assert(previousTrayPage?.isClosed(), 'The last auxiliary tray menu window stayed open');
  console.log(`Auxiliary accent matrix checked: ${AUX_TINTS.length} tints across ${AUX_SURFACES.length} surfaces (tray menu, pin tip, watcher prompt)`);
}

function extractGradientStops(backgroundImage) {
  const text = String(backgroundImage || '');
  assert(text.includes('linear-gradient'), `Background is not a linear gradient: ${text}`);
  const stops = [...text.matchAll(/rgba?\([^)]+\)|color\(srgb [^)]+\)/gi)].map((match) => match[0]);
  assert(stops.length > 0, `No gradient stops parsed from: ${text}`);
  return stops;
}

function assertGradientMatches(label, backgroundImage, expectedStops) {
  const stops = extractGradientStops(backgroundImage);
  assert(stops.length === expectedStops.length,
    `${label}: expected ${expectedStops.length} stops, got ${stops.length} (${backgroundImage})`);
  expectedStops.forEach((stop, index) => {
    assertCssColor(`${label} stop ${index + 1}`, stops[index], stop);
  });
}

async function checkAppearanceSurfaceRender(app, page, profile) {
  const configuredGradient = readConfig(profile).bgGradient;
  const defaultGradient = APPEARANCE_GRADIENT_STOPS[configuredGradient] ? configuredGradient : 'preset-1';
  const opener = page.locator('header button[aria-label="Settings"][aria-expanded]');
  let completed = false;
  try {
    await opener.waitFor({ state: 'visible', timeout: 15000 });
    await opener.click();
    const dialog = page.locator('[role="dialog"][aria-label="Settings"]');
    await dialog.waitFor({ state: 'visible', timeout: 15000 });
    await page.locator('#settings-tab-appearance').click();
    await page.locator('[data-settings-search-unit="appearance.surface"]').waitFor({ state: 'visible', timeout: 15000 });
    await page.locator('[data-settings-search-unit="appearance.bgGradients"]').waitFor({ state: 'visible', timeout: 15000 });
    await delay(250);

    // Dragging a live appearance slider must keep the dim layer transparent
    // past the idle window until the pointer is released.
    const overlay = page.locator('.settings-overlay');
    const sizeSlider = page.locator('[data-settings-search-unit="appearance.iconSize"] input[type="range"]');
    await sizeSlider.waitFor({ state: 'visible', timeout: 15000 });
    await sizeSlider.scrollIntoViewIfNeeded();
    const sizeBox = await sizeSlider.boundingBox();
    assert(sizeBox, 'Appearance icon size slider has no bounding box');
    await page.mouse.move(sizeBox.x + sizeBox.width * 0.3, sizeBox.y + sizeBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(sizeBox.x + sizeBox.width * 0.65, sizeBox.y + sizeBox.height / 2, { steps: 5 });
    await page.waitForTimeout(1500);
    assert(
      await overlay.evaluate((el) => el.classList.contains('is-peeking')),
      'CyberTray backdrop stays hidden while an appearance slider is held past the idle timeout',
    );
    await page.mouse.up();
    await page.waitForTimeout(220);
    assert(
      !(await overlay.evaluate((el) => el.classList.contains('is-peeking'))),
      'CyberTray releasing the appearance slider restores the backdrop',
    );
    console.log('Appearance peek: slider drag stays revealed past the idle window and restores on release');

    for (const surface of AUX_SURFACES) {
      await applyAuxiliaryConfig(page, surface, 'cyan');
      await waitFor(async () => page.evaluate(({ expectedSurface }) => {
        const cards = [...document.querySelectorAll('[data-theme-card]')];
        const gradients = [...document.querySelectorAll('[data-bg-gradient]')];
        return document.querySelector('[data-surface]')?.getAttribute('data-surface') === expectedSurface
          && cards.length === 3
          && gradients.length === 4
          && Boolean(document.querySelector('[data-app-background]'));
      }, { expectedSurface: surface }), `appearance controls for ${surface}`);
      await delay(350);

      const rendered = await page.evaluate(() => {
        const readPart = (card, part) => {
          const element = card.querySelector(`[data-preview-part="${part}"]`);
          if (!element) return null;
          const style = getComputedStyle(element);
          return {
            backgroundColor: style.backgroundColor,
            borderTopColor: style.borderTopColor,
          };
        };
        const cards = [...document.querySelectorAll('[data-theme-card]')].map((card) => {
          const parts = {};
          for (const part of ['bg', 'sidebar', 'surface', 'text', 'muted']) {
            parts[part] = readPart(card, part);
          }
          const surfacePart = card.querySelector('[data-preview-part="surface"]');
          return {
            id: card.getAttribute('data-theme-card'),
            selected: card.getAttribute('aria-checked') === 'true',
            accent: card.getAttribute('data-preview-accent'),
            parts,
            accents: [...card.querySelectorAll('[data-preview-part="accent"]')]
              .map((element) => getComputedStyle(element).backgroundColor),
            surfaceBorder: surfacePart ? getComputedStyle(surfacePart).borderTopColor : null,
          };
        });
        const gradients = [...document.querySelectorAll('[data-bg-gradient]')].map((button) => ({
          id: button.getAttribute('data-bg-gradient'),
          backgroundImage: getComputedStyle(button).backgroundImage,
          borderColor: getComputedStyle(button).borderTopColor,
        }));
        const background = document.querySelector('[data-app-background]');
        return {
          cards,
          gradients,
          appBackground: background ? getComputedStyle(background).backgroundImage : null,
        };
      });

      const cardsById = Object.fromEntries(rendered.cards.map((card) => [card.id, card]));
      assert(Object.keys(cardsById).sort().join(',') === 'default,gray,light',
        `Appearance preview cards on ${surface}: ${rendered.cards.map((card) => card.id).join(', ')}`);
      const selected = rendered.cards.filter((card) => card.selected).map((card) => card.id);
      assert(selected.length === 1 && selected[0] === surface,
        `Selected appearance preview on ${surface}: ${selected.join(', ') || 'none'}`);

      for (const preview of AUX_SURFACES) {
        const card = cardsById[preview];
        const expected = APPEARANCE_PREVIEW_PALETTES[preview];
        const label = `Appearance preview ${preview} on ${surface}`;
        assert(card.accent && /^#[0-9a-f]{6}$/i.test(card.accent), `${label}: missing accent attribute`);
        for (const part of ['bg', 'sidebar', 'surface', 'text', 'muted']) {
          assert(card.parts[part], `${label}: missing ${part} part`);
          assertCssColor(`${label} ${part}`, card.parts[part].backgroundColor, expected[part]);
        }
        assertCssColor(`${label} bg border`, card.parts.bg.borderTopColor, expected.border);
        assert(card.accents.length >= 2, `${label}: expected accent swatches, found ${card.accents.length}`);
        for (const accent of card.accents) {
          assertCssColor(`${label} accent swatch`, accent, card.accent);
        }
        assertCssColor(`${label} surface border`, card.surfaceBorder, card.accent);
      }

      const gradientsById = Object.fromEntries(rendered.gradients.map((gradient) => [gradient.id, gradient]));
      assert(Object.keys(gradientsById).sort().join(',') === 'preset-1,preset-2,preset-3,preset-4',
        `Appearance gradient presets on ${surface}: ${rendered.gradients.map((gradient) => gradient.id).join(', ')}`);
      const mode = surface === 'light' ? 'light' : 'dark';
      for (const [id, expected] of Object.entries(APPEARANCE_GRADIENT_STOPS)) {
        const gradient = gradientsById[id];
        assert(gradient, `Appearance gradient ${id} missing on ${surface}`);
        assertGradientMatches(`Appearance gradient ${id} on ${surface}`, gradient.backgroundImage, expected[mode]);
        const border = parseCssColor(gradient.borderColor);
        assert(border.a > 0, `Appearance gradient ${id} on ${surface} has a transparent border`);
      }
      assert(rendered.appBackground, `App background gradient layer missing on ${surface}`);
      assertGradientMatches(`App background ${defaultGradient} on ${surface}`,
        rendered.appBackground, APPEARANCE_GRADIENT_STOPS[defaultGradient][mode]);
    }
    completed = true;
  } finally {
    const dialog = page.locator('[role="dialog"][aria-label="Settings"]');
    if (await dialog.isVisible().catch(() => false)) {
      await dialog.getByRole('button', { name: 'Close', exact: true }).click().catch(() => {});
    }
  }
  if (completed) {
    await waitFor(async () => !(await page.locator('[role="dialog"][aria-label="Settings"]').isVisible().catch(() => false)),
      'settings dialog closed');
  }
  console.log(`Appearance render matrix checked: previews, gradient presets and app background across ${AUX_SURFACES.join(', ')}`);
}

/** Moves the OS cursor like the capture harness so the tray menu anchors at a
 * known point outside the card instead of opening under a cursor that happens
 * to sit inside it and fires a spurious mouseleave. */
function moveCursor(point) {
  execFileSync('powershell.exe', [
    '-NoProfile',
    '-Command',
    `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(${Math.round(point.x)}, ${Math.round(point.y)})`,
  ]);
}

const HELP_LANGS = ['en', 'es', 'de', 'fr', 'it', 'pt'];
const HELP_SURFACES = ['default', 'gray', 'light'];
const HELP_HTML_LANG = { en: 'en', es: 'es', de: 'de', fr: 'fr', it: 'it', pt: 'pt-BR' };

function catalogFor(lang) {
  return JSON.parse(
    fs.readFileSync(path.join(ROOT, 'src', 'shared', 'locales', `${lang}.json`), 'utf8'),
  );
}

function expectedHelpLabels(lang) {
  const c = catalogFor(lang);
  return {
    help: c.menu_help,
    shortcuts: c.more_menu_shortcuts,
    docs: c.more_menu_docs,
    faq: c.more_menu_faq,
    changelog: c.more_menu_changelog,
    reportIssue: c.more_menu_report_issue,
    copyDiagnostics: c.about_copy_diagnostics,
    star: c.github_star_idle,
    website: c.more_menu_website,
    donate: c.more_menu_donate,
    pinTray: c.more_menu_pin_tray,
    checkUpdates: c.more_menu_check_updates,
    about: c.more_menu_about,
    moreTooltip: c.tooltip_more,
    websiteTooltip: c.about_website_tooltip,
  };
}

async function applyHelpConfig(page, lang, surface) {
  await page.evaluate(async ({ language, surfaceTheme }) => {
    await window.electronAPI.saveConfig({ language, surfaceTheme }, { broadcastReload: true });
  }, { language: lang, surfaceTheme: surface });
  const tooltip = expectedHelpLabels(lang).moreTooltip;
  await waitFor(async () => page.evaluate(({ expectedTooltip, expectedSurface }) => {
    const more = document.querySelector('header button[aria-haspopup="true"]');
    const root = document.querySelector('[data-surface]');
    return more?.getAttribute('aria-label') === expectedTooltip
      && root?.getAttribute('data-surface') === expectedSurface;
  }, { expectedTooltip: tooltip, expectedSurface: surface }), `shelf language ${lang} and surface ${surface}`);
  await delay(150);
}

async function closeMoreHelp(page) {
  const moreButton = page.locator('header button[aria-haspopup="true"]');
  if ((await moreButton.getAttribute('aria-expanded')) === 'true') {
    await moreButton.click();
    await page.locator('header [role="menu"]').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
    await delay(120);
  }
}

async function readMenuMetrics(menu) {
  return menu.evaluate((el) => ({
    height: el.getBoundingClientRect().height,
    transform: getComputedStyle(el).transform,
    rows: el.querySelectorAll(':scope > button').length,
    directChildren: el.children.length,
  }));
}

/** Waits until the menu scale animation settles before comparing its geometry. */
async function waitForStableMenu(menu) {
  const settled = (transform) => transform === 'none' || transform === 'matrix(1, 0, 0, 1, 0, 0)';
  let previous = await readMenuMetrics(menu);
  for (let attempt = 0; attempt < 40; attempt += 1) {
    await delay(50);
    const current = await readMenuMetrics(menu);
    if (settled(current.transform)
      && Math.abs(current.height - previous.height) <= 0.01
      && current.transform === previous.transform) {
      return current;
    }
    previous = current;
  }
  return previous;
}

async function openMoreHelp(page) {
  const moreButton = page.locator('header button[aria-haspopup="true"]');
  if ((await moreButton.getAttribute('aria-expanded')) === 'true') {
    await moreButton.click();
    await page.locator('header [role="menu"]').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  }
  await moreButton.click();
  const menu = page.locator('header [role="menu"]');
  await menu.waitFor({ state: 'visible', timeout: 5000 });
  const menuBefore = await waitForStableMenu(menu);
  await menu.locator('button[aria-haspopup="menu"]').click();
  const flyout = page.locator('.cybertray-help-flyout');
  await flyout.waitFor({ state: 'visible', timeout: 5000 });
  await delay(260);
  const menuAfter = await waitForStableMenu(menu);
  return { menu, flyout, menuBefore, menuAfter };
}

async function checkMoreHelpMatrix(page) {
  const expectedActions = [
    'shortcuts', 'docs', 'faq', 'changelog', 'report-issue', 'copy-diagnostics',
    'star', 'website', 'pin-tray', 'check-updates', 'about',
  ];
  for (const lang of HELP_LANGS) {
    for (const surface of HELP_SURFACES) {
      await applyHelpConfig(page, lang, surface);
      const labels = expectedHelpLabels(lang);
      const expectedLabels = [
        labels.shortcuts, labels.docs, labels.faq, labels.changelog, labels.reportIssue,
        labels.copyDiagnostics, labels.star, labels.website, labels.pinTray,
        labels.checkUpdates, labels.about,
      ];
      const { menu, menuBefore, menuAfter } = await openMoreHelp(page);
      try {
        const data = await page.evaluate(() => {
          const flyout = document.querySelector('.cybertray-help-flyout');
          const dropdown = document.querySelector('header [role="menu"]');
          if (!flyout || !dropdown) return null;
          const rows = [...flyout.querySelectorAll('[data-help-action]')];
          const rect = flyout.getBoundingClientRect();
          const menuRect = dropdown.getBoundingClientRect();
          const clipped = rows.filter((row) => {
            const label = row.querySelector('span');
            if (!label) return true;
            const labelRect = label.getBoundingClientRect();
            const rowRect = row.getBoundingClientRect();
            return label.scrollWidth > label.clientWidth + 1
              || labelRect.right > rowRect.right + 0.5
              || getComputedStyle(label).textOverflow === 'ellipsis';
          }).map((row) => row.getAttribute('data-help-action'));
          const gap = rect.left >= menuRect.right
            ? rect.left - menuRect.right
            : menuRect.left - rect.right;
          const overlaps = !(
            rect.right <= menuRect.left + 0.5
            || rect.left >= menuRect.right - 0.5
            || rect.bottom <= menuRect.top + 0.5
            || rect.top >= menuRect.bottom - 0.5
          );
          return {
            parentIsBody: flyout.parentElement === document.body,
            surface: flyout.getAttribute('data-surface'),
            actions: rows.map((row) => row.getAttribute('data-help-action')),
            labels: rows.map((row) => (row.querySelector('span')?.textContent || '').trim()),
            clipped,
            gem: Boolean(flyout.querySelector('[data-help-action="website"] svg.lucide-gem')),
            gap,
            overlaps,
            insideViewport: rect.left >= -0.5 && rect.top >= -0.5
              && rect.right <= window.innerWidth + 0.5
              && rect.bottom <= window.innerHeight + 0.5,
            noHorizontalOverflow: flyout.scrollWidth <= flyout.clientWidth + 1,
            allNowrap: rows.every((row) => {
              const label = row.querySelector('span');
              return Boolean(label) && getComputedStyle(label).whiteSpace === 'nowrap';
            }),
          };
        });
        assert(data, `More Help layout missing for ${lang}/${surface}`);
        assert(data.parentIsBody, `More Help must portal to body for ${lang}/${surface}`);
        assert(data.surface === surface, `More Help surface ${data.surface} !== ${surface} for ${lang}`);
        assert(JSON.stringify(data.actions) === JSON.stringify(expectedActions), `More Help order mismatch for ${lang}: ${JSON.stringify(data.actions)}`);
        assert(JSON.stringify(data.labels) === JSON.stringify(expectedLabels), `More Help labels mismatch for ${lang}: ${JSON.stringify(data.labels)}`);
        assert(data.clipped.length === 0, `More Help rows clip for ${lang}/${surface}: ${JSON.stringify(data.clipped)}`);
        assert(data.gem, `More Help website row lacks the gem icon for ${lang}/${surface}`);
        assert(Math.abs(menuAfter.height - menuBefore.height) <= 0.5, `More Help changed the More menu height for ${lang}/${surface}: ${menuBefore.height} -> ${menuAfter.height}`);
        assert(menuAfter.rows === menuBefore.rows && menuAfter.directChildren === menuBefore.directChildren, `More Help changed the More menu rows for ${lang}/${surface}`);
        assert(Math.abs(data.gap - 6) <= 1, `More Help gap is ${data.gap}px for ${lang}/${surface}`);
        assert(!data.overlaps, `More Help overlaps the More menu for ${lang}/${surface}`);
        assert(data.insideViewport, `More Help leaves the window for ${lang}/${surface}`);
        assert(data.noHorizontalOverflow, `More Help overflows horizontally for ${lang}/${surface}`);
        assert(data.allNowrap, `More Help rows are not nowrap for ${lang}/${surface}`);
      } finally {
        await closeMoreHelp(page);
      }
    }
  }
}

async function openTrayMenu(app, previousPage) {
  await app.evaluate(() => globalThis.__cybertrayShots?.showTrayMenu());
  const trayPage = await waitFor(
    () => app.windows().find((win) => win !== previousPage && !win.isClosed() && win.url().includes('tray-menu')),
    'tray menu window',
    15000,
  );
  await trayPage.waitForLoadState('domcontentloaded');
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const ready = await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((candidate) => {
        if (candidate.isDestroyed()) return false;
        return candidate.webContents.getURL().includes('tray-menu');
      });
      return Boolean(win && win.isVisible() && !win.webContents.isDestroyed());
    });
    const released = await trayPage
      .evaluate(() => !document.querySelector('#stage')?.classList.contains('is-offscreen'))
      .catch(() => false);
    if (ready && released) break;
    await delay(300);
    await app.evaluate(() => globalThis.__cybertrayShots?.revealTrayMenu());
  }
  await trayPage.waitForSelector('#stage:not(.is-offscreen)', { state: 'visible', timeout: 10000 });
  await trayPage.waitForFunction(
    () => document.querySelectorAll('#flyoutHelp button.item').length > 0,
    undefined,
    { timeout: 10000 },
  );
  return trayPage;
}

async function hideTrayMenu(trayPage) {
  await trayPage.evaluate(() => window.electronAPI?.trayMenu?.hide()).catch(() => {});
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (trayPage.isClosed()) return;
    await delay(100);
  }
  throw new Error('The tray menu window did not close after hide.');
}

async function checkTrayHelpMatrix(app, page) {
  const expectedSequence = [
    'help-keyboard-shortcuts', 'help-docs', 'help-faq', 'help-changelog', 'help-issues',
    'copy-diagnostics', 'separator', 'help-star', 'help-website', 'help-donate', 'separator',
    'show-tray-pin-tip', 'separator', 'check-updates', 'about',
  ];
  let previousTrayPage = null;
  const work = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().workArea);
  const savedCursor = await app.evaluate(({ screen }) => screen.getCursorScreenPoint());
  let caseIndex = 0;
  try {
    for (const lang of HELP_LANGS) {
      for (const surface of HELP_SURFACES) {
        await applyHelpConfig(page, lang, surface);
        const labels = expectedHelpLabels(lang);
        const expectedLabels = [
          labels.shortcuts, labels.docs, labels.faq, labels.changelog, labels.reportIssue,
          labels.copyDiagnostics, labels.star, labels.website, labels.donate, labels.pinTray,
          labels.checkUpdates, labels.about,
        ];
        // Alternate halves so both flyout sides are exercised.
        const ratio = caseIndex % 2 === 0 ? 0.25 : 0.75;
        moveCursor({
          x: work.x + Math.round(work.width * ratio),
          y: work.y + Math.round(work.height * 0.45),
        });
        caseIndex += 1;
        await delay(120);
        const trayPage = await openTrayMenu(app, previousTrayPage);
        previousTrayPage = trayPage;
        try {
          await trayPage.evaluate(() => document.querySelector('[data-flyout-trigger="help"]')?.click());
          // Wait for the open transition to finish before measuring: a
          // background/occluded renderer can stretch the 140ms animation.
          await waitFor(
            () => trayPage.evaluate(() => {
              const help = document.querySelector('#flyoutHelp');
              if (!help || help.getAttribute('aria-hidden') !== 'false') return false;
              const style = getComputedStyle(help);
              return help.classList.contains('is-open')
                && style.opacity === '1'
                && style.transform === 'matrix(1, 0, 0, 1, 0, 0)';
            }),
            `Tray Help open transition for ${lang}/${surface}`,
            5000,
          );
          const data = await trayPage.evaluate(() => {
            const help = document.querySelector('#flyoutHelp');
            const card = document.querySelector('#card');
            const slot = help?.parentElement;
            if (!help || !card || !slot) return null;
            const rows = [...help.querySelectorAll('button.item')];
            const elements = [...help.querySelector('.group').children];
            const rect = help.getBoundingClientRect();
            const slotRect = slot.getBoundingClientRect();
            const cardRect = card.getBoundingClientRect();
            const clipped = rows.filter((row) => {
              const label = row.querySelector('.item-label');
              if (!label) return true;
              const labelRect = label.getBoundingClientRect();
              const rowRect = row.getBoundingClientRect();
              const style = getComputedStyle(label);
              return label.scrollWidth > label.clientWidth + 1
                || labelRect.right > rowRect.right + 0.5
                || style.textOverflow === 'ellipsis';
            }).map((row) => row.dataset.action);
            return {
              surface: document.documentElement.dataset.surface,
              htmlLang: document.documentElement.lang,
              side: document.querySelector('#stage')?.dataset.flyoutSide,
              openClass: help.classList.contains('is-open'),
              sequence: elements.map((el) => (el.classList.contains('submenu-divider') ? 'separator' : (el.dataset.action || '?'))),
              actions: rows.map((row) => row.dataset.action),
              labels: rows.map((row) => (row.querySelector('.item-label')?.textContent || '').trim()),
              clipped,
              slotWidth: slotRect.width,
              flyoutWidth: rect.width,
              cardWidth: cardRect.width,
              slotGap: Math.abs(slotRect.left >= cardRect.right ? slotRect.left - cardRect.right : cardRect.left - slotRect.right),
              anchored: Math.abs(rect.left - slotRect.left) <= 0.5 && Math.abs(rect.width - slotRect.width) <= 0.5,
              insideViewport: rect.left >= -0.5 && rect.top >= -0.5
                && rect.right <= window.innerWidth + 0.5
                && rect.bottom <= window.innerHeight + 0.5,
              noHorizontalOverflow: document.documentElement.scrollWidth <= window.innerWidth + 0.5,
            };
          });
          assert(data, `Tray Help layout missing for ${lang}/${surface}`);
          assert(data.openClass, `Tray Help is not open for ${lang}/${surface}: ${JSON.stringify(data)}`);
          assert(data.surface === surface, `Tray Help surface ${data.surface} !== ${surface} for ${lang}`);
          assert(data.htmlLang === HELP_HTML_LANG[lang], `Tray Help html lang ${data.htmlLang} !== ${HELP_HTML_LANG[lang]}`);
          assert(JSON.stringify(data.sequence) === JSON.stringify(expectedSequence), `Tray Help sequence mismatch for ${lang}: ${JSON.stringify(data.sequence)}`);
          assert(JSON.stringify(data.labels) === JSON.stringify(expectedLabels), `Tray Help labels mismatch for ${lang}: ${JSON.stringify(data.labels)}`);
          assert(data.clipped.length === 0, `Tray Help rows clip for ${lang}/${surface}: ${JSON.stringify(data.clipped)}`);
          assert(Math.abs(data.slotWidth - 360) <= 1, `Tray Help slot width is ${data.slotWidth} for ${lang}/${surface}`);
          assert(Math.abs(data.flyoutWidth - 360) <= 1, `Tray Help flyout width is ${data.flyoutWidth} for ${lang}/${surface}`);
          assert(Math.abs(data.cardWidth - 292) <= 1, `Tray card width is ${data.cardWidth} for ${lang}/${surface}`);
          assert(Math.abs(data.slotGap - 4) <= 1, `Tray flyout gap is ${data.slotGap} for ${lang}/${surface}`);
          assert(data.anchored, `Tray Help flyout is not anchored to its slot (${data.side}) for ${lang}/${surface}`);
          assert(data.insideViewport, `Tray Help leaves the window for ${lang}/${surface}`);
          assert(data.noHorizontalOverflow, `Tray Help overflows horizontally for ${lang}/${surface}`);
        } finally {
          await hideTrayMenu(trayPage);
        }
      }
    }
  } finally {
    moveCursor(savedCursor);
  }
  assert(previousTrayPage?.isClosed(), 'The last tray menu window stayed open');
}

async function checkHelpActions(app, page) {
  await applyHelpConfig(page, 'en', 'default');
  const labels = expectedHelpLabels('en');

  await app.evaluate(({ clipboard }) => clipboard.writeText(''));
  await openMoreHelp(page);
  await page.evaluate(() => document.querySelector('[data-help-action="copy-diagnostics"]')?.click());
  const copied = await waitFor(
    () => app.evaluate(({ clipboard }) => {
      const text = clipboard.readText();
      return text.startsWith('CyberTray ') && text.includes('Locale: en') ? text : null;
    }),
    'the tray/More diagnostic copy',
    5000,
  );
  assert(copied.includes('Electron:'), 'The copied diagnostics lack Electron version');
  assert(copied.includes('Config:'), 'The copied diagnostics lack the config path');
  await waitFor(() => page.evaluate(() => !document.querySelector('.cybertray-help-flyout')), 'More Help closed after copy');

  const beforeCheck = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
  await openMoreHelp(page);
  await page.evaluate(() => document.querySelector('[data-help-action="check-updates"]')?.click());
  const checkDialog = page.getByRole('dialog', { name: 'CyberTray' });
  await checkDialog.waitFor({ state: 'visible', timeout: 5000 });
  await page.keyboard.press('Escape');
  await checkDialog.waitFor({ state: 'hidden', timeout: 5000 });

  await openMoreHelp(page);
  await page.evaluate(() => document.querySelector('[data-help-action="about"]')?.click());
  const aboutDialog = page.getByRole('dialog', { name: 'CyberTray' });
  await aboutDialog.waitFor({ state: 'visible', timeout: 5000 });
  const aboutData = await aboutDialog.evaluate((dialog, labels) => {
    const buttons = [...dialog.querySelectorAll('button')];
    const copy = buttons.find((b) => (b.textContent || '').trim() === labels.copyDiagnostics);
    const gem = buttons.find((b) => b.getAttribute('aria-label') === labels.websiteTooltip
      && b.querySelector('svg.lucide-gem'));
    return {
      copyLabel: Boolean(copy),
      gem: Boolean(gem),
      globe: Boolean(dialog.querySelector('svg.lucide-globe')),
    };
  }, labels);
  assert(aboutData.copyLabel, `About modal lacks the standard "${labels.copyDiagnostics}" label`);
  assert(aboutData.gem, 'About modal footer lacks the gem website button');
  assert(!aboutData.globe, 'About modal footer still uses a globe');
  await page.keyboard.press('Escape');
  await aboutDialog.waitFor({ state: 'hidden', timeout: 5000 });
  const afterWindows = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
  assert(afterWindows === beforeCheck, `Help actions leaked a window: ${beforeCheck} -> ${afterWindows}`);
}

async function main() {
  const profile = createProfile();
  let app = null;
  try {
    let page;
    ({ app, page } = await launchApp(profile));
    await waitForShelf(page);

    // Isolation proof: the app itself reports the profile it opened.
    const appDataDir = await app.evaluate(({ app: electronApp }) =>
      electronApp.getPath("userData"),
    );
    assert(
      path.resolve(appDataDir).toLowerCase() ===
        path.resolve(profile).toLowerCase(),
      `The app opened ${appDataDir} instead of the isolated profile ${profile}`,
    );

    // Real interaction: open the form, type a name and a path, submit.
    // The panel's accessible name is always `app_shortcut_form_title`, even for
    // a new shortcut, so the role alone identifies it.
    await page.getByRole("button", { name: "ADD", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Edit shortcut" });
    await dialog.waitFor({ state: "visible", timeout: 15000 });

    await dialog.getByPlaceholder("E.g. Calculator").fill(SHORTCUT_NAME);
    await dialog
      .getByPlaceholder("E.g. C:\\Program Files\\Microsoft VS Code\\Code.exe")
      .fill("C:\\Windows\\System32\\notepad.exe");
    await dialog.getByRole("button", { name: /Add shortcut/i }).click();
    await dialog.waitFor({ state: "hidden", timeout: 15000 });

    // The effect on disk, not only in the DOM.
    const stored = await waitFor(() => {
      const row = readConfig(profile).shortcutsList?.find(
        (item) => item.name === SHORTCUT_NAME,
      );
      return row ? { row } : null;
    }, "the shortcut to reach cyber-tray-config.json");
    assert(
      String(stored.row.path).toLowerCase().endsWith("notepad.exe"),
      `The stored path is ${stored.row.path}, expected notepad.exe`,
    );
    assert(stored.row.id, "The stored shortcut has no id");

    // The UI reflects the same row.
    await waitFor(
      () => page.locator(`[aria-label="${SHORTCUT_NAME}"]`).first().isVisible(),
      "the new tile to render on the shelf",
    );

    // Restart over the same profile: a tile now can only come from the file.
    await app.close();
    app = null;
    ({ app, page } = await launchApp(profile));
    await waitForShelf(page);
    const restored = await waitFor(
      () => page.locator(`[aria-label="${SHORTCUT_NAME}"]`).first().isVisible(),
      "the stored tile to render again after a restart",
    );
    assert(
      restored,
      "The shortcut should be restored from the config file after a restart",
    );

    const after = readConfig(profile).shortcutsList?.find(
      (item) => item.name === SHORTCUT_NAME,
    );
    assert(after, "The shortcut row must still exist after the restart");

    await checkMoreHelpMatrix(page);
    await checkHelpActions(app, page);
    await checkTrayHelpMatrix(app, page);
    await checkAuxiliarySurfaceRender(app, page);
    await checkAuxiliaryAccentMatrix(app, page);
    await checkAppearanceSurfaceRender(app, page, profile);

    console.log(
      "E2E PASS: isolated profile, real form input, config file row, tile restored after restart, Help tray + More matrix in six languages and three surfaces, auxiliary render matrix (tray, pin tip, watcher) in three surfaces and ten accents, appearance previews and gradients in three surfaces",
    );
  } catch (error) {
    await reportFailure(error);
    throw error;
  } finally {
    if (app) await app.close().catch(() => {});
    await removeProfile(profile);
  }
}

const keepAlive = setInterval(() => {}, 1000);
main()
  .catch(async (error) => {
    console.error("E2E FAIL:", error?.stack || error?.message || error);
    await reportFailure(error);
    process.exitCode = 1;
  })
  .finally(() => clearInterval(keepAlive));
