# React hooks: guard and migration criterion

`npm run lint:hooks` runs `eslint src --max-warnings 0` with
`eslint.config.js`. The guard enables `rules-of-hooks` and `exhaustive-deps`
only. The React Compiler rules are measured separately and are not enforced
yet; this page records when a `set-state-in-effect` finding is migrated and
when it is left in place.

## How the compiler rules are measured

`npm run lint:compiler` applies the full `reactHooks.configs.recommended` set
read-only through `scripts/lint-compiler.mjs`. It prints a summary per rule and
always exits 0, so it never fails CI:

```bash
npm run lint:compiler                  # summary for src
npm run lint:compiler -- --list        # one line per finding
npm run lint:compiler -- src/App.tsx   # limit to a path
```

Count the findings before and after a change. A migration is worth it only
when the count drops and the behavior is preserved.

## When to migrate a set-state-in-effect

Migrate when the state is a pure function of props, config or another state,
and no side effect other than the state update is involved.

- **Derive it.** If the value is only read, compute it during render and drop
  the state entirely. Most "sync X with Y" effects fall here.
- **Adjust during render.** If the user can also edit the state, keep it and
  merge the incoming value during render, guarded by the last synchronized
  input. This is React's documented alternative to the effect:

  ```tsx
  const [syncedPath, setSyncedPath] = useState(config.bgCustomPath);
  if (syncedPath !== config.bgCustomPath) {
    setSyncedPath(config.bgCustomPath);
    setTempBgPath(config.bgCustomPath || '');
  }
  ```

- **Move it to the event handler.** If the reset only reacts to an external
  event (a shelf hide, an IPC message, a click), run it where the event is
  handled instead of watching the resulting state. Example: closing the menus
  and the tooltip inside the `onShelfStateChange` callback.

## When to leave it

Leave the effect and document it when it does real work beyond setting
state, or when the state is genuinely owned by an external source:

- The effect calls an API, subscribes, or starts a timer, and the state update
  is a consequence of that work.
- The state mirrors an imperative external system (an Electron window, a
  process list, a media session) that cannot be read during render.
- The reset depends on a transition (visible to hidden) that render cannot
  observe without storing the previous value, and the extra state would be
  more complex than the effect.

When leaving one, add a short comment stating which of these applies, so the
next review does not reopen it.

## Current state

`src/App.tsx` has no remaining `set-state-in-effect` findings. The remaining
ones in the app are documented in their components:

| File | Reason |
| --- | --- |
| `src/components/BackupPanel.tsx` | Subscribes to the `backup.onCompleted` IPC event; the list refresh runs in the callback, not during the effect |
| `src/components/ShelfOverlays.tsx` | Measures the menu in a layout effect; the state mirrors DOM geometry that cannot be read during render |
| `src/components/ShortcutFormModal.tsx` | Resets the drawer state on the closed to open transition, which render cannot observe without storing the previous value |

## Remaining compiler debt

After the latest pass, `src/App.tsx` reports 7 findings, all
`react-hooks/immutability`:

| Location | Value | Why it is still there |
| --- | --- | --- |
| `src/App.tsx:496`, `:988`, `:1269` | `shortcutsRef` | The ref is also mutated inside `applyLoadedConfig`, a callback passed to a hook, so every later mutation is flagged. Removing it means replacing the synchronous ref authority with state or an event-driven update, a behavior change that needs its own round and tests |
| `src/App.tsx:692` | `playCyberBeep` | Called before the `useAppSounds` declaration; the hook returns values used across a 15k-line component. Fixing it means moving the hook call earlier |
| `src/App.tsx:1298` | `getFilteredShortcuts` | Declared at the end of the component; moving it up drags the memoized filter chain with it |
| `src/App.tsx:1563` | `selectionActionsRef` | Latest-value ref assigned in an effect declared after the keydown effect that reads it; the compiler wants the assignment first |
| `src/App.tsx:1954` | `playBlockedSoundRef` | Same pattern for the blur listener |

The refs, immutability and purity findings of the compiler probe are a
separate migration and are not part of this guard. The two findings at `:692`
and `:1298` are runtime-safe (they run inside event handlers, after render)
but are reported because the compiler cannot prove the ordering.
