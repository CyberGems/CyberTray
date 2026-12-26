import { execFileSync } from 'node:child_process';
// Minimal deterministic smoke check for CyberTray.
// Verifies that the repo still has its entry points and the core domain vocabulary.
import fs from 'node:fs';
import path from 'node:path';

// Release workflow hardening (SUITE-SECURITY.md section 6): pinned actions,
// build provenance, SBOM and reusable-workflow pins must stay in place.
execFileSync(process.execPath, ['scripts/check-release-workflow.mjs'], { stdio: 'inherit' });

const APP = path.basename(process.cwd());
const CHECKS = {
  "CyberClock": {
    "files": [
      "src-tauri/tauri.conf.json",
      "src"
    ],
    "keywords": [
      "clock",
      "timer",
      "calendar"
    ]
  },
  "CyberFeeds": {
    "files": [
      "package.json",
      "src"
    ],
    "keywords": [
      "rss",
      "feed",
      "youtube"
    ]
  },
  "CyberFiles": {
    "files": [
      "src-tauri/tauri.conf.json",
      "src"
    ],
    "keywords": [
      "dual",
      "pane",
      "file"
    ]
  },
  "CyberGo": {
    "files": [
      "package.json",
      "src"
    ],
    "keywords": [
      "reminder",
      "agenda",
      "task"
    ]
  },
  "CyberLauncher": {
    "files": [
      "package.json",
      "src"
    ],
    "keywords": [
      "hotkey",
      "launcher",
      "terminal"
    ]
  },
  "CyberManager": {
    "files": [
      "Directory.Build.props",
      "src"
    ],
    "keywords": [
      "process",
      "task manager",
      "compact"
    ]
  },
  "CyberNotes": {
    "files": [
      "package.json",
      "src"
    ],
    "keywords": [
      "note",
      "folder",
      "floating"
    ]
  },
  "CyberPaste": {
    "files": [
      "src-tauri/tauri.conf.json",
      "frontend"
    ],
    "keywords": [
      "clipboard",
      "history",
      "local"
    ],
    "walk": [
      "frontend",
      "src-tauri",
      "scripts"
    ]
  },
  "CyberSnap": {
    "files": [
      "Directory.Build.props",
      "tests/CyberSnap.ResultTabs.Smoke"
    ],
    "keywords": [
      "capture",
      "annotation",
      "ocr"
    ]
  },
  "CyberTray": {
    "files": [
      "package.json",
      "src",
      "src/lib/settingsSearch.ts",
      "src/components/SettingsSearchContext.tsx",
      "src/lib/keyboardShortcutsSheet.ts",
      "src/components/KeyboardShortcutsModal.tsx"
    ],
    "keywords": [
      "hotspot",
      "tray",
      "shortcut",
      "settings search",
      "settings_search_placeholder",
      "keyboard shortcuts",
      "shortcuts_sheet_title"
    ]
  },
  "CyberViewer": {
    "files": [
      "package.json",
      "main.js"
    ],
    "keywords": [
      "viewer",
      "video",
      "audio"
    ],
    "walk": [
      "."
    ]
  },
  "CyberWall": {
    "files": [
      "Directory.Build.props",
      "src"
    ],
    "keywords": [
      "firewall",
      "mode",
      "connection"
    ]
  }
};
const cfg = CHECKS[APP];
if (!cfg) {
  console.error(`No smoke config for ${APP}`);
  process.exit(1);
}

const problems = [];
for (const rel of cfg.files) {
  if (!fs.existsSync(path.resolve(rel))) problems.push(`missing: ${rel}`);
}

const skip = new Set(['node_modules', 'dist', 'target', 'bin', 'obj', '.git', 'artifacts']);
const exts = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.cs', '.rs', '.json', '.html', '.css']);
const chunks = [];
function walk(dir, depth = 0) {
  if (depth > 8 || !fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, depth + 1);
    else if (exts.has(path.extname(entry.name))) {
      try { chunks.push(fs.readFileSync(full, 'utf8')); } catch {}
    }
  }
}
for (const dir of cfg.walk ?? ['src', 'tests', 'src-tauri']) walk(dir);
const corpus = chunks.join('\n').toLowerCase();

for (const kw of cfg.keywords) {
  if (!corpus.includes(kw.toLowerCase())) problems.push(`missing keyword: ${kw}`);
}

if (fs.existsSync('package.json')) {
  try {
    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
    if (!pkg.scripts?.build && !pkg.scripts?.dev && !pkg.scripts?.start) problems.push('package.json has no build/dev/start script');
  } catch (err) {
    problems.push(`invalid package.json: ${err.message}`);
  }
}

