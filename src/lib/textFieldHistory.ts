/**
 * Undo/redo history and value handling for editable text fields.
 *
 * Suite standard: every editable text field (input, textarea, contenteditable,
 * and text-like inputs such as password, search, number, date and time) opens
 * the app's own styled context menu (`TextFieldContextMenu`). That menu must
 * act on the field that opened it, keep an edit history of its own instead of
 * relying on the browser's native stack, and drive React-controlled state when
 * undoing or redoing.
 *
 * Pure DOM logic: no React, no Electron, no module state beyond the per-element
 * history map, so it is unit-testable in jsdom (textFieldHistory.test.ts).
 */

/** Edits kept per field; beyond this the oldest entry is dropped. */
const HISTORY_LIMIT = 100;

/**
 * Input types that behave as text fields for menu purposes. Checkbox, radio,
 * range, color, file and the like are excluded: right-clicking them keeps the
 * platform default.
 */
const EDITABLE_INPUT_TYPES = new Set([
  'text', 'search', 'url', 'tel', 'password', 'email', 'number',
  'date', 'time', 'datetime-local', 'month', 'week',
]);

/**
 * Contenteditable check that also works where the computed `isContentEditable`
 * property is unavailable (jsdom): the attribute is the source the computed
 * property derives from in browsers.
 */
function isContentEditableElement(el: HTMLElement): boolean {
  if (el.isContentEditable) return true;
  const attr = el.getAttribute('contenteditable');
  return attr != null && attr.toLowerCase() !== 'false';
}

/** True when the value is an element the text-field menu should manage. */
export function isEditableField(value: unknown): value is HTMLElement {
  if (!(value instanceof HTMLElement)) return false;
  const el = value;
  if (isContentEditableElement(el)) return true;
  if (el.tagName === 'TEXTAREA') return !(el as HTMLTextAreaElement).readOnly;
  if (el.tagName === 'INPUT') {
    const input = el as HTMLInputElement;
    if (input.disabled || input.readOnly) return false;
    return EDITABLE_INPUT_TYPES.has(input.type);
  }
  return false;
}

/** Current text of the field, for history snapshots and menu actions. */
export function fieldValue(el: HTMLElement): string {
  if (isContentEditableElement(el)) return el.textContent ?? '';
  return (el as HTMLInputElement).value ?? '';
}

interface HistoryState {
  /** Values before the latest edits, oldest first. */
  past: string[];
  /** Values popped by undo, available for redo. */
  future: string[];
  /** The value the history considers current. */
  last: string;
}

const histories = new WeakMap<HTMLElement, HistoryState>();

/** Element whose value `setFieldValue` is writing right now. */
let applyingElement: HTMLElement | null = null;

/** Start tracking an element. Safe to call repeatedly. */
export function ensureHistory(el: HTMLElement): void {
  if (!histories.has(el)) {
    histories.set(el, { past: [], future: [], last: fieldValue(el) });
  }
}

export function canUndo(el: HTMLElement): boolean {
  return (histories.get(el)?.past.length ?? 0) > 0;
}

export function canRedo(el: HTMLElement): boolean {
  return (histories.get(el)?.future.length ?? 0) > 0;
}

/**
 * Record one edit of the field. Wired from the menu's delegated `input`
 * listener; programmatic writes made by undo/redo are skipped through
 * `applyingElement`, so the menu never records its own restorations as edits.
 */
export function recordFieldInput(el: HTMLElement): void {
  if (applyingElement === el) return;
  ensureHistory(el);
  const state = histories.get(el)!;
  const current = fieldValue(el);
  if (current === state.last) return;
  state.past.push(state.last);
  if (state.past.length > HISTORY_LIMIT) state.past.shift();
  state.last = current;
  state.future = [];
}

/**
 * Write a value into the field the way a user edit would: through the native
 * value setter (so React's controlled inputs observe the change via the
 * `input` event) followed by that event.
 */
export function setFieldValue(el: HTMLElement, value: string): void {
  applyingElement = el;
  try {
    if (isContentEditableElement(el)) {
      el.textContent = value;
    } else if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      const proto = el instanceof HTMLInputElement
        ? HTMLInputElement.prototype
        : HTMLTextAreaElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(el, value);
      else el.value = value;
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
  } finally {
    applyingElement = null;
  }
}

