import test from "node:test";
import assert from "node:assert/strict";
import {
  getPlainKey,
  getShortcutKey,
  isConsoleKey,
  isNodeCanvasTarget,
  shouldHandleNodeShortcuts
} from "../../js/ui/common/keyboard_shortcuts.js";

test("shortcut key resolves the letter on non-Latin keyboard layouts", () => {
  assert.equal(getShortcutKey({ key: "c", code: "KeyC" }), "c");
  assert.equal(getShortcutKey({ key: "C", code: "KeyC" }), "c");
  // Cyrillic layout: Ctrl+C / Ctrl+V / Ctrl+D produce "с" / "м" / "в".
  assert.equal(getShortcutKey({ key: "с", code: "KeyC" }), "c");
  assert.equal(getShortcutKey({ key: "м", code: "KeyV" }), "v");
  assert.equal(getShortcutKey({ key: "в", code: "KeyD" }), "d");
  // Latin remapped layouts (e.g. Dvorak) keep the logical letter.
  assert.equal(getShortcutKey({ key: "j", code: "KeyC" }), "j");
  assert.equal(getShortcutKey({ key: "Delete", code: "Delete" }), "delete");
});

test("a letter alone is a key of the page, but not in a field or with another key", () => {
  assert.equal(getPlainKey({ key: "l", code: "KeyL" }), "l");
  assert.equal(getPlainKey({ key: "д", code: "KeyL" }, { tagName: "BUTTON" }), "l");
  assert.equal(getPlainKey({ key: "Tab", code: "Tab" }, { tagName: "BODY" }), "tab");
  assert.equal(getPlainKey({ key: "l", code: "KeyL" }, { tagName: "INPUT", type: "range" }), "l");
  for (const tagName of ["INPUT", "TEXTAREA", "SELECT"]) assert.equal(getPlainKey({ key: "l", code: "KeyL" }, { tagName }), "");
  for (const mod of ["ctrlKey", "altKey", "metaKey", "shiftKey"]) assert.equal(getPlainKey({ key: "l", code: "KeyL", [mod]: true }), "");
});

test("text selection copy guard also works on non-Latin layouts", () => {
  assert.equal(
    shouldHandleNodeShortcuts({ key: "с", code: "KeyC", ctrlKey: true }, {
      canvasFocused: true,
      hasTextSelection: true
    }),
    false
  );
});

test("node shortcuts only activate after interacting with the node canvas", () => {
  assert.equal(isNodeCanvasTarget({ closest: (selector) => selector.includes("#rete") ? {} : null }), true);
  assert.equal(isNodeCanvasTarget({ closest: (selector) => selector.includes("#inspector") ? {} : null }), true);
  assert.equal(isNodeCanvasTarget({ closest: () => null }), false);
  assert.equal(
    shouldHandleNodeShortcuts({ key: "c", ctrlKey: true }, { canvasFocused: false }),
    false
  );
  assert.equal(
    shouldHandleNodeShortcuts({ key: "c", ctrlKey: true }, { canvasFocused: true }),
    true
  );
});

test("node shortcuts preserve native copy and editing in chat and console", () => {
  const copyEvent = { key: "c", ctrlKey: true };
  for (const tagName of ["INPUT", "TEXTAREA", "SELECT"]) {
    assert.equal(
      shouldHandleNodeShortcuts(copyEvent, {
        canvasFocused: true,
        activeElement: { tagName }
      }),
      false
    );
  }
  // A slider or a checkbox in the inspector has no text
  assert.equal(
    shouldHandleNodeShortcuts({ key: "z", ctrlKey: true }, { canvasFocused: true, activeElement: { tagName: "INPUT", type: "range" } }),
    true
  );
  assert.equal(
    shouldHandleNodeShortcuts(copyEvent, {
      canvasFocused: true,
      activeElement: { isContentEditable: true }
    }),
    false
  );
  assert.equal(
    shouldHandleNodeShortcuts(copyEvent, {
      canvasFocused: true,
      hasTextSelection: true
    }),
    false
  );
});

test("the key of the console works everywhere but in text fields", () => {
  const press = (activeElement, event = {}) => isConsoleKey({ code: "Backquote", key: "`", ...event }, activeElement);

  assert.equal(press(null), true);
  assert.equal(press({ tagName: "BUTTON" }, { key: "ё" }), true);
  assert.equal(press({ tagName: "INPUT", type: "range" }), true);
  assert.equal(press({ tagName: "INPUT", type: "text" }), false);
  assert.equal(press({ tagName: "TEXTAREA" }), false);
  assert.equal(press({ isContentEditable: true }), false);

  assert.equal(press(null, { ctrlKey: true }), false);
  assert.equal(press(null, { code: "Digit1", key: "`" }), false);
});
