import { describe, expect, it } from 'vitest';
import { createShortcutRegistry } from '../electron/shortcutRegistry';

interface Call {
  kind: 'register' | 'unregister' | 'conflict' | 'error';
  accelerator: string;
}

const makeDeps = (calls: Call[]) => {
  const callbacks = new Map<string, () => void>();
  return {
    callbacks,
    deps: {
      register: (accelerator: string, callback: () => void) => {
        calls.push({ kind: 'register', accelerator });
        if (accelerator === 'Bad+T') throw new Error('boom');
        if (accelerator === 'Busy+T') return false;
        callbacks.set(accelerator, callback);
        return true;
      },
      unregister: (accelerator: string) => {
        calls.push({ kind: 'unregister', accelerator });
        callbacks.delete(accelerator);
      },
      onConflict: (_item: unknown, hotkey: string) => {
        calls.push({ kind: 'conflict', accelerator: hotkey });
      },
      onRegisterError: (accelerator: string) => {
        calls.push({ kind: 'error', accelerator });
      },
    },
  };
};

describe('createShortcutRegistry', () => {
  it('registers the valid hotkeys, skips the empty ones and reports conflicts', () => {
    const calls: Call[] = [];
    const { deps, callbacks } = makeDeps(calls);
    const registry = createShortcutRegistry(deps);
    const launched: string[] = [];

    registry.registerAll([
      { hotkey: 'Alt+T', name: 'alpha' },
      { hotkey: 'Ctrl+Meta+T', name: 'beta' },
      { hotkey: '', name: 'empty' },
      null,
      { name: 'no-hotkey' },
      { hotkey: 'Busy+T', name: 'busy' },
      { hotkey: 'Bad+T', name: 'bad' },
    ], (item) => {
      launched.push(String(item.name));
    });

    expect(calls).toEqual([
      { kind: 'register', accelerator: 'Alt+T' },
      { kind: 'register', accelerator: 'CommandOrControl+Super+T' },
      { kind: 'register', accelerator: 'Busy+T' },
      { kind: 'conflict', accelerator: 'Busy+T' },
      { kind: 'register', accelerator: 'Bad+T' },
      { kind: 'error', accelerator: 'Bad+T' },
      { kind: 'conflict', accelerator: 'Bad+T' },
    ]);
    expect(registry.registered().size).toBe(2);

    // The registered callback launches the shortcut it belongs to.
    callbacks.get('Alt+T')?.();
    expect(launched).toEqual(['alpha']);
  });

  it('unregisters the previous batch before registering a new one', () => {
    const calls: Call[] = [];
    const { deps } = makeDeps(calls);
    const registry = createShortcutRegistry(deps);

    registry.registerAll([{ hotkey: 'Alt+T' }, { hotkey: 'Ctrl+Meta+T' }], () => undefined);
    calls.length = 0;
    registry.registerAll([{ hotkey: 'Shift+T' }], () => undefined);

    expect(calls).toEqual([
      { kind: 'unregister', accelerator: 'Alt+T' },
      { kind: 'unregister', accelerator: 'CommandOrControl+Super+T' },
      { kind: 'register', accelerator: 'Shift+T' },
    ]);
    expect(registry.registered().size).toBe(1);
  });

  it('ignores non-array input and clears everything on unregisterAll', () => {
    const calls: Call[] = [];
    const { deps } = makeDeps(calls);
    const registry = createShortcutRegistry(deps);

    registry.registerAll('not-an-array' as unknown, () => undefined);
    expect(calls).toEqual([]);

    registry.registerAll([{ hotkey: 'Alt+T' }], () => undefined);
    calls.length = 0;
    registry.unregisterAll();
    expect(calls).toEqual([{ kind: 'unregister', accelerator: 'Alt+T' }]);
    expect(registry.registered().size).toBe(0);
  });
});