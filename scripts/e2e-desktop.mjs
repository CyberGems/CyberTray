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

/** Waits until the menu animation settles before comparing its geometry. */
async function waitForStableMenu(menu) {
  let previous = await readMenuMetrics(menu);
  for (let attempt = 0; attempt < 40; attempt += 1) {
    await delay(50);
    const current = await readMenuMetrics(menu);
    if (Math.abs(current.height - previous.height) <= 0.01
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

    console.log(
      "E2E PASS: isolated profile, real form input, config file row, tile restored after restart, Help tray + More matrix in six languages and three surfaces",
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