if (fs.existsSync('src-tauri/Cargo.toml')) {
  const cargo = fs.readFileSync('src-tauri/Cargo.toml', 'utf8');
  if (!cargo.includes('[package]')) problems.push('src-tauri/Cargo.toml has no [package] section');
}

if (!fs.existsSync('LICENSE')) problems.push('missing: LICENSE');

// A file that is both ignored and tracked is always a mistake: the ignore rule
// says it is generated, and git keeps shipping it anyway. Tracking generated
// output was undone twice in this suite, so this asks git for the whole class
// instead of naming one folder. It catches a build output that slipped into a
// commit, and a tracked file whose ignore rule was added later.
const trackedIgnored = execFileSync('git', ['ls-files', '-ci', '--exclude-standard'], {
  encoding: 'utf8',
})
  .split(/\r?\n/)
  .filter(Boolean);
for (const file of trackedIgnored) {
  problems.push(`file is ignored but still tracked: ${file} (run git rm -r --cached ${file})`);
}

if (problems.length) {
  console.error(`SMOKE FAIL ${APP}`);
  for (const problem of problems) console.error(` - ${problem}`);
  process.exit(1);
}
console.log(`SMOKE PASS ${APP} (${cfg.files.length} paths, ${cfg.keywords.length} keywords)`);

// Appearance picker: one shared card with mini-window theme previews, ten
// canonical colour-only tint swatches with shared tooltip and accessible name.
const accentTintsSource = fs.readFileSync(path.resolve('src/lib/accentTints.ts'), 'utf8');
const appearanceTabSource = fs.readFileSync(path.resolve('src/components/SettingsAppearanceTab.tsx'), 'utf8');
const themePreviewSource = fs.readFileSync(path.resolve('src/components/ThemePreviewCard.tsx'), 'utf8');
const mainCss = fs.readFileSync(path.resolve('src/index.css'), 'utf8');
const canonicalTints = ['cyan', 'blue', 'violet', 'pink', 'rose', 'red', 'coral', 'amber', 'green', 'silver'];
if (!canonicalTints.every(id => accentTintsSource.includes(`'${id}'`)) ||
    !accentTintsSource.includes("purple: 'violet'") ||
    !accentTintsSource.includes("crimson: 'rose'") ||
    !accentTintsSource.includes("emerald: 'green'") ||
    !appearanceTabSource.includes('data-appearance-card') ||
    !appearanceTabSource.includes('data-settings-search-unit="appearance.surface"') ||
    !appearanceTabSource.includes('data-settings-search-unit="appearance.accent"') ||
    !appearanceTabSource.includes('ThemePreviewCard') ||
    !appearanceTabSource.includes('role="radiogroup"') ||
    !appearanceTabSource.includes('role="radio"') ||
    !appearanceTabSource.includes('data-tint-id={tint.id}') ||
    !appearanceTabSource.includes('aria-label={label}') ||
    !themePreviewSource.includes('data-preview-accent={accent}') ||
    !themePreviewSource.includes('aria-checked={selected}') ||
    !canonicalTints.every(id => mainCss.includes(`.theme-${id} `))) {
  console.error('SMOKE FAIL CyberTray unified appearance picker missing');
  process.exit(1);
}
console.log('SMOKE PASS CyberTray unified appearance picker');

execFileSync(process.execPath, ['scripts/check-github-star.mjs'], { stdio: 'inherit' });

// More -> Help opens as a side flyout portaled to document.body, never as an
// inline accordion that pushes the rest of the More menu rows down.
const appSourceFlyout = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
const helpFlyoutMarkers = [
  'createPortal(',
  'cybertray-help-flyout',
  'ref={moreMenuPanelRef}',
  'ref={helpTriggerRef}',
  'const positionHelpFlyout = useCallback(',
  'helpFlyoutRef.current?.contains(event.target as Node)',
  'data-surface={surfaceTheme}',
];
const missingHelpFlyout = helpFlyoutMarkers.filter(marker => !appSourceFlyout.includes(marker));
if (missingHelpFlyout.length) {
  console.error(`SMOKE FAIL CyberTray More Help flyout wiring: ${missingHelpFlyout.join(', ')}`);
  process.exit(1);
}
console.log('SMOKE PASS CyberTray More Help flyout wiring');

// Fixed tray + More Help order, labels, icons, links, diagnostics and six
// localized dictionaries.
execFileSync(process.execPath, ['scripts/check-help.mjs'], { stdio: 'inherit' });

// Static layer of the Keyboard Everywhere pilot: documented shortcut
// inventory, two-modifier scope scan, modal trap anchors and the global
// hotkey wiring. The runtime half is scripts/e2e-keyboard.mjs.
execFileSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', 'src/keyboardInventory.test.ts', 'src/App.help-flyout.test.tsx'], { stdio: 'inherit' });
