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

function parseArgs(argv) {
  const opts = {
    out: 'test-results/shots',
    langs: ['en', 'es'],
    themes: ['cyan', 'purple', 'emerald'],
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--out' && argv[i + 1]) opts.out = argv[++i];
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
  for (const lang of opts.langs) {
    await captureLang(lang, opts, outDir, manifest);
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