/** Restore the value before the latest edit. No-op when there is nothing to undo. */
export function undoField(el: HTMLElement): void {
  const state = histories.get(el);
  if (!state || state.past.length === 0) return;
  const previous = state.past.pop()!;
  state.future.push(state.last);
  state.last = previous;
  setFieldValue(el, previous);
}

/** Re-apply a value popped by undo. No-op when there is nothing to redo. */
export function redoField(el: HTMLElement): void {
  const state = histories.get(el);
  if (!state || state.future.length === 0) return;
  const next = state.future.pop()!;
  state.past.push(state.last);
  state.last = next;
  setFieldValue(el, next);
}

/** True when the field holds a non-collapsed text selection. */
export function hasSelection(el: HTMLElement): boolean {
  if (isContentEditableElement(el)) {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.anchorNode == null) return false;
    return el.contains(selection.anchorNode);
  }
  try {
    const input = el as HTMLInputElement;
    return input.selectionStart != null
      && input.selectionEnd != null
      && input.selectionStart !== input.selectionEnd;
  } catch {
    // Date and time inputs do not expose a caret selection.
    return false;
  }
}

/** The selected text, or '' when nothing is selected. */
export function selectedText(el: HTMLElement): string {
  if (isContentEditableElement(el)) return window.getSelection()?.toString() ?? '';
  try {
    const input = el as HTMLInputElement;
    return input.value.slice(input.selectionStart ?? 0, input.selectionEnd ?? 0);
  } catch {
    return '';
  }
}

/** Delete the current selection. No-op when nothing is selected. */
export function deleteSelection(el: HTMLElement): void {
  if (!hasSelection(el)) return;
  el.focus();
  if (isContentEditableElement(el)) {
    const selection = window.getSelection();
    if (typeof document.execCommand === 'function') {
      // Fires the input event, so history and React see the edit.
      document.execCommand('delete');
    } else if (selection && selection.rangeCount && el.contains(selection.anchorNode)) {
      const range = selection.getRangeAt(0);
      range.deleteContents();
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return;
  }
  try {
    const input = el as HTMLInputElement;
    const start = input.selectionStart ?? 0;
    const end = input.selectionEnd ?? 0;
    setFieldValue(el, input.value.slice(0, start) + input.value.slice(end));
    input.setSelectionRange(start, start);
  } catch {
    // The field stopped accepting selections between the check and the action.
  }
}

/**
 * Insert text at the caret (paste). Prefers the browser editing command, which
 * keeps IME, native caret behaviour and React in sync; falls back to a manual
 * splice where `execCommand` is unavailable (jsdom tests, hardened builds).
 */
export function insertText(el: HTMLElement, text: string): void {
  if (!text) return;
  el.focus();
  if (typeof document.execCommand === 'function' && document.execCommand('insertText', false, text)) {
    return;
  }
  if (isContentEditableElement(el)) {
    const selection = window.getSelection();
    if (selection && selection.rangeCount && el.contains(selection.anchorNode)) {
      const range = selection.getRangeAt(0);
      range.deleteContents();
      range.insertNode(document.createTextNode(text));
      range.collapse(false);
      selection.removeAllRanges();
      selection.addRange(range);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return;
  }
  try {
    const input = el as HTMLInputElement;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    const caret = start + text.length;
    setFieldValue(el, input.value.slice(0, start) + text + input.value.slice(end));
    input.setSelectionRange(caret, caret);
  } catch {
    // The field stopped accepting selections between the check and the action.
  }
}

/** Select the whole content of the field. */
export function selectAllField(el: HTMLElement): void {
  el.focus();
  if (isContentEditableElement(el)) {
    const selection = window.getSelection();
    if (!selection) return;
    try {
      selection.selectAllChildren(el);
    } catch {
      // Not all hosts implement child selection.
    }
    return;
  }
  try {
    (el as HTMLInputElement).select();
  } catch {
    // Date and time inputs have no selectable content.
  }
}