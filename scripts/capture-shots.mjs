import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { _electron as electron } from '@playwright/test';

const SUPPORTED_LANGS = ['en', 'es', 'de', 'fr', 'it', 'pt'];
const LANG_LABELS = {
  en: 'English',
  es: 'Español',
  de: 'Deutsch',
  fr: 'Français',
  it: 'Italiano',
  pt: 'Português (Brasil)',
};
const THEMES = ['cyan', 'purple', 'amber', 'crimson', 'emerald'];

/**
 * Website gallery composition (SUITE-CAPTURES + the _Website screenshots log):
 * the main window is captured maximized at 1536x835 DIP and the tray menu
 * keeps the app's own geometry with the flyout open; both publish as lossless
 * WebP at fixed gallery dimensions (1920x1043 and 954x773). `--seed` fills a
 * throwaway profile with CyberGems-branded sample data so the shelf is rich,
 * then captures the dark and Light main shots plus both tray menus per
 * language; `--webp <dir>` also writes the published WebP set into that
 * directory. The default gallery mode seeds the
 * same profile after the onboarding capture, so theme shots show a rich shelf
 * instead of an empty placeholder state. `--wiki` captures the wiki context set
 * per language: folder contents, corner hotspots, the Appearance panel in Light
 * and the tray flyout.
 */
const WEBSITE_MAIN_SIZE = { width: 1536, height: 835 };
/** Published gallery dimensions; the PNGs are resized to these exactly.
 * The tray pair uses the app's own window geometry with the flyout open
 * (763x618 DIP), published at 1.25x on a 125% capture machine. */
export const WEBSITE_PUBLISH = {
  'main': { width: 1920, height: 1043 },
  'tray-menu': { width: 954, height: 773 },
};

