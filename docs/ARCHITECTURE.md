# Architecture notes

CyberTray is an Electron app: `electron/main.ts` wires the application
(windows, tray, IPC, child processes) and the renderer under `src/` draws the
shelf. A recurring refactoring pattern keeps decisions away from the wiring:

**Pure decision modules live outside `main.ts`, each with unit tests under
`tests/`.** The main process (or a component) resolves the Electron or DOM
inputs, calls the pure function, and applies the result.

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
| `electron/systemTelemetry.ts` | Telemetry parsers: nvidia-smi, CIM, drives, statfs, tasklist | `tests/system-telemetry.test.ts` |
| `electron/importPipeline.ts` | Import guards and scan/commit orchestration with an injected context | `tests/import-pipeline.test.ts` |
| `electron/windowPlacement.ts` | Monitor selection, shelf rectangle, overlay retry bounds | `tests/window-placement.test.ts` |
| `src/lib/textFieldHistory.ts` | Undo/redo history and selection operations for text fields | `src/lib/textFieldHistory.test.ts` |
| `src/lib/shortcutChords.ts` | Chord parsing and the recordable-chord rule | `tests/shortcut-chords.test.ts` |
| `src/lib/useTelemetryPolling.ts` | Telemetry schedule: deferred first calls, intervals, cleanup | `src/lib/use-telemetry-polling.test.tsx` |
| `src/lib/useTooltipManager.ts` | Tooltip hover delay, placement flip and shift correction | `src/lib/use-tooltip-manager.test.tsx` |
| `src/lib/systemInfo.ts` | Telemetry shapes mirrored from the IPC contract | type-only |

## Rules of thumb

- New decision logic (geometry, guards, parsing, validation) goes into a pure
  module with tests; `main.ts` keeps the wiring: `screen.*`, `BrowserWindow`,
  `ipcMain`, child processes and timers.
- IPC payloads are typed on both sides: `electron/preload.ts` and
  `src/electron.d.ts` share the same contracts, and `main.ts` carries no `any`.
- The renderer carries no `any` either: library entries, folders, telemetry
  and config props have domain types (`LibraryShortcut`, `CyberFolder`,
  `SystemInfo`, `MonitorInfo`), and strict `tsc` is the net for both sides.
- User-facing strings live in the six catalogs under `src/shared/locales/`;
  the `npm run i18n:check` guard enforces parity across languages.
- `npm run dev` runs through `scripts/dev-server.mjs`, which survives the
  `vite-plugin-electron` restart race (see the README development section).