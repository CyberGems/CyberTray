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
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const PROFILE_PREFIX = "cybertray-desktop-e2e-";
const CONFIG_FILE = "cyber-tray-config.json";
const keepProfile = process.argv.includes("--keep-profile");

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
  const app = await electron.launch({ args: [ROOT], env });
  const page = await app.firstWindow();
  await page.waitForLoadState("domcontentloaded");
  return { app, page };
}

/** The shelf is ready once the search field and the ADD control are up. */
async function waitForShelf(page) {
  await page
    .locator('input[placeholder="Search shortcuts..."]')
    .waitFor({ state: "visible", timeout: 30000 });
  await page
    .getByRole("button", { name: "ADD", exact: true })
    .waitFor({ state: "visible", timeout: 30000 });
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

    console.log(
      "E2E PASS: isolated profile, real form input, config file row, tile restored after restart",
    );
  } finally {
    if (app) await app.close().catch(() => {});
    await removeProfile(profile);
  }
}

const keepAlive = setInterval(() => {}, 1000);
main()
  .catch((error) => {
    console.error("E2E FAIL:", error?.stack || error?.message || error);
    process.exitCode = 1;
  })
  .finally(() => clearInterval(keepAlive));
