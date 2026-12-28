/**
 * Diagnostics shared by the Electron end-to-end scripts. Playwright can wait
 * for a window that never paints, and the default timeout error does not say
 * whether the renderer failed, the main process exited or the page is simply
 * empty. Keep a bounded ring buffer of renderer/main logs and dump a small
 * page snapshot when the shelf does not appear.
 */

const MAX_EVENTS = 80;
const MAX_LINE_LENGTH = 500;
const attached = new WeakMap();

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
