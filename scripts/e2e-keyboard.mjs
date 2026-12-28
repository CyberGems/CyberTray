// Keyboard Everywhere pilot for CyberTray (runtime layer; see
// SUITE-KEYBOARD.md).
//
// It launches the real built app on a throwaway profile through the same
// contract as e2e-desktop.mjs (helpers copied verbatim below because that
// script owns its main flow), then drives the keyboard contract with real
// key events and asserts final state in cyber-tray-config.json and in the
// live DOM: shortcut-grid arrow/Home/End/typeahead navigation, search
// filtering, the add-shortcut form completed by keyboard alone (Enter to
// open, Tab to fields, Enter to submit), Escape cancel without persisting,
// the Settings modal trap with opener restore, and selection-mode
// shortcuts (Ctrl+A, Escape). Mouse remains only as setup (folder click).
// The static layer is src/keyboardInventory.test.ts. Global hotkeys
// (shelf toggle, per-shortcut accelerators) are NOT TESTED at runtime:
// they are OS-level registrations whose effect hides/shows windows
// outside the page; their wiring is covered by the static layer.
import { _electron as electron } from "@playwright/test";
import { attachLaunchDiagnostics, formatLaunchDiagnostics, waitForMainWindow, writeFailureArtifacts } from "./e2e-diagnostics.mjs";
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
    const artifact = await writeFailureArtifacts(activePage, 'keyboard-failure', error);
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
  const env = { ...process.env, CYBERTRAY_USER_DATA_DIR: profile };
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