/** Tray "recent shortcuts" feed the flyout; the app stores them via IPC. */
const WEBSITE_RECENTS = [
  { name: 'Visual Studio Code', path: 'C:\\Program Files\\Microsoft VS Code\\Code.exe' },
  { name: 'File Explorer', path: 'C:\\Windows\\explorer.exe' },
  { name: 'Chrome', path: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' },
  { name: 'Windows Terminal', path: 'C:\\Program Files\\WindowsApps\\Microsoft.WindowsTerminal_8wekyb3d8bbwe\\WindowsTerminal.exe' },
  { name: 'Steam', path: 'C:\\Program Files (x86)\\Steam\\steam.exe' },
  { name: 'Notes', path: 'C:\\Program Files\\CyberGems\\CyberNotes\\CyberNotes.exe' },
];

/** Monogram tiles for the recents, in WEBSITE_RECENTS order. */
const WEBSITE_RECENT_TILES = [
  { color: '#38bdf8', mono: 'VS' },
  { color: '#fbbf24', mono: 'FE' },
  { color: '#34d399', mono: 'CH' },
  { color: '#a78bfa', mono: 'WT' },
  { color: '#94a3b8', mono: 'ST' },
  { color: '#fb7185', mono: 'NO' },
];

/** The app's own dark canvas (BootLoader background); the tray window is
 * transparent in daily use, so tray captures composite over this color. */
const WEBSITE_CANVAS_COLOR = '#070b13';
/** Light-surface counterpart for the transparent tray window, so a Light menu
 * is not composited over the dark canvas. */
const WEBSITE_CANVAS_COLOR_LIGHT = '#eef1f6';

/** Folder names and tile labels follow the capture language, per SUITE-CAPTURES. */
function websiteSampleData(lang) {
  const es = lang === 'es';
  const categoriesList = [
    { id: 'cat_dev', name: es ? 'Desarrollo' : 'Development', color: '#60a5fa', order: 0 },
    { id: 'cat_util', name: es ? 'Utilidades' : 'Utilities', color: '#34d399', order: 1 },
    { id: 'cat_design', name: es ? 'Diseño' : 'Design', color: '#f472b6', order: 2 },
    { id: 'cat_cg', name: 'CyberGems', color: '#fbbf24', order: 3 },
  ];
  const tiles = [
    // [label, target, folder id, launch count, favorite]
    ['CyberTray', 'C:\\Program Files\\CyberGems\\CyberTray\\CyberTray.exe', 'cat_util', 64, true, '#22d3ee', 'CT'],
    ['CyberClock', 'C:\\Program Files\\CyberGems\\CyberClock\\CyberClock.exe', 'cat_util', 24, false, '#38bdf8', 'CK'],
    ['CyberFeeds', 'C:\\Program Files\\CyberGems\\CyberFeeds\\CyberFeeds.exe', 'cat_util', 18, false, '#fb7185', 'CF'],
    ['CyberNotes', 'C:\\Program Files\\CyberGems\\CyberNotes\\CyberNotes.exe', 'cat_dev', 41, true, '#a78bfa', 'CN'],
    ['CyberPaste', 'C:\\Program Files\\CyberGems\\CyberPaste\\CyberPaste.exe', 'cat_util', 35, false, '#34d399', 'CP'],
    ['CyberSnap', 'C:\\Program Files\\CyberGems\\CyberSnap\\CyberSnap.exe', 'cat_util', 31, false, '#f472b6', 'CS'],
    ['CyberViewer', 'C:\\Program Files\\CyberGems\\CyberViewer\\CyberViewer.exe', 'cat_design', 22, false, '#60a5fa', 'CV'],
    ['CyberWall', 'C:\\Program Files\\CyberGems\\CyberWall\\CyberWall.exe', 'cat_dev', 53, true, '#fbbf24', 'CW'],
    ['CyberGems Portal', 'https://cybergems.org', 'cat_cg', 26, false, '#c084fc', 'GP'],
    ['CyberGems Roadmap', 'C:\\Program Files\\CyberGems\\Docs\\Roadmap.pdf', 'cat_cg', 15, true, '#facc15', 'GR'],
    [es ? 'Panel de telemetría' : 'Telemetry Dashboard', 'https://metrics.cybergems.org', 'cat_dev', 14, false, '#818cf8', es ? 'PT' : 'TD'],
    ['Terminal', 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', 'cat_dev', 49, false, '#94a3b8', 'TS'],
  ];
  const shortcutsList = tiles.map(([name, target, category, usageCount, isFavorite], index) => ({
    id: `sc_${String(index + 1).padStart(2, '0')}`,
    name,
    path: target,
    category,
    usageCount,
    ...(isFavorite ? { isFavorite: true } : {}),
  }));
  return { categoriesList, shortcutsList, tiles };
}

/** Monogram tile SVG: colored rounded square with the label's initials. */
function tileIconSvg(color, mono) {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">`
    + `<rect x="4" y="4" width="120" height="120" rx="28" fill="${color}"/>`
    + `<text x="64" y="68" font-family="Segoe UI, Arial, sans-serif" font-size="50" font-weight="700" fill="#0b1220" text-anchor="middle">${mono}</text>`
    + `</svg>`,
    'utf-8',
  );
}

/** Rasterizes a monogram tile icon; real PNG files the app loads via iconPath. */
async function writeTileIcons(dataDir, tiles) {
  const sharp = (await import('sharp')).default;
  const iconsDir = path.join(dataDir, 'icons');
  fs.mkdirSync(iconsDir, { recursive: true });
  const paths = [];
  for (const [, , , , , color, mono] of tiles) {
    const file = path.join(iconsDir, `tile-${mono.toLowerCase()}.png`);
    await sharp(tileIconSvg(color, mono)).png().toFile(file);
    paths.push(file);
  }
  return paths;
}

/** Recents carry their icon as a data URL, which loadRecentIcon accepts. */
async function recentIconDataUrls() {
  const sharp = (await import('sharp')).default;
  const urls = [];
  for (const { color, mono } of WEBSITE_RECENT_TILES) {
    const buffer = await sharp(tileIconSvg(color, mono)).png().toBuffer();
    urls.push(`data:image/png;base64,${buffer.toString('base64')}`);
  }
  return urls;
}

/** Writes the config file the app itself loads at boot (userData/cyber-tray-config.json). */
async function writeWebsiteSeedConfig(dataDir, lang) {
  const { categoriesList, shortcutsList, tiles } = websiteSampleData(lang);
  const iconPaths = await writeTileIcons(dataDir, tiles);
  const config = {
    __rev: 1,
    language: lang,
    onboardingDone: true,
    categoriesList,
    shortcutsList: shortcutsList.map((shortcut, index) => ({ ...shortcut, iconPath: iconPaths[index] })),
  };
  fs.writeFileSync(path.join(dataDir, 'cyber-tray-config.json'), JSON.stringify(config, null, 2), 'utf-8');
  return { recentIcons: await recentIconDataUrls() };
}

/** Moves the real cursor; the tray placement anchors on the cursor when no
 * tray bounds arrive, which is how captures pick the standard orientation. */
function moveCursor(point) {
  execFileSync('powershell.exe', [
    '-NoProfile',
    '-Command',
    `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(${point.x}, ${point.y})`,
  ]);
}

async function waitForTrayWindow(app, timeoutMs = 8000, notThis = null) {
  const started = Date.now();
  for (;;) {
    // A previous tray scene destroys its window on the next open, so a closed
    // page can still be listed for a moment; only a live page that is not the
    // one we already captured from is usable.
    const win = app.windows().find((w) => w !== notThis && !w.isClosed() && w.url().includes('tray-menu'));
    if (win) return win;
    if (Date.now() - started > timeoutMs) throw new Error('Tray menu window never appeared.');
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** Publishes the WebP pair at the gallery dimensions; sharp is a devDependency. */
async function exportWebsiteWebp(outDir, webpOut, lang) {
  const sharp = (await import('sharp')).default;
  fs.mkdirSync(webpOut, { recursive: true });
  for (const [src, dst, view] of [
    [`main-${lang}.png`, `main-${lang}.webp`, 'main'],
    [`main-light-${lang}.png`, `main-light-${lang}.webp`, 'main'],
    [`tray-menu-${lang}.png`, `tray-menu-${lang}.webp`, 'tray-menu'],
    [`tray-menu-light-${lang}.png`, `tray-menu-light-${lang}.webp`, 'tray-menu'],
  ]) {
    const inPath = path.join(outDir, src);
    const outPath = path.join(webpOut, dst);
    const { width, height } = WEBSITE_PUBLISH[view];
    let image = sharp(inPath);
    const meta = await image.metadata();
    // 125% capture machines already produce the publish size in physical pixels.
    if (meta.width !== width || meta.height !== height) image = image.resize(width, height, { kernel: 'lanczos3' });
    await image.webp({ lossless: true, effort: 6 }).toFile(outPath);
    const stat = fs.statSync(outPath);
    console.log(`WebP ${dst} (${width}x${height}, ${Math.round(stat.size / 1024)} KB)`);
  }
}

/**
 * Tray menu scene shared by the website and wiki modes: seed recents, open
 * the menu through the capture hook, wait for the show handshake, paint the
 * app's dark canvas and open the recents flyout.
 */
async function captureTrayMenuScene(app, page, seed, lang, outDir, manifest, filename, view, canvas = WEBSITE_CANVAS_COLOR, previousTrayPage = null) {
  await page.evaluate(
    (items) => window.electronAPI.setTrayRecents(items),
    WEBSITE_RECENTS.map((item, index) => ({ ...item, iconPath: seed.recentIcons[index] })),
  );
  await page.waitForTimeout(400);
  // SUITE-CAPTURES fixes the tray orientation: card on the left, flyout on
  // its right, toward the chevrons. The placement picks the side from the
  // anchor and the Windows tray sits in the right half, so anchor the menu
  // with the real cursor parked in the left half, then restore it.
  const work = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().workArea);
  const savedCursor = await app.evaluate(({ screen }) => screen.getCursorScreenPoint());
  moveCursor({ x: work.x + Math.round(work.width * 0.25), y: work.y + Math.round(work.height * 0.45) });
  await app.evaluate(() => globalThis.__cybertrayShots?.showTrayMenu());
  const trayPage = await waitForTrayWindow(app, 8000, previousTrayPage);
  await trayPage.waitForLoadState('domcontentloaded');
  // The stage leaves is-offscreen only on the tray-menu-show event; if that
  // event raced the renderer load the menu stays hidden, so push reveal
  // again (the ready handshake's own call) until window and stage agree.
  for (let attempt = 0; attempt < 8; attempt++) {
    const ready = await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((w) => {
        if (w.isDestroyed()) return false;
        return w.webContents.getURL().includes('tray-menu');
      });
      if (!win || !win.isVisible()) return false;
      return !win.webContents.isDestroyed();
    });
    const released = await trayPage
      .evaluate(() => !document.querySelector('#stage')?.classList.contains('is-offscreen'))
      .catch(() => false);
    if (ready && released) break;
    await new Promise((r) => setTimeout(r, 500));
    await app.evaluate(() => globalThis.__cybertrayShots?.revealTrayMenu());
  }
  await trayPage.waitForSelector('#stage:not(.is-offscreen)', { state: 'visible', timeout: 10000 });
  await trayPage.waitForFunction(
    () => (document.querySelector('#head')?.textContent || '').trim().length > 0,
    undefined,
    { timeout: 10000 },
  );
  // Content assertion: the header documents the build actually captured.
  const headVersion = await trayPage.evaluate(
    (v) => (document.querySelector('#head')?.textContent || '').includes(v),
    `v${pkgVersion}`,
  );
  if (!headVersion) throw new Error(`Capture assertion failed: tray header does not show v${pkgVersion}.`);
  const flyoutSide = await trayPage.evaluate(() => document.querySelector('#stage')?.dataset.flyoutSide);
  if (flyoutSide !== 'right') {
    throw new Error(`Capture assertion failed: tray flyout side is "${flyoutSide}"; SUITE-CAPTURES fixes card-left / flyout-right.`);
  }
  try {
    // Open the recents flyout like a user hovering the trigger row; the window
    // keeps the app's own geometry (card + flyout), no resize: the ready
    // handler would snap it back and the tight crop beats empty canvas.
    await trayPage.hover('[data-flyout-trigger="recents"]');
    await trayPage.waitForSelector('#flyoutRecents:not([aria-hidden="true"])', { state: 'visible', timeout: 5000 });
    await trayPage.waitForTimeout(450);
    // The tray window is transparent and setBackgroundColor is ignored on
    // transparent windows, so a raw screenshot lets the desktop shine through.
    // Capture with alpha and composite over the app's own canvas token.
    const alphaPath = path.join(outDir, `.tray-alpha-${lang}.png`);
    await trayPage.screenshot({ path: alphaPath, omitBackground: true });
    const sharp = (await import('sharp')).default;
    const finalPath = path.join(outDir, filename);
    await sharp(alphaPath).flatten({ background: canvas }).png().toFile(finalPath);
    fs.rmSync(alphaPath, { force: true });
    const stat = fs.statSync(finalPath);
    manifest.push({ file: filename, lang, view, bytes: stat.size });
    console.log(`Captured ${filename} (${Math.round(stat.size / 1024)} KB)`);
  } finally {
    moveCursor(savedCursor);
  }
  return trayPage;
}

