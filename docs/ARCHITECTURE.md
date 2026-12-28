# Architecture notes

CyberTray is an Electron app: `electron/main.ts` wires the application
(windows, tray, child processes) and the renderer under `src/` draws the
shelf. A recurring refactoring pattern keeps decisions away from the wiring:

**Pure decision modules live outside `main.ts`, each with unit tests.** The
main process (or a component) resolves the Electron or DOM inputs, calls the
pure function, and applies the result.

Current pure modules:

| Module | Decisions | Tests |
| --- | --- | --- |
| `electron/trayMenuGeometry.ts` | Tray menu window placement: quadrants, work-area clamping, flyout side | `tests/tray-menu-geometry.test.ts` |
| `electron/trayMenuState.ts` | Tray menu anchor preference, blur grace, bounds tolerance, state payload | `tests/tray-menu-state.test.ts` |
| `electron/trayPinTip.ts` | Pin tip guards, dismissal persistence, height resolution and geometry | `tests/tray-pin-tip.test.ts` |
| `electron/watcherPrompt.ts` | Watcher prompt height, geometry, announced selection, state payload | `tests/watcher-prompt.test.ts` |
| `electron/trayRecents.ts` | Recents sanitizing, dedupe and cap, icon source shapes | `tests/tray-recents.test.ts` |
| `electron/shortcutRegistry.ts` | Per-shortcut hotkey registration with the Windows calls injected | `tests/shortcut-registry.test.ts` |
| `electron/launchGuards.ts` | PID sanitizing and shell-free terminal launch arguments | `tests/launch-guards.test.ts` |
| `electron/launchTargets.ts` | Launch allowlist normalization, library targets and tray-recents filtering | `tests/launch-targets.test.ts` |
| `electron/hotspot-gesture.ts` | Corner-hotspot gesture state machine (exit requirement, dwell and cooldown) | `src/lib/hotspotGesture.test.ts` |
| `electron/tray-tooltip.ts` | Tray tooltip format and 63-character cap | `tests/tray-tooltip.test.ts` |
| `electron/systemTelemetry.ts` | Telemetry parsers: nvidia-smi, CIM, drives, statfs, tasklist | `tests/system-telemetry.test.ts` |
| `electron/importPipeline.ts` | Import guards and scan/commit orchestration with an injected context | `tests/import-pipeline.test.ts` |
| `electron/windowPlacement.ts` | Monitor selection, shelf rectangle, overlay retry bounds | `tests/window-placement.test.ts` |
| `src/lib/textFieldHistory.ts` | Undo/redo history and selection operations for text fields | `src/lib/textFieldHistory.test.ts` |
| `src/lib/shortcutChords.ts` | Chord parsing and the recordable-chord rule | `tests/shortcut-chords.test.ts` |
| `src/lib/useTelemetryPolling.ts` | Telemetry schedule: deferred first calls, intervals, cleanup | `src/lib/use-telemetry-polling.test.tsx` |
| `src/lib/useTooltipManager.ts` | Tooltip hover delay, placement flip and shift correction | `src/lib/use-tooltip-manager.test.tsx` |
| `src/lib/systemInfo.ts` | Telemetry shapes mirrored from the IPC contract | type-only |
| `src/lib/gridSelection.ts` | Roving tabindex, typeahead buffer, arrow bounds and lasso geometry | `src/lib/gridSelection.test.ts` |
| `src/lib/shortcutView.ts` | Folder tiles, row chunking, alphabetical headers and virtualizer estimates | `src/lib/shortcutView.test.ts` |
| `src/lib/backupTransfer.ts` | Backup payload shape and import validation (current and legacy keys) | `src/lib/backupTransfer.test.ts` |
| `src/lib/dropIngest.ts` | Drop ingestion: path identity, duplicates, outcome feedback, landing category | `src/lib/dropIngest.test.ts` |
| `src/lib/shortcutSave.ts` | Form save mode, name/path guard and the taskbar pin decision | `src/lib/shortcutSave.test.ts` |
| `src/lib/useAppSounds.ts` | App sounds hook; the launch-sound URL resolution is a pure export | `src/lib/useAppSounds.test.ts` |
| `src/lib/shortcutPath.ts` | Web-URL classification and destination protocol extraction | `src/lib/shortcutPath.test.ts` |

## Main-process modules

The heavy main-process subsystems follow the same pattern one level up: they
move out of `main.ts` as factories that receive an injected context, so
Electron surfaces (`app`, `shell`, `screen`, `nativeImage`, window state)
stay in `main.ts` and the module logic is testable or at least isolated.

