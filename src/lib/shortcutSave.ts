/**
 * Shortcut-form save decisions: which mode the save runs in (edit, batch or
 * single add), whether the form can be saved at all, and how the shortcut
 * list and the taskbar pin set change. Pure module: no React, no DOM.
 * Unit-tested in src/lib/shortcutSave.test.ts. App keeps the form state,
 * the save call and the beep.
 */
import type { LibraryShortcut } from './appUtils';

/** A dropped/imported draft pre-filling the add form (batch or single). */
export type ShortcutDraft = { name: string; path: string; iconPath?: string };

/** The form values at save time. */
export interface ShortcutFormValues {
  name: string;
  path: string;
  iconPath?: string;
  category: string;
  args: string;
  cwd: string;
  delay: number;
  isAdmin: boolean;
  hotkey: string;
  favorite: boolean;
  pinToTaskbar: boolean;
}

export type ShortcutSaveMode = 'edit' | 'batch' | 'add';

/** Editing wins; more than one draft is a batch, one draft is a single add. */
export function computeSaveMode(hasEditItem: boolean, draftCount: number): ShortcutSaveMode {
  if (hasEditItem) return 'edit';
  return draftCount > 1 ? 'batch' : 'add';
}

/** A save needs name and path unless it is a batch of drafts. */
export function canSaveShortcut(mode: ShortcutSaveMode, values: { name: string; path: string }, draftCount: number): boolean {
  if (mode === 'batch') return draftCount > 0;
  return values.name.trim() !== '' && values.path.trim() !== '';
}

export interface ShortcutTaskbarDecision {
  addIds: number[];
  removeIds: number[];
}

export interface ShortcutSaveInput {
  mode: ShortcutSaveMode;
  values: ShortcutFormValues;
  existing: LibraryShortcut[];
  /** The id being edited (mode 'edit'). */
  editedId?: number;
  /** The drafts being saved (mode 'batch'). */
  drafts?: ShortcutDraft[];
  /** Timestamp for new ids and addedTimestamp; passed in to keep this pure. */
  now: number;
}

export interface ShortcutSaveResult {
  shortcuts: LibraryShortcut[];
  taskbar: ShortcutTaskbarDecision;
}

/** Identity key, same rule as the drop ingestion: path + arguments, lowercased. */
function dupKey(path: string, args: string): string {
  return JSON.stringify([(path || '').toLowerCase(), (args || '').toLowerCase()]);
}

export function saveShortcut(input: ShortcutSaveInput): ShortcutSaveResult {
  const { mode, values } = input;
  const shortcuts = [...input.existing];

  if (mode === 'edit' && input.editedId !== undefined) {
    const id = input.editedId;
    const next = shortcuts.map(s => {
      if (s.id !== id) return s;
      return {
        ...s,
        name: values.name,
        path: values.path,
        category: values.category,
        arguments: values.args,
        cwd: values.cwd.trim(),
        delay: values.delay,
        isAdmin: values.isAdmin,
        hotkey: values.hotkey,
        iconPath: values.iconPath || '',
        isFavorite: values.favorite,
      };
    });
    return {
      shortcuts: next,
      taskbar: values.pinToTaskbar ? { addIds: [id], removeIds: [] } : { addIds: [], removeIds: [id] },
    };
  }

  if (mode === 'batch') {
    const drafts = input.drafts || [];
    const newIds: number[] = [];
    for (let i = 0; i < drafts.length; i++) {
      const draft = drafts[i];
      const key = dupKey(draft.path, '');
      const existingIndex = shortcuts.findIndex(s => dupKey(s.path, s.arguments || '') === key);
      if (existingIndex !== -1) {
        const existing = shortcuts[existingIndex];
        const willChangeCategory = existing.category !== values.category;
        const willMarkFavorite = values.favorite && !existing.isFavorite;
        if (willChangeCategory || willMarkFavorite) {
          shortcuts[existingIndex] = {
            ...existing,
            category: values.category,
            ...(values.favorite ? { isFavorite: true } : {}),
          };
        }
        newIds.push(existing.id);
        continue;
      }
      const newId = input.now + i;
      shortcuts.push({
        id: newId,
        name: draft.name,
        path: draft.path,
        category: values.category,
        arguments: '',
        delay: values.delay,
        isAdmin: values.isAdmin,
        hotkey: '',
        iconPath: draft.iconPath || '',
        isFavorite: values.favorite,
        usageCount: 0,
        addedTimestamp: input.now,
      });
      newIds.push(newId);
    }
    return {
      shortcuts,
      taskbar: values.pinToTaskbar ? { addIds: newIds, removeIds: [] } : { addIds: [], removeIds: [] },
    };
  }

  // Single add.
  const newId = input.now;
  shortcuts.push({
    id: newId,
    name: values.name,
    path: values.path,
    category: values.category,
    arguments: values.args,
    cwd: values.cwd.trim(),
    delay: values.delay,
    isAdmin: values.isAdmin,
    hotkey: values.hotkey,
    iconPath: values.iconPath || '',
    isFavorite: values.favorite,
    usageCount: 0,
    addedTimestamp: input.now,
  });
  return {
    shortcuts,
    taskbar: values.pinToTaskbar ? { addIds: [newId], removeIds: [] } : { addIds: [], removeIds: [] },
  };
}