/**
 * Switches the live surface through the renderer's own config API and waits for
 * the root element to report it, so a silently ignored change cannot publish a
 * dark file under a Light name.
 */
async function applyLiveSurface(page, surface) {
  await page.evaluate(async (value) => {
    await window.electronAPI.saveConfig({ surfaceTheme: value });
  }, surface);
  await page.waitForFunction(
    (value) => document.querySelector('[data-surface]')?.getAttribute('data-surface') === value,
    surface,
    { timeout: 8000 },
  );
  await page.waitForTimeout(400);
}

async function captureWebsiteLang(lang, opts, outDir, manifest, webpOut) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), `cybertray-site-${lang}-`));
  const seed = await writeWebsiteSeedConfig(dataDir, lang);
  let app;

  try {
    const env = { ...process.env, CYBERTRAY_USER_DATA_DIR: dataDir, CYBERTRAY_SHOTS_HOOK: '1' };
    delete env.ELECTRON_RUN_AS_NODE;

    app = await electron.launch({
      args: [path.resolve(import.meta.dirname, '..')],
      env,
    });

    const page = await waitForMainWindow(app);
    // A seeded profile skips the wizard; guard in case the flag ever moves.
    const onboarding = page.locator('[role="dialog"]').first();
    if (await onboarding.isVisible().catch(() => false)) {
      await onboarding.locator('button[aria-label]').first().click();
      await onboarding.waitFor({ state: 'hidden' });
    }
    await app.evaluate(() => globalThis.__cybertrayShots?.showShelf());
    await configureBounds(app, WEBSITE_MAIN_SIZE.width, WEBSITE_MAIN_SIZE.height);

    // The boot overlay covers the shelf until the renderer finishes loading;
    // wait for it to unmount plus one settled frame before capturing.
    await page.waitForSelector('div[class*="z-[100]"]', { state: 'detached', timeout: 20000 }).catch(() => {});
    await page.locator('input').first().waitFor({ state: 'visible', timeout: 10000 });

    await capture(page, outDir, `main-${lang}.png`, { lang, view: 'website-main' }, manifest);

    // Light twin of the hero: the app page lists both, so it carries the same
    // seeded shelf with the Light surface and the Light artwork preset.
    await applyLiveSurface(page, 'light');
    await capture(page, outDir, `main-light-${lang}.png`, { lang, view: 'website-main-light' }, manifest);
    await applyLiveSurface(page, 'default');

    const darkTrayPage = await captureTrayMenuScene(app, page, seed, lang, outDir, manifest, `tray-menu-${lang}.png`, 'website-tray-menu');

    // The tray menu follows the surface too, so the gallery carries its Light
    // twin as well, composited over the Light canvas instead of the dark one.
    await applyLiveSurface(page, 'light');
    await captureTrayMenuScene(
      app, page, seed, lang, outDir, manifest,
      `tray-menu-light-${lang}.png`, 'website-tray-menu', WEBSITE_CANVAS_COLOR_LIGHT, darkTrayPage,
    );
    await applyLiveSurface(page, 'default');

    if (webpOut) await exportWebsiteWebp(outDir, webpOut, lang);
  } finally {
    if (app) await app.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

/**
 * Wiki context captures (SUITE-CAPTURES "ilustración documental"): one set
 * per language showing folder contents, the corner hotspots section, the
 * Appearance panel in Light and the tray menu with its recents flyout, all
 * from the seeded profile.
 */
async function captureWikiLang(lang, opts, outDir, manifest) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), `cybertray-wiki-${lang}-`));
  const seed = await writeWebsiteSeedConfig(dataDir, lang);
  let app;

  try {
    const env = { ...process.env, CYBERTRAY_USER_DATA_DIR: dataDir, CYBERTRAY_SHOTS_HOOK: '1' };
    delete env.ELECTRON_RUN_AS_NODE;

    app = await electron.launch({
      args: [path.resolve(import.meta.dirname, '..')],
      env,
    });

    const page = await waitForMainWindow(app);
    const onboarding = page.locator('[role="dialog"]').first();
    if (await onboarding.isVisible().catch(() => false)) {
      await onboarding.locator('button[aria-label]').first().click();
      await onboarding.waitFor({ state: 'hidden' });
    }
    await app.evaluate(() => globalThis.__cybertrayShots?.showShelf());
    await configureBounds(app, 1280, 800);
    await page.waitForSelector('div[class*="z-[100]"]', { state: 'detached', timeout: 20000 }).catch(() => {});
    await page.locator('input').first().waitFor({ state: 'visible', timeout: 10000 });

    // 1. Folder contents: open a seeded folder from the sidebar.
    const folderName = lang === 'es' ? 'Desarrollo' : 'Development';
    await page.locator('aside div.group', { hasText: folderName }).first().click();
    await page.waitForTimeout(350);
    // The label and the folder segments are separate spans; assert that some
    // compact container shows both, so the check covers the opened folder and
    // not just the label regardless of the row's internal structure.
    const crumbOk = await page.evaluate(
      ({ folder, es }) => {
        const re = es ? /contenido de la carpeta:/i : /folder contents:/i;
        return [...document.querySelectorAll('div,header,span')].some((e) => {
          const t = e.textContent || '';
          return t.length < 120 && re.test(t) && t.toLowerCase().includes(folder.toLowerCase());
        });
      },
      { folder: folderName, es: lang === 'es' },
    );
    if (!crumbOk) {
      throw new Error(`Capture assertion failed: the breadcrumb does not show the opened folder ${folderName}.`);
    }
    await capture(page, outDir, `wiki-shelf-folders-${lang}.png`, { lang, view: 'wiki-folders' }, manifest);

    // 2. Corner hotspots section inside Settings (General tab).
    const settingsBtn = page.locator('button[aria-expanded]:has(svg.lucide-settings)').first();
    if ((await settingsBtn.getAttribute('aria-expanded')) !== 'true') await settingsBtn.click();
    const hotspotsTitle = lang === 'es' ? 'HOTSPOTS DE ESQUINA' : 'CORNER HOTSPOTS';
    const hotspotsHeading = page.getByText(hotspotsTitle, { exact: true }).first();
    await assertContent(page, hotspotsHeading, hotspotsTitle);
    await hotspotsHeading.scrollIntoViewIfNeeded();
    await page.waitForTimeout(350);
    await capture(page, outDir, `wiki-hotspots-${lang}.png`, { lang, view: 'wiki-hotspots' }, manifest);

    // 3. Appearance in Light: the surface switch plus the four Light variants of
    //    the built-in artwork, which no other scene shows. The surface goes back
    //    to the default afterwards so the tray scene keeps its dark canvas.
    await page.getByRole('tab', { name: lang === 'es' ? 'APARIENCIA' : 'APPEARANCE' }).first().click();
    await page.waitForTimeout(300);
    const surfaceGroup = page
      .getByRole('group', { name: lang === 'es' ? 'TEMA DE SUPERFICIE' : 'SURFACE THEME' })
      .first();
    const setSurface = async (label, expected) => {
      await surfaceGroup.getByRole('button', { name: label, exact: true }).click();
      await page.waitForTimeout(250);
      const applied = await page.evaluate(
        (value) => document.querySelector('[data-surface]')?.getAttribute('data-surface') === value,
        expected,
      );
      if (!applied) throw new Error(`Capture assertion failed: the surface did not switch to ${expected}.`);
    };
    await setSurface(lang === 'es' ? 'Claro' : 'Light', 'light');
    await page
      .getByRole('button', { name: lang === 'es' ? 'Imagen' : 'Image', exact: true })
      .first()
      .click();
    await page.locator('button[data-preset]').first().waitFor({ state: 'visible', timeout: 10000 });
    const lightArtwork = await page.evaluate(() => {
      const thumbs = [...document.querySelectorAll('button[data-preset] img')];
      return thumbs.length >= 4 && thumbs.every((img) => (img.getAttribute('src') || '').includes('light_'));
    });
    if (!lightArtwork) {
      throw new Error('Capture assertion failed: the preset grid is not showing the Light artwork.');
    }
    await page
      .getByText(lang === 'es' ? 'IMÁGENES DE FONDO' : 'BACKGROUND IMAGES', { exact: true })
      .first()
      .scrollIntoViewIfNeeded();
    await page.waitForTimeout(350);
    await capture(page, outDir, `wiki-appearance-light-${lang}.png`, { lang, view: 'wiki-appearance' }, manifest);
    await setSurface(lang === 'es' ? 'Predeterminado' : 'Default', 'default');

    await page.keyboard.press('Escape');
    await page.locator('button[aria-selected="true"]').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(300);

    // 3. Tray menu with the recents flyout open.
    await captureTrayMenuScene(app, page, seed, lang, outDir, manifest, `wiki-tray-flyout-${lang}.png`, 'wiki-tray-flyout');
  } finally {
    if (app) await app.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

function parseArgs(argv) {
  const opts = {
    out: 'test-results/shots',
    langs: ['en', 'es'],
    themes: ['cyan', 'purple', 'emerald'],
    seed: false,
    wiki: false,
    webp: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--out' && argv[i + 1]) opts.out = argv[++i];
    else if (arg === '--seed') opts.seed = true;
    else if (arg === '--wiki') opts.wiki = true;
    else if (arg === '--webp' && argv[i + 1]) opts.webp = argv[++i];
    else if (arg === '--langs' && argv[i + 1]) {
      opts.langs = argv[++i]
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter((s) => SUPPORTED_LANGS.includes(s));
    } else if (arg === '--themes' && argv[i + 1]) {
      opts.themes = argv[++i]
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter((s) => THEMES.includes(s));
    }
  }
  if (!opts.langs.length) throw new Error(`No valid languages specified. Supported: ${SUPPORTED_LANGS.join(', ')}`);
  if (!opts.themes.length) throw new Error(`No valid themes specified. Supported: ${THEMES.join(', ')}`);
  return opts;
}

async function waitForMainWindow(app) {
  for (let attempt = 0; attempt < 100; attempt++) {
    for (const win of app.windows()) {
      const url = win.url();
      if (url.endsWith('/index.html') && !url.includes('tray-menu')) {
        await win.waitForLoadState('domcontentloaded');
        return win;
      }
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  const page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  return page;
}

async function configureBounds(app, width = 1280, height = 800) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const ready = await app.evaluate(({ BrowserWindow }, dims) => {
      const win = BrowserWindow.getAllWindows().find((w) => {
        if (w.isDestroyed()) return false;
        const url = w.webContents.getURL();
        return url.endsWith('/index.html') && !url.includes('tray-menu');
      });
      if (!win || !win.isVisible()) return false;
      win.setResizable(true);
      win.setSize(dims.width, dims.height);
      win.center();
      return true;
    }, { width, height });
    if (ready) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('CyberTray main window did not become visible in time.');
}

const pkgVersion = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'package.json'), 'utf-8')).version;

