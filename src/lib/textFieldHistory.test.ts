import { describe, expect, it } from 'vitest';
import {
  canRedo,
  canUndo,
  deleteSelection,
  ensureHistory,
  fieldValue,
  hasSelection,
  insertText,
  isEditableField,
  recordFieldInput,
  redoField,
  selectAllField,
  selectedText,
  setFieldValue,
  undoField,
} from './textFieldHistory';

const makeInput = (type = 'text') => {
  const el = document.createElement('input');
  el.type = type;
  document.body.appendChild(el);
  return el;
};

const makeTextarea = () => {
  const el = document.createElement('textarea');
  document.body.appendChild(el);
  return el;
};

const makeContentEditable = () => {
  const el = document.createElement('div');
  // setAttribute, not the IDL property: jsdom does not reflect
  // `contentEditable` onto the attribute, browsers honor either form.
  el.setAttribute('contenteditable', 'true');
  document.body.appendChild(el);
  return el;
};

describe('isEditableField', () => {
  it('accepts text-like inputs, textarea and contenteditable', () => {
    for (const type of [
      'text', 'search', 'url', 'tel', 'password', 'email', 'number',
      'date', 'time', 'datetime-local', 'month', 'week',
    ]) {
      expect(isEditableField(makeInput(type))).toBe(true);
    }
    expect(isEditableField(makeTextarea())).toBe(true);
    expect(isEditableField(makeContentEditable())).toBe(true);
  });

  it('rejects non-text controls, inert fields, plain elements and non-elements', () => {
    expect(isEditableField(makeInput('checkbox'))).toBe(false);
    expect(isEditableField(makeInput('radio'))).toBe(false);
    expect(isEditableField(makeInput('range'))).toBe(false);
    expect(isEditableField(makeInput('color'))).toBe(false);
    expect(isEditableField(makeInput('file'))).toBe(false);
    expect(isEditableField(makeInput('button'))).toBe(false);

    const disabled = makeInput('text');
    disabled.disabled = true;
    expect(isEditableField(disabled)).toBe(false);

    const readOnly = makeInput('text');
    readOnly.readOnly = true;
    expect(isEditableField(readOnly)).toBe(false);

    const readOnlyArea = makeTextarea();
    readOnlyArea.readOnly = true;
    expect(isEditableField(readOnlyArea)).toBe(false);

    const plain = document.createElement('div');
    document.body.appendChild(plain);
    expect(isEditableField(plain)).toBe(false);
    expect(isEditableField(null)).toBe(false);
    expect(isEditableField(undefined)).toBe(false);
    expect(isEditableField('input')).toBe(false);
  });
});

describe('fieldValue', () => {
  it('reads inputs, textarea and contenteditable', () => {
    const input = makeInput();
    input.value = 'abc';
    expect(fieldValue(input)).toBe('abc');

    const area = makeTextarea();
    area.value = 'line';
    expect(fieldValue(area)).toBe('line');

    const ce = makeContentEditable();
    ce.textContent = 'rich';
    expect(fieldValue(ce)).toBe('rich');
  });
});

describe('undo/redo history', () => {
  it('records edits and restores previous values', () => {
    const el = makeInput();
    ensureHistory(el);
    el.value = 'ab';
    recordFieldInput(el);
    el.value = 'abc';
    recordFieldInput(el);

    expect(canUndo(el)).toBe(true);
    expect(canRedo(el)).toBe(false);

    undoField(el);
    expect(el.value).toBe('ab');
    expect(canRedo(el)).toBe(true);

    redoField(el);
    expect(el.value).toBe('abc');

    undoField(el);
    undoField(el);
    expect(el.value).toBe('');
    expect(canUndo(el)).toBe(false);

    // Undo with an empty history is a no-op, not a crash.
    undoField(el);
    expect(el.value).toBe('');
  });

  it('a new edit clears the redo stack', () => {
    const el = makeInput();
    ensureHistory(el);
    el.value = 'a';
    recordFieldInput(el);
    undoField(el);
    expect(canRedo(el)).toBe(true);

    el.value = 'b';
    recordFieldInput(el);
    expect(canRedo(el)).toBe(false);
  });

  it('programmatic writes are not recorded as edits', () => {
    const el = makeInput();
    // Mirrors the component wiring: a delegated listener records edits.
    const listener = (event: Event) => {
      if (event.target === el) recordFieldInput(el);
    };
    document.addEventListener('input', listener);
    try {
      ensureHistory(el);
      el.value = 'a';
      recordFieldInput(el);
      el.value = 'b';
      recordFieldInput(el);

      // setFieldValue dispatches `input` too, but the applying guard must
      // keep the menu from recording its own write as a new edit: undo
      // therefore returns to 'a' (the value before the recorded 'b' edit),
      // not to 'b' as it would if 'c' had entered the history.
      setFieldValue(el, 'c');
      expect(el.value).toBe('c');
      undoField(el);
      expect(el.value).toBe('a');
      redoField(el);
      expect(el.value).toBe('b');
    } finally {
      document.removeEventListener('input', listener);
    }
  });

  it('tracks contenteditable text through the same history', () => {
    const el = makeContentEditable();
    ensureHistory(el);
    el.textContent = 'two';
    recordFieldInput(el);
    expect(canUndo(el)).toBe(true);
    undoField(el);
    expect(el.textContent).toBe('');
    redoField(el);
    expect(el.textContent).toBe('two');
  });

  it('tracks textarea edits', () => {
    const el = makeTextarea();
    ensureHistory(el);
    el.value = 'note';
    recordFieldInput(el);
    undoField(el);
    expect(el.value).toBe('');
  });
});

describe('selection operations', () => {
  it('reports and reads selections on text inputs', () => {
    const el = makeInput();
    el.value = 'hello world';
    expect(hasSelection(el)).toBe(false);
    el.setSelectionRange(0, 5);
    expect(hasSelection(el)).toBe(true);
    expect(selectedText(el)).toBe('hello');
  });

  it('deletes the selection and keeps the caret at the gap', () => {
    const el = makeInput();
    el.value = 'hello world';
    el.setSelectionRange(0, 5);
    deleteSelection(el);
    expect(el.value).toBe(' world');
    expect(el.selectionStart).toBe(0);
    expect(el.selectionEnd).toBe(0);
  });

  it('delete with no selection is a no-op', () => {
    const el = makeInput();
    el.value = 'abc';
    deleteSelection(el);
    expect(el.value).toBe('abc');
  });

  it('inserts text at the caret (jsdom falls back to the manual splice)', () => {
    const el = makeInput();
    el.value = 'hw';
    el.setSelectionRange(1, 1);
    insertText(el, 'e');
    expect(el.value).toBe('hew');
    expect(el.selectionStart).toBe(2);
    expect(el.selectionEnd).toBe(2);
  });

  it('insert with empty text is a no-op', () => {
    const el = makeInput();
    el.value = 'abc';
    el.setSelectionRange(1, 1);
    insertText(el, '');
    expect(el.value).toBe('abc');
  });

  it('selects the whole content', () => {
    const el = makeInput();
    el.value = 'abc';
    selectAllField(el);
    expect(el.selectionStart).toBe(0);
    expect(el.selectionEnd).toBe(3);
  });

  it('date inputs expose no caret selection', () => {
    const el = makeInput('date');
    expect(hasSelection(el)).toBe(false);
    expect(selectedText(el)).toBe('');
  });
});