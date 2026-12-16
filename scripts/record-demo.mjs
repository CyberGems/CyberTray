import { execFileSync } from 'node:child_process';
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
const THEMES = ['cyan', 'purple', 'amber', 'crimson', 'emerald', 'silver'];

function parseArgs(argv) {
  const opts = {
    out: 'test-results/demos',
    lang: 'en',
    theme: 'cyan',
    fps: 15,
    width: 960,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--out' && argv[i + 1]) opts.out = argv[++i];
    else if (arg === '--lang' && argv[i + 1]) opts.lang = argv[++i].trim().toLowerCase();
    else if (arg === '--theme' && argv[i + 1]) opts.theme = argv[++i].trim().toLowerCase();
    else if (arg === '--fps' && argv[i + 1]) opts.fps = Math.max(5, Math.min(30, Number(argv[++i]) || 15));
    else if (arg === '--width' && argv[i + 1]) opts.width = Math.max(480, Math.min(1280, Number(argv[++i]) || 960));
  }
  if (!SUPPORTED_LANGS.includes(opts.lang)) throw new Error(`Unsupported language: ${opts.lang}`);
  if (!THEMES.includes(opts.theme)) throw new Error(`Unsupported theme: ${opts.theme}`);
  return opts;
}

function resolveFfmpeg() {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return 'ffmpeg';
  } catch {
    const cacheRoot = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
    if (fs.existsSync(cacheRoot)) {
      for (const entry of fs.readdirSync(cacheRoot)) {
        if (!entry.startsWith('ffmpeg-')) continue;
        const candidate = path.join(cacheRoot, entry, process.platform === 'win32' ? 'ffmpeg-win64.exe' : 'ffmpeg-linux');
        if (fs.existsSync(candidate)) return candidate;
        const fallback = path.join(cacheRoot, entry, 'ffmpeg.exe');
        if (fs.existsSync(fallback)) return fallback;
      }
    }
  }
  throw new Error('FFmpeg not found on PATH or inside ms-playwright cache.');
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

async function configureBounds(app, width = 1280, height = 760) {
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

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const ffmpegBin = resolveFfmpeg();
  const outDir = path.resolve(process.cwd(), opts.out);
  fs.mkdirSync(outDir, { recursive: true });

  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cybertray-demo-user-'));
  const rawVideoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cybertray-demo-vid-'));
  let app;
  let video;

  try {
    const env = { ...process.env, CYBERTRAY_USER_DATA_DIR: dataDir };
    delete env.ELECTRON_RUN_AS_NODE;

    const launchTs = Date.now();
    app = await electron.launch({
      args: [path.resolve(import.meta.dirname, '..')],
      env,
      recordVideo: { dir: rawVideoDir, size: { width: 1280, height: 760 } },
    });

    const page = await waitForMainWindow(app);
    video = page.video();

    const onboarding = page.locator('[role="dialog"]').first();
    await onboarding.waitFor({ state: 'visible' });
    await configureBounds(app, 1280, 760);

    await page.waitForTimeout(350);
    const trimSec = Math.max(0.2, (Date.now() - launchTs) / 1000 - 0.1).toFixed(2);

    // Pick target language and exit onboarding to shelf.
    await onboarding.locator('button[aria-pressed]', { hasText: LANG_LABELS[opts.lang] }).click();
    await page.waitForTimeout(450);
    await onboarding.locator('button[aria-label]').first().click();
    await onboarding.waitFor({ state: 'hidden' });
    await page.waitForTimeout(850);

    // Open Settings -> Appearance and cycle theme presets.
    await page.locator('button[aria-expanded]:has(svg.lucide-settings)').first().click();
    const activeTab = page.locator('button[aria-selected="true"]');
    await activeTab.waitFor({ state: 'visible' });
    await page.waitForTimeout(400);

    await activeTab.locator('..').locator('button').nth(1).click();
    const themeBtns = page.locator('.grid.grid-cols-2.sm\\:grid-cols-3 button');
    await themeBtns.first().waitFor({ state: 'visible' });
    await page.waitForTimeout(450);

    await themeBtns.nth(1).click();
    await page.waitForTimeout(650);

    await themeBtns.nth(4).click();
    await page.waitForTimeout(650);

    await themeBtns.nth(THEMES.indexOf(opts.theme)).click();
    await page.waitForTimeout(550);

    await page.keyboard.press('Escape');
    await activeTab.waitFor({ state: 'hidden' });
    await page.waitForTimeout(750);

    await app.close();
    app = null;

    if (!video) throw new Error('Playwright video handle was not created for Electron window.');
    const recordedPath = await video.path();
    const outWebm = path.join(outDir, `cybertray-demo-${opts.lang}.webm`);
    const outGif = path.join(outDir, `cybertray-demo-${opts.lang}.gif`);

    execFileSync(
      ffmpegBin,
      ['-ss', trimSec, '-i', recordedPath, '-c:v', 'libvpx-vp9', '-crf', '30', '-b:v', '0', '-an', '-y', outWebm],
      { stdio: 'inherit' },
    );

    const filter = `fps=${opts.fps},scale=${opts.width}:-1:flags=lanczos,split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3`;
    execFileSync(ffmpegBin, ['-i', outWebm, '-vf', filter, '-loop', '0', '-y', outGif], { stdio: 'inherit' });

    const webmSize = fs.statSync(outWebm).size;
    const gifSize = fs.statSync(outGif).size;
    console.log(`Demo WebM: ${outWebm} (${Math.round(webmSize / 1024)} KB)`);
    console.log(`Demo GIF : ${outGif} (${Math.round(gifSize / 1024)} KB)`);
  } finally {
    if (app) await app.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(rawVideoDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