/** Refuses to publish pixels whose content does not match the running app. */
async function assertContent(page, locator, what) {
  try {
    await locator.first().waitFor({ state: 'visible', timeout: 5000 });
  } catch {
    throw new Error(`Capture assertion failed: ${what}.`);
  }
}

async function capture(page, outDir, filename, meta, manifest) {
  const target = path.join(outDir, filename);
  await page.waitForTimeout(250);
  await page.screenshot({ path: target });
  const stat = fs.statSync(target);
  manifest.push({ file: filename, ...meta, bytes: stat.size });
  console.log(`Captured ${filename} (${Math.round(stat.size / 1024)} KB)`);
}

async function openSettingsAppearance(page) {
  const settingsBtn = page.locator('button[aria-expanded]:has(svg.lucide-settings)').first();
  if ((await settingsBtn.getAttribute('aria-expanded')) !== 'true') {
    await settingsBtn.click();
  }
  const activeTab = page.locator('button[aria-selected="true"]');
  await activeTab.waitFor({ state: 'visible' });
  await activeTab.locator('..').locator('button').nth(1).click();
  await page.locator('.grid.grid-cols-2.sm\\:grid-cols-3 button').first().waitFor({ state: 'visible' });
}

async function captureLang(lang, opts, outDir, manifest) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), `cybertray-shots-${lang}-`));
  let app;

  try {
    const env = { ...process.env, CYBERTRAY_USER_DATA_DIR: dataDir };
    delete env.ELECTRON_RUN_AS_NODE;

    app = await electron.launch({
      args: [path.resolve(import.meta.dirname, '..')],
      env,
    });

    let page = await waitForMainWindow(app);
    const onboarding = page.locator('[role="dialog"]').first();
    await onboarding.waitFor({ state: 'visible' });
    await configureBounds(app, 1280, 800);

    // 1. Onboarding in target language.
    await onboarding.locator('button[aria-pressed]', { hasText: LANG_LABELS[lang] }).click();
    await page.waitForTimeout(200);
    await capture(page, outDir, `onboarding-${lang}-cyan.png`, { lang, theme: 'cyan', view: 'onboarding' }, manifest);

    // Skip wizard via top-right close button without scanning system apps.
    await onboarding.locator('button[aria-label]').first().click();
    await onboarding.waitFor({ state: 'hidden' });
    await page.waitForTimeout(450);

    // 2. Theme shots need a rich shelf (SUITE-CAPTURES forbids empty
    // placeholder states): relaunch the same throwaway profile seeded with
    // the CyberGems sample data; the wizard is already captured, so the
    // seeded onboardingDone flag keeps it out of the way.
    await app.close();
    app = null;
    await writeWebsiteSeedConfig(dataDir, lang);
    app = await electron.launch({
      args: [path.resolve(import.meta.dirname, '..')],
      env,
    });
    page = await waitForMainWindow(app);
    await configureBounds(app, 1280, 800);
    await page.waitForTimeout(450);

    // The seeded shelf must show sample tiles, never an empty placeholder.
    await assertContent(page, page.getByText('CyberPaste').first(), 'seeded tile CyberPaste');

    // 3. Capture shelf and Settings -> Appearance across requested themes.
    for (const theme of opts.themes) {
      const themeIndex = THEMES.indexOf(theme);
      await openSettingsAppearance(page);
      await page.locator('.grid.grid-cols-2.sm\\:grid-cols-3 button').nth(themeIndex).click();
      await page.waitForTimeout(250);

      if (theme === opts.themes[0]) {
        await capture(
          page,
          outDir,
          `settings-appearance-${lang}-${theme}.png`,
          { lang, theme, view: 'settings-appearance' },
          manifest,
        );
      }

      await page.keyboard.press('Escape');
      await page.locator('button[aria-selected="true"]').waitFor({ state: 'hidden' });
      await capture(page, outDir, `shelf-${lang}-${theme}.png`, { lang, theme, view: 'shelf' }, manifest);
    }
  } finally {
    if (app) await app.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const outDir = path.resolve(process.cwd(), opts.out);
  fs.mkdirSync(outDir, { recursive: true });

  const manifest = [];
  if (opts.wiki) {
    for (const lang of opts.langs) {
      await captureWikiLang(lang, opts, outDir, manifest);
    }
  } else if (opts.seed) {
    const webpOut = opts.webp ? path.resolve(process.cwd(), opts.webp) : null;
    for (const lang of opts.langs) {
      await captureWebsiteLang(lang, opts, outDir, manifest, webpOut);
    }
  } else {
    for (const lang of opts.langs) {
      await captureLang(lang, opts, outDir, manifest);
    }
  }

  fs.writeFileSync(
    path.join(outDir, 'manifest.json'),
    JSON.stringify({ app: 'CyberTray', generatedAt: new Date().toISOString(), shots: manifest }, null, 2),
  );
  console.log(`Done: ${manifest.length} screenshots written to ${outDir}`);
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectRun) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