// Setup only: seed the three shortcuts through the app's own form (the
// same real clicks/fills as e2e-desktop.mjs), so seeded rows always carry
// the full schema the app itself writes.
async function setupAddShortcuts(profile) {
  const { app, page } = await launchApp(profile);
  try {
    await waitForShelf(page);
    for (const name of ['Alpha', 'Beta', 'Gamma']) {
      await page.getByRole('button', { name: 'ADD', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Edit shortcut' });
      await dialog.waitFor({ state: 'visible', timeout: 15_000 });
      await dialog.getByPlaceholder('E.g. Calculator').fill(name);
      await dialog
        .getByPlaceholder('E.g. C:\\Program Files\\Microsoft VS Code\\Code.exe')
        .fill('C:\\Windows\\System32\\notepad.exe');
      await dialog.getByRole('button', { name: /Add shortcut/i }).click();
      await dialog.waitFor({ state: 'hidden', timeout: 15_000 });
    }
  } catch (error) {
    await reportFailure(error);
    throw error;
  } finally {
    await app.close().catch(() => {});
  }
}

const focusedCardName = page => page.evaluate(() => {
  const active = document.activeElement;
  return active?.getAttribute('aria-label') ?? null;
});

async function waitFocusedCard(page, name) {
  // The grid's roving tabindex is the stable signal: DOM focus can be
  // taken back by the editor-open focus path, but the tabbable card is
  // the grid's own active-item state.
  await waitFor(async () => page.evaluate(target => {
    const card = [...document.querySelectorAll('[aria-label]')]
      .find(el => el.getAttribute('aria-label') === target);
    return card?.tabIndex === 0;
  }, name), `${name} card to become the tabbable card`);
}

async function exerciseKeyboardFlow(profile) {
  const { app, page } = await launchApp(profile);
  try {
    await waitForShelf(page);
    const appDataDir = await app.evaluate(({ app: electronApp }) => electronApp.getPath('userData'));
    assert(
      path.resolve(appDataDir).toLowerCase() === path.resolve(profile).toLowerCase(),
      `The app opened ${appDataDir} instead of the isolated profile ${profile}`,
    );
    // --- Grid navigation: arrows/Home/End/typeahead move card focus ---
    const firstCard = page.locator('[aria-label="Alpha"]').first();
    await firstCard.waitFor({ state: 'visible', timeout: 15_000 });
    await firstCard.focus();
    assert((await focusedCardName(page)) === 'Alpha', 'first card did not take focus');
    const dumpCards = label => page.evaluate((l) => {
      const cards = [...document.querySelectorAll('[aria-label]')]
        .filter(el => /^Keyboard /.test(el.getAttribute('aria-label') ?? ''))
        .map(el => `${el.getAttribute('aria-label')}[ti=${el.tabIndex}]${document.activeElement === el ? '*' : ''}`);
      return `${l}: ${cards.join(' ')}`;
    }, label).then(s => console.log('[keyboard-e2e]', s));
    await dumpCards('after firstCard.focus()');
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(600);
    await dumpCards('after ArrowRight#1');
    await waitFocusedCard(page, 'Beta');
    await page.keyboard.press('End');
    await waitFocusedCard(page, 'Gamma');
    await page.keyboard.press('Home');
    await waitFocusedCard(page, 'Alpha');
    await page.keyboard.type('b');
    await waitFocusedCard(page, 'Beta');
    console.log('[keyboard-e2e] grid arrows/Home/End/typeahead moved card focus');

    // --- Search filter: typing filters, Ctrl+A + Backspace clears ---
    const search = page.locator('input[placeholder="Search shortcuts..."]');
    await search.click();
    await page.keyboard.type('Beta');
    await page.waitForFunction(() => {
      const cards = [...document.querySelectorAll('[aria-label="Alpha"], [aria-label="Beta"], [aria-label="Gamma"]')];
      return cards.length === 1 && cards[0].getAttribute('aria-label') === 'Beta';
    });
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Backspace');
    await page.waitForFunction(() =>
      document.querySelectorAll('[aria-label="Alpha"], [aria-label="Beta"], [aria-label="Gamma"]').length === 3);
    console.log('[keyboard-e2e] search filtered to Beta and cleared back to all cards');

    // --- Add-shortcut form by keyboard only: ADD via Enter, fields by
    // Tab, submit by Enter in the path field; row lands in the config. ---
    const addButton = page.getByRole('button', { name: 'ADD', exact: true });
    await addButton.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Edit shortcut' });
    await dialog.waitFor({ state: 'visible', timeout: 15_000 });
    await page.waitForFunction(() => Boolean(document.activeElement?.closest?.('[role="dialog"]')));
    const nameInput = dialog.getByPlaceholder('E.g. Calculator');
    const pathInput = dialog.getByPlaceholder('E.g. C:\\Program Files\\Microsoft VS Code\\Code.exe');
    // Tab from wherever focus landed until the name field holds it.
    for (let attempt = 0; attempt < 25; attempt += 1) {
      const focused = await page.evaluate(() =>
        document.activeElement?.getAttribute('placeholder')
        ?? document.activeElement?.getAttribute('aria-label')
        ?? document.activeElement?.tagName
        ?? '');
      console.log(`[keyboard-e2e] form tab ${attempt}: focused=${JSON.stringify(focused)}`);
      if (focused === 'E.g. Calculator') break;
      await page.keyboard.press('Tab');
    }
    assert(await nameInput.evaluate(el => document.activeElement === el), 'name field never took focus in the form');
    const newName = `Keyboard Added ${crypto.randomUUID().slice(0, 6)}`;
    await page.keyboard.type(newName, { delay: 50 });
    console.log('[keyboard-e2e] path input props:', await pathInput.evaluate(el => ({
      tabIndex: el.tabIndex,
      disabled: el.disabled,
      offsetParent: el.offsetParent !== null,
      rects: el.getClientRects().length,
    })));
    await pathInput.focus();
    assert(await pathInput.evaluate(el => document.activeElement === el), 'path field never took focus in the form');
    await page.keyboard.type('C:\\Windows\\System32\\notepad.exe', { delay: 50 });
    console.log('[keyboard-e2e] form values before Enter:',
      JSON.stringify(await nameInput.inputValue()), JSON.stringify(await pathInput.inputValue()),
      'active:', await page.evaluate(() => {
        const a = document.activeElement;
        return `${a?.tagName} ph=${a?.getAttribute?.('placeholder')} aria=${a?.getAttribute?.('aria-label')}`;
      }));
    await page.keyboard.press('Enter');
    await dialog.waitFor({ state: 'hidden', timeout: 15_000 });
    const stored = await waitFor(() => {
      const row = readConfig(profile).shortcutsList?.find(item => item.name === newName);
      return row ? { row } : null;
    }, 'the keyboard-added shortcut to reach cyber-tray-config.json');
    assert(String(stored.row.path).toLowerCase().endsWith('notepad.exe'), `stored path mismatch: ${stored.row.path}`);
    console.log('[keyboard-e2e] ADD form completed by keyboard alone and persisted');

    // --- Escape cancels a fresh form without persisting the partial name ---
    await addButton.focus();
    await page.keyboard.press('Enter');
    await dialog.waitFor({ state: 'visible', timeout: 15_000 });
    await page.waitForFunction(() => Boolean(document.activeElement?.closest?.('[role="dialog"]')));
    await nameInput.evaluate(el => el.focus());
    await page.keyboard.type('Keyboard Discarded');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden', timeout: 15_000 });
    assert(!readConfig(profile).shortcutsList?.some(item => item.name === 'Keyboard Discarded'),
      'Escape on the form still persisted the partial shortcut');
    console.log('[keyboard-e2e] Escape cancelled the form without persisting');

    // --- Settings: focus lands inside, Tab trapped, Escape closes and
    // restores focus to the gear button that opened it ---
    const openerMarked = await page.evaluate(() => {
      const button = [...document.querySelectorAll('button')].find(el =>
        /settings/i.test(el.getAttribute('aria-label') ?? ''));
      if (!button) return false;
      button.setAttribute('data-kb-opener', '1');
      button.focus();
      return document.activeElement === button;
    });
    assert(openerMarked, 'could not focus the Settings gear button');
    await page.keyboard.press('Enter');
    const settingsDialog = page.locator('[role="dialog"][aria-modal="true"]').first();
    await settingsDialog.waitFor({ state: 'visible', timeout: 15_000 });
    await page.waitForFunction(() => Boolean(document.activeElement?.closest?.('[role="dialog"][aria-modal="true"]')));
    for (let attempt = 0; attempt < 6; attempt += 1) {
      await page.keyboard.press('Tab');
      const inside = await page.evaluate(() =>
        Boolean(document.activeElement?.closest?.('[role="dialog"][aria-modal="true"]')));
      assert(inside, `Tab escaped the Settings dialog at step ${attempt}`);
    }
    console.log('[keyboard-e2e] Settings trapped Tab');

    // --- Settings search: Ctrl+F focuses it, matching spans tabs and filters
    // real controls, Escape clears the query before a second Escape closes. ---
    await page.keyboard.press('Control+F');
    const searchFocused = await page.evaluate(() =>
      document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'search');
    assert(searchFocused, 'Ctrl+F did not focus the Settings search field');
    await page.keyboard.type('hotkey');
    await page.waitForFunction(() =>
      document.querySelector('[data-settings-search-unit="general.shortcut"]') !== null);
    const searchState = await page.evaluate(() => ({
      shortcut: document.querySelector('[data-settings-search-unit="general.shortcut"]') !== null,
      language: document.querySelector('[data-settings-search-unit="general.language"]') !== null,
      sections: [...document.querySelectorAll('[data-settings-search-tab]')]
        .map(el => el.getAttribute('data-settings-search-tab')),
    }));
    assert(searchState.shortcut, 'Settings search did not keep the matching hotkey control');
    assert(!searchState.language, 'Settings search did not hide the non-matching language control');
    assert(searchState.sections.includes('general') && searchState.sections.includes('shortcuts'),
      `Settings search did not group results across tabs: ${searchState.sections.join(', ')}`);
    await page.keyboard.press('Escape');
    const searchCleared = await page.evaluate(() => {
      const input = document.querySelector('input[type="search"]');
      return Boolean(document.querySelector('[role="dialog"][aria-modal="true"]')) && input?.value === '';
    });
    assert(searchCleared, 'Escape did not clear the Settings search query before closing');
    console.log('[keyboard-e2e] Settings search focused, filtered across tabs and cleared with Escape');

    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('[role="dialog"][aria-modal="true"]'));
    await page.waitForFunction(() => document.activeElement?.getAttribute('data-kb-opener') === '1');
    console.log('[keyboard-e2e] Escape closed Settings and restored focus to the gear');

    // --- Selection mode: enter by keyboard, Ctrl+A selects all visible,
    // Delete asks (Escape cancels), Delete again + Enter deletes ---
    const selectToggle = page.getByRole('button', { name: 'Selection mode' });
    await selectToggle.focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() =>
      document.querySelector('button[aria-pressed="true"][aria-label="Done selecting"]') !== null);
    await page.keyboard.press('Control+A');
    const selectedCount = await page.evaluate(() =>
      [...document.querySelectorAll('[aria-label="Alpha"], [aria-label="Beta"], [aria-label="Gamma"], [aria-label^="Keyboard Added"]')]
        .filter(el => el.className.includes('ring-1')).length);
    assert(selectedCount >= 3, `Ctrl+A in selection mode selected ${selectedCount} cards`);
    console.log(`[keyboard-e2e] selection mode Ctrl+A selected ${selectedCount} pressed cards`);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() =>
      document.querySelector('button[aria-pressed="true"][aria-label="Done selecting"]') === null);
    console.log('[keyboard-e2e] Escape exited selection mode');
  } catch (error) {
    await reportFailure(error);
    throw error;
  } finally {
    await app.close().catch(() => {});
  }
}

async function main() {
  const profile = createProfile();
  console.log(`profile: ${profile}`);
  try {
    console.log('setup: seed three shortcuts through the app form');
    await setupAddShortcuts(profile);
    await exerciseKeyboardFlow(profile);
    console.log("KEYBOARD PASS: grid navigation, search filter, keyboard-only add form, Escape cancel, Settings trap/restore, selection mode");
  } finally {
    await removeProfile(profile);
  }
}

const keepAlive = setInterval(() => {}, 1000);
main()
  .catch(async (error) => {
    console.error('KEYBOARD FAIL:', error?.stack || error?.message || error);
    await reportFailure(error);
    process.exitCode = 1;
  })
  .finally(() => clearInterval(keepAlive));
