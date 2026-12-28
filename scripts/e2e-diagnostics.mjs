/**
 * Diagnostics shared by the Electron end-to-end scripts. Playwright can wait
 * for a window that never paints, and the default timeout error does not say
 * whether the renderer failed, the main process exited or the page is simply
 * empty. Keep a bounded ring buffer of renderer/main logs and dump a small
 * page snapshot when the shelf does not appear.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MAX_EVENTS = 80;
const MAX_LINE_LENGTH = 500;
const attached = new WeakMap();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function pushLines(events, source, raw) {
  for (const line of String(raw ?? "").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    events.push(`[${source}] ${trimmed.slice(0, MAX_LINE_LENGTH)}`);
    if (events.length > MAX_EVENTS) events.shift();
  }
}

/** Attaches renderer and main-process listeners; returns the live ring buffer. */
export function attachLaunchDiagnostics(app, page) {
  const events = [];
  const push = (source, raw) => pushLines(events, source, raw);

  page.on("console", (message) => {
    const type = message.type();
    if (type === "error" || type === "warning") {
      push(`renderer:${type}`, message.text());
    }
  });
  page.on("pageerror", (error) => {
    push("renderer:pageerror", error?.stack || error?.message || error);
  });
  page.on("crash", () => push("renderer:crash", "page crashed"));

  const child = app.process?.();
  if (child) {
    child.stdout?.on("data", (chunk) => push("main:stdout", chunk));
    child.stderr?.on("data", (chunk) => push("main:stderr", chunk));
    child.on?.("exit", (code, signal) => push("main:exit", `code=${code} signal=${signal}`));
  }

  const diagnostics = { events };
  attached.set(page, diagnostics);
  return diagnostics;
}

/** Formats the captured logs plus a page snapshot for a failed startup. */
export async function formatLaunchDiagnostics(page, error) {
  const lines = ["[e2e] startup diagnostics:"];
  if (error) {
    const message = error?.message ? String(error.message).split("\n")[0] : String(error);
    lines.push(`  error: ${message}`);
  }

  try {
    const snapshot = await page.evaluate(() => ({
      url: location.href,
      readyState: document.readyState,
      visibility: document.visibilityState,
      title: document.title,
      searchPresent: Boolean(document.querySelector('input[placeholder="Search shortcuts..."]')),
      addPresent: [...document.querySelectorAll("button")]
        .some((button) => (button.textContent || "").trim() === "ADD"),
      bodyPreview: (document.body?.innerText || "").replace(/\s+/g, " ").slice(0, 300),
    }));
    lines.push(`  page: ${JSON.stringify(snapshot)}`);
  } catch (snapshotError) {
    lines.push(`  page snapshot failed: ${snapshotError?.message || snapshotError}`);
  }

  const events = attached.get(page)?.events || [];
  if (events.length === 0) {
    lines.push("  events: none captured");
  } else {
    lines.push(`  events (last ${events.length}):`);
    for (const event of events) lines.push(`    ${event}`);
  }
  return lines.join("\n");
}

/** Writes the diagnostics report and a screenshot to test-results/ on failure. */
export async function writeFailureArtifacts(page, label, error, options = {}) {
  const directory = options.directory || path.join(ROOT, "test-results");
  fs.mkdirSync(directory, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const baseName = `${label}-${stamp}`;
  const reportPath = path.join(directory, `${baseName}.txt`);
  const report = await formatLaunchDiagnostics(page, error);
  fs.writeFileSync(reportPath, report, "utf8");

  let screenshotPath = null;
  if (page && !(page.isClosed?.() ?? false)) {
    try {
      screenshotPath = path.join(directory, `${baseName}.png`);
      await page.screenshot({ path: screenshotPath });
    } catch {
      screenshotPath = null;
    }
  }
  return { reportPath, screenshotPath };
}

/**
 * Waits for the shelf renderer, skipping the prewarmed tray-menu window that
 * can be the first page Playwright discovers after launch.
 */
export async function waitForMainWindow(app, options = {}) {
  const timeoutMs = options.timeoutMs ?? 45000;
  const pollMs = options.pollMs ?? 100;
  const isMainWindow = (page) => {
    const url = page.url();
    if (!url) return false;
    if (url.includes('/tray/') || url.includes('watcher-prompt') || url.includes('tray-pin-tip')) {
      return false;
    }
    return url.includes('/dist/index.html')
      || url.startsWith('http://localhost')
      || url.startsWith('http://127.0.0.1');
  };
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const page = app.windows().find(isMainWindow);
    if (page) return page;
    if (Date.now() >= deadline) {
      const open = app.windows().map((win) => win.url()).join(', ') || 'none';
      throw new Error(`The CyberTray shelf window did not open within ${timeoutMs}ms (open pages: ${open})`);
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
}
