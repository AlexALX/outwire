// Undo-friendly editing commands for the plain <textarea> code editors.
//
// Assigning textarea.value directly wipes the browser's native undo stack, so every
// programmatic edit goes through document.execCommand("insertText"), which is recorded
// as a regular user edit (Ctrl+Z / Ctrl+Y work) and fires the "input" event.

export const INDENT_TEXT = "    ";

// Computes what Ctrl+D inserts, matching EDITOR:DuplicateLine from the Wiremod editor:
// with a selection the selected text is repeated right after itself, otherwise the
// current line is duplicated below. The caller restores the original selection.
export function computeDuplicate(value, start, end = start) {
  const text = String(value ?? "");
  if (start !== end) {
    return { insertAt: end, text: text.slice(start, end) };
  }
  const lineStart = start > 0 ? text.lastIndexOf("\n", start - 1) + 1 : 0;
  let lineEnd = text.indexOf("\n", start);
  if (lineEnd === -1) lineEnd = text.length;
  return { insertAt: lineEnd, text: "\n" + text.slice(lineStart, lineEnd) };
}

// Replaces the current selection with text while keeping the edit in the undo history.
export function insertTextUndoable(textarea, text) {
  textarea.focus();
  const doc = textarea.ownerDocument;
  let inserted = false;
  try {
    inserted = Boolean(doc?.execCommand?.("insertText", false, text));
  } catch {
    inserted = false;
  }
  if (inserted) return;

  // Fallback for browsers without insertText support (not undoable).
  textarea.setRangeText(text, textarea.selectionStart, textarea.selectionEnd, "end");
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
}

/**
 * Replaces a part of the text, so that the user can undo it, and puts the cursor into the new one.
 * @param {HTMLTextAreaElement} textarea
 * @param {{ start: number, end: number, text: string, cursor: number }} insertion cursor: from the start of the text
 */
export function replaceText(textarea, { start, end, text, cursor }) {
  const position = start + cursor;
  textarea.focus();
  textarea.setSelectionRange(start, end);
  if (textarea.value.slice(start, end) !== text) insertTextUndoable(textarea, text);
  textarea.setSelectionRange(position, position);
}

export function insertIndent(textarea) {
  insertTextUndoable(textarea, INDENT_TEXT);
}

export function duplicateLineOrSelection(textarea) {
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const direction = textarea.selectionDirection;
  const { insertAt, text } = computeDuplicate(textarea.value, start, end);

  textarea.setSelectionRange(insertAt, insertAt);
  insertTextUndoable(textarea, text);
  textarea.setSelectionRange(start, end, direction);
}
