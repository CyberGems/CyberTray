import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
 * window at 1060x680 DIP; both publish at 1.25x as WebP. `--seed` fills a
 * throwaway profile with CyberGems-branded sample data so the shelf is rich,
 * then captures main + tray per language; `--webp <dir>` also writes the
 * published WebP pair into that directory.
 */
const WEBSITE_MAIN_SIZE = { width: 1536, height: 835 };
const WEBSITE_TRAY_SIZE = { width: 1060, height: 680 };
const WEBSITE_SCALE = 1.25;

/** Tray "recent shortcuts" feed the flyout; the app stores them via IPC. */
const WEBSITE_RECENTS = [
  { name: 'Visual Studio Code', path: 'C:\\Program Files\\Microsoft VS Code\\Code.exe' },
  { name: 'File Explorer', path: 'C:\\Windows\\explorer.exe' },
  { name: 'Chrome', path: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' },
  { name: 'Windows Terminal', path: 'C:\\Program Files\\WindowsApps\\Microsoft.WindowsTerminal_8wekyb3d8bbwe\\WindowsTerminal.exe' },
  { name: 'Steam', path: 'C:\\Program Files (x86)\\Steam\\steam.exe' },
  { name: 'Notes', path: 'C:\\Program Files\\CyberGems\\CyberNotes\\CyberNotes.exe' },
];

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
    ['CyberTray', 'C:\\Program Files\\CyberGems\\CyberTray\\CyberTray.exe', 'cat_util', 64, true],
    ['CyberClock', 'C:\\Program Files\\CyberGems\\CyberClock\\CyberClock.exe', 'cat_util', 24, false],
    ['CyberFeeds', 'C:\\Program Files\\CyberGems\\CyberFeeds\\CyberFeeds.exe', 'cat_util', 18, false],
    ['CyberNotes', 'C:\\Program Files\\CyberGems\\CyberNotes\\CyberNotes.exe', 'cat_dev', 41, true],
    ['CyberPaste', 'C:\\Program Files\\CyberGems\\CyberPaste\\CyberPaste.exe', 'cat_util', 35, false],
    ['CyberSnap', 'C:\\Program Files\\CyberGems\\CyberSnap\\CyberSnap.exe', 'cat_util', 31, false],
    ['CyberViewer', 'C:\\Program Files\\CyberGems\\CyberViewer\\CyberViewer.exe', 'cat_design', 22, false],
    ['CyberWall', 'C:\\Program Files\\CyberGems\\CyberWall\\CyberWall.exe', 'cat_dev', 53, true],
    ['CyberGems Portal', 'https://cybergems.org', 'cat_cg', 26, false],
    ['CyberGems Roadmap', 'C:\\Program Files\\CyberGems\\Docs\\Roadmap.pdf', 'cat_cg', 15, true],
    [es ? 'Panel de telemetría' : 'Telemetry Dashboard', 'https://metrics.cybergems.org', 'cat_dev', 14, false],
    ['Terminal', 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', 'cat_dev', 49, false],
  ];
  const shortcutsList = tiles.map(([name, target, category, usageCount, isFavorite], index) => ({
    id: `sc_${String(index + 1).padStart(2, '0')}`,
    name,
    path: target,
    category,
    usageCount,
    ...(isFavorite ? { isFavorite: true } : {}),
  }));
  return { categoriesList, shortcutsList };
}

/** Writes the config file the app itself loads at boot (userData/cyber-tray-config.json). */
function writeWebsiteSeedConfig(dataDir, lang) {
  const { categoriesList, shortcutsList } = websiteSampleData(lang);
  const config = {
    __rev: 1,
    language: lang,
    onboardingDone: true,
    categoriesList,
    shortcutsList,
  };
  fs.writeFileSync(path.join(dataDir, 'cyber-tray-config.json'), JSON.stringify(config, null, 2), 'utf-8');
}

async function waitForTrayWindow(app, timeoutMs = 8000) {
  const started = Date.now();
  for (;;) {
    const win = app.windows().find((w) => w.url().includes('tray-menu'));
    if (win) return win;
    if (Date.now() - started > timeoutMs) throw new Error('Tray menu window never appeared.');
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** Publishes the WebP pair at the gallery scale; sharp is a devDependency. */
async function exportWebsiteWebp(outDir, webpOut, lang, scale) {
  const sharp = (await import('sharp')).default;
  fs.mkdirSync(webpOut, { recursive: true });
  for (const [src, dst] of [[`main-${lang}.png`, `main-${lang}.webp`], [`tray-menu-${lang}.png`, `tray-menu-${lang}.webp`]]) {
    const inPath = path.join(outDir, src);
    const outPath = path.join(webpOut, dst);
    const meta = await sharp(inPath).metadata();
    const width = Math.round(meta.width * scale);
    const height = Math.round(meta.height * scale);
    await sharp(inPath).resize(width, height, { kernel: 'lanczos3' }).webp({ quality: 82 }).toFile(outPath);
    const stat = fs.statSync(outPath);
    console.log(`WebP ${dst} (${width}x${height}, ${Math.round(stat.size / 1024)} KB)`);
  }
}

async function captureWebsiteLang(lang, opts, outDir, manifest, webpOut) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), `cybertray-site-${lang}-`));
  writeWebsiteSeedConfig(dataDir, lang);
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
    await page.evaluate(() => globalThis.__cybertrayShots?.showShelf());
    await configureBounds(app, WEBSITE_MAIN_SIZE.width, WEBSITE_MAIN_SIZE.height);

    // Recents live in main-process memory until the tray menu reads them.
    await page.evaluate((items) => window.electronAPI.setTrayRecents(items), WEBSITE_RECENTS);
    await page.waitForTimeout(400);
    await capture(page, outDir, `main-${lang}.png`, { lang, view: 'website-main' }, manifest);

    await page.evaluate(() => globalThis.__cybertrayShots?.showTrayMenu());
    const trayPage = await waitForTrayWindow(app);
    await trayPage.waitForLoadState('domcontentloaded');
    await app.evaluate(({ BrowserWindow }, dims) => {
      const win = BrowserWindow.getAllWindows().find((w) => {
        if (w.isDestroyed()) return false;
        return w.webContents.getURL().includes('tray-menu');
      });
      if (!win) return false;
      win.setResizable(true);
      win.setSize(dims.width, dims.height);
      return true;
    }, WEBSITE_TRAY_SIZE);
    await trayPage.waitForTimeout(450);
    await capture(trayPage, outDir, `tray-menu-${lang}.png`, { lang, view: 'website-tray-menu' }, manifest);

    if (webpOut) await exportWebsiteWebp(outDir, webpOut, lang, opts.scale);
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
    webp: null,
    scale: WEBSITE_SCALE,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--out' && argv[i + 1]) opts.out = argv[++i];
    else if (arg === '--seed') opts.seed = true;
    else if (arg === '--webp' && argv[i + 1]) opts.webp = argv[++i];
    else if (arg === '--scale' && argv[i + 1]) opts.scale = Number.parseFloat(argv[++i]) || WEBSITE_SCALE;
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
  const activeTab = page.locator('button[aria-current="page"]');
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

    const page = await waitForMainWindow(app);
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

    // 2. Capture shelf and Settings -> Appearance across requested themes.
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
      await page.locator('button[aria-current="page"]').waitFor({ state: 'hidden' });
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
  if (opts.seed) {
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

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
