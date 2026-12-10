/**
 * Registry for the per-shortcut global hotkeys.
 *
 * main.ts used to own the hotkey map, the unregister-then-register cycle and
 * the conflict reporting inline, mixed with `globalShortcut`. The orchestration
 * lives here with the Windows calls injected, so the failure paths (occupied
 * chord, throwing register, empty or malformed hotkey) are unit-testable
 * without Electron: see tests/shortcut-registry.test.ts.
 */
import { normalizeAccelerator } from '../src/lib/shortcutChords';

export interface RegistryShortcut {
  hotkey?: string;
  name?: string;
  /** Launch target; hotkey entries always carry it. */
  path?: string;
  [key: string]: unknown;
}

export interface ShortcutRegistryDeps {
  /** Returns true when the platform accepted the accelerator. May throw. */
  register: (accelerator: string, callback: () => void) => boolean;
  unregister: (accelerator: string) => void;
  /** The chord could not be registered: report it to the user. */
  onConflict: (item: RegistryShortcut, hotkey: string) => void;
  /** register() threw; logged by the caller, then the conflict is reported. */
  onRegisterError?: (accelerator: string, error: unknown) => void;
}

export function createShortcutRegistry(deps: ShortcutRegistryDeps) {
  const registered = new Map<string, RegistryShortcut>();

  function unregisterAll(): void {
    for (const accelerator of registered.keys()) {
      deps.unregister(accelerator);
    }
    registered.clear();
  }

  function registerAll(shortcuts: unknown, launch: (item: RegistryShortcut) => void): void {
    unregisterAll();
    if (!Array.isArray(shortcuts)) return;

    for (const item of shortcuts as RegistryShortcut[]) {
      if (!item || !item.hotkey) continue;
      const accelerator = normalizeAccelerator(item.hotkey);
      if (!accelerator) continue;

      try {
        if (deps.register(accelerator, () => {
          void launch(item);
        })) {
          registered.set(accelerator, item);
        } else {
          deps.onConflict(item, item.hotkey);
        }
      } catch (error) {
        deps.onRegisterError?.(accelerator, error);
        deps.onConflict(item, item.hotkey);
      }
    }
  }

  return {
    registerAll,
    unregisterAll,
    /** Hotkeys currently held, for diagnostics and tests. */
    registered: (): Map<string, RegistryShortcut> => new Map(registered),
  };
}