| Module | What it owns | Context |
| --- | --- | --- |
| `electron/iconPipeline.ts` | Icon extraction (PrivateExtractIcons batch), packaged-app logos, generic-icon baseline, PNG persistence, backup embedding, startup migrations | `IconPipelineContext`: app paths, `getFileIcon`, `readShortcutLink`, nativeImage factories, config accessors |
| `electron/shortcutResolver.ts` | Stored path to launch target, name, args/cwd and icon source; pure helpers `cleanShortcutIconSource` and `chooseIconLookupSource` | `ShortcutResolverContext`: shell `readShortcutLink`, `getFileIcon`, nativeImage factories, the icon pipeline instance |
| `electron/trayMenuWindow.ts` | Custom tray menu window lifecycle (prewarm, blur hide, stale destroy), anchor and geometry plumbing, state payload | `TrayMenuWindowContext`: tray icon, quitting, recents, shelf state, language, shortcut, version, recent-icon loading |
| `electron/watcherPromptWindow.ts` | Desktop-watcher prompt window lifecycle (create on demand, auto-hide timer, renderer-gone recovery) and the tray-batch bookkeeping | `WatcherPromptWindowContext`: the live config |
| `electron/trayPinTipWindow.ts` | Tray pin-tip window lifecycle and the automatic-tip scheduling guard (seen tip, onboarding done) | `TrayPinTipWindowContext`: the live config |
| `electron/shelfPlacement.ts` | Which display the shelf lives on, the display cache, content bounds and window alignment | `ShelfPlacementContext`: the shelf window and the live config |
| `electron/shelfInteraction.ts` | Shelf visibility state machine (show/hide/toggle, blur guard, click-through) and corner-hotspot polling | `ShelfInteractionContext`: shelf window, config, placement functions, `createWindows`, power/hold flags |
| `electron/shelfWindow.ts` | The shelf window itself: construction, event wiring (reveal guard, blur, Alt+F4 quit gesture, renderer recovery, close-to-hide) and the initial content load | `ShelfWindowContext`: window registration, config, placement, app icon, hidden start, visibility callbacks, quit flags |
| `electron/windowSecurity.ts` | The navigation lock every app-owned window shares (no navigation, no window opening, web links to the user browser) | none (pure `shell` use) |
| `electron/updater.ts` | electron-updater lifecycle: check, download cancellation, status broadcast and auto-update toggle | `handleIpc`, `saveAutoUpdate`, app version/environment |
| `electron/notification-store.ts` | Persistent notification-center state and item mutations | file path and change callback |
| `electron/desktop-watcher.ts` | Desktop/Start-menu polling, Store AUMID baseline and new-item detection | `DesktopWatcherDeps`: file resolver, config, detection/error callbacks |
| `electron/store-apps.ts` | Store app listing, full scan and icon persistence | none (Node child processes and app paths) |
| `electron/windows-hotspot-cursor.ts` | Persistent native cursor helper process with timeout and backoff | helper exe path and failure reporter |

`main.ts` builds each instance once at module level and destructures the
functions the rest of the file calls, so call sites read as before while the
state lives inside the factory.

## IPC domains

`main.ts` no longer registers the IPC surface itself. `electron/ipc/` holds
one registrar per domain (tray, dialogs, telemetry, import, notifications,
watcher, backup, files, window, config), each exporting a
`registerSomethingIpc(ctx)` function.
`registerIpcHandlers` builds a single `IpcContext` and calls them. The
context carries the services (`backupService`, `importPipeline`) and every
piece of mutable state behind accessors, so `main.ts` stays the single
source of truth for the windows, flags and timers the handlers touch.
Every registration goes through `createIpcRegistrar(ctx)` in
`electron/ipc/senderGuard.ts`, which enforces the channel-to-window policy:
channels default to the shelf window and the few secondary-window channels
(tray menu, pin tip, watcher prompt) are listed explicitly.

## Renderer layout

`SettingsPanel.tsx` is the modal shell: header, tab rail and routing. Each
tab is its own component (`SettingsGeneralTab`, `SettingsAppearanceTab`,
`SettingsShortcutsTab`, `BackupPanel`), and the general tab composes the
section components (`SettingsWatcherSection`, `SettingsHotspotsSection`,
`SettingsSoundSection`) over the shared primitives in `SettingsPrimitives.tsx`.
`ShortcutGrid.tsx` renders rows from the pure `shortcutView` decisions and
delegates each tile to `ShortcutCard` or `ShortcutFolderTile`; selection and
keyboard decisions live in the pure `gridSelection` module. `App.tsx` keeps
the state, the IPC calls and the dialogs, and routes user actions through
the pure modules above.

## Keyboard: Escape layering

Escape closes the topmost surface, and each component owns its own scoped
handler: the more menu, the selection mode and the folder dropdown in
`App.tsx`; the modals through `useModalAccessibility`; the shortcut form,
notification center, update notice, type filter and hotkey recording in
their own components.

`useModalAccessibility` intercepts Escape in the capture phase on `document`
and stops propagation when focus is outside the modal foreground; a component
that also carries a window-level listener covers the focus-inside case, so
the two are complementary, not duplicated. The suite shortcut checker
records `Esc` as an intentional duplicate for CyberTray in its baseline: a
new chord claimed by two sites fails CI, this one does not.

## Rules of thumb

- New decision logic (geometry, guards, parsing, validation) goes into a pure
  module with tests; `main.ts` keeps the wiring: `screen.*`, `BrowserWindow`,
  `ipcMain`, child processes and timers.
- New main-process subsystems go into an `electron/` factory with an injected
  context (see Main-process modules); they do not grow back inside `main.ts`.
- New IPC channels go into the domain registrar that owns them, through the
  `IpcContext`; they do not go back into `registerIpcHandlers`.
- Every channel added, removed or renamed updates `scripts/ipc-channels.json`
  in the same commit — `node scripts/check-ipc-channels.mjs --update`
  regenerates it and reports the drift: `npm run ipc:check` (wired into the
  smoke workflow) fails when sources and inventory drift, or when the preload
  bridge references a channel nobody registers or sends.
- IPC payloads are typed on both sides: `electron/preload.ts` and
  `src/electron.d.ts` share the same contracts, and `main.ts` carries no `any`.
- The renderer has domain types for library entries, folders, telemetry and
  config props (`LibraryShortcut`, `CyberFolder`, `SystemInfo`, `MonitorInfo`)
  and strict `tsc` checks both sides. Some legacy `any` remains in
  `src/lib/appUtils.ts` and `src/lib/loadedConfig.ts`; `no-explicit-any` is not
  an ESLint error yet, and this line stays honest until those are migrated.
- User-facing strings live in the six catalogs under `src/shared/locales/`;
  the `npm run i18n:check` guard enforces parity across languages.
- `npm run dev` runs through `scripts/dev-server.mjs`, which survives the
  `vite-plugin-electron` restart race (see the README development section).