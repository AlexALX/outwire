import test from "node:test";
import assert from "node:assert/strict";
import {
  computeDuplicate,
  duplicateLineOrSelection,
  insertIndent,
  replaceText
} from "../../js/ui/editor/field/textarea_commands.js";

function createFakeTextarea(value, start, end = start, { execCommand = null } = {}) {
  const ta = {
    value,
    selectionStart: start,
    selectionEnd: end,
    selectionDirection: "forward",
    inputEvents: 0,
    execCalls: [],
    focus() {},
    setSelectionRange(s, e, dir = "none") {
      this.selectionStart = s;
      this.selectionEnd = e;
      this.selectionDirection = dir;
    },
    setRangeText(text, s, e) {
      this.value = this.value.slice(0, s) + text + this.value.slice(e);
      this.selectionStart = this.selectionEnd = s + text.length;
    },
    dispatchEvent(ev) {
      if (ev.type === "input") this.inputEvents++;
    }
  };
  if (execCommand) {
    ta.ownerDocument = {
      execCommand(cmd, ui, text) {
        ta.execCalls.push(text);
        return execCommand(ta, cmd, text);
      }
    };
  }
  return ta;
}

test("computeDuplicate duplicates the current line when nothing is selected", () => {
  assert.deepEqual(computeDuplicate("a\nbc\nd", 3), { insertAt: 4, text: "\nbc" });
  assert.deepEqual(computeDuplicate("abc", 0), { insertAt: 3, text: "\nabc" });
  assert.deepEqual(computeDuplicate("a\n", 2), { insertAt: 2, text: "\n" });
  assert.deepEqual(computeDuplicate("", 0), { insertAt: 0, text: "\n" });
  // Caret on an empty first line followed by more text.
  assert.deepEqual(computeDuplicate("\nabc", 0), { insertAt: 0, text: "\n" });
});

test("computeDuplicate repeats the selected text", () => {
  assert.deepEqual(computeDuplicate("hello world", 0, 5), { insertAt: 5, text: "hello" });
});

test("duplicateLineOrSelection keeps the caret on the original line", () => {
  const ta = createFakeTextarea("x = 1\ny = 2", 2);
  duplicateLineOrSelection(ta);
  assert.equal(ta.value, "x = 1\nx = 1\ny = 2");
  assert.equal(ta.selectionStart, 2);
  assert.equal(ta.selectionEnd, 2);
  assert.equal(ta.inputEvents, 1);
});

test("duplicateLineOrSelection restores the original selection", () => {
  const ta = createFakeTextarea("abc", 0, 2);
  duplicateLineOrSelection(ta);
  assert.equal(ta.value, "ababc");
  assert.equal(ta.selectionStart, 0);
  assert.equal(ta.selectionEnd, 2);
  assert.equal(ta.selectionDirection, "forward");
});

test("edits go through execCommand insertText so they stay undoable", () => {
  const ta = createFakeTextarea("ab", 1, 1, {
    execCommand(target, cmd, text) {
      assert.equal(cmd, "insertText");
      target.setRangeText(text, target.selectionStart, target.selectionEnd);
      return true;
    }
  });
  insertIndent(ta);
  assert.deepEqual(ta.execCalls, ["    "]);
  assert.equal(ta.value, "a    b");
  // execCommand fires "input" itself; the fallback must not fire a second one.
  assert.equal(ta.inputEvents, 0);
});

test("falls back to setRangeText when insertText is unsupported", () => {
  const ta = createFakeTextarea("ab", 1, 1, { execCommand: () => false });
  insertIndent(ta);
  assert.equal(ta.value, "a    b");
  assert.equal(ta.selectionStart, 5);
  assert.equal(ta.inputEvents, 1);
});

test("a part of the text is replaced as if the user had typed it", () => {
  const ta = createFakeTextarea("X = sel + 1", 0, 0, {
    execCommand(el, _cmd, text) {
      el.setRangeText(text, el.selectionStart, el.selectionEnd);
      return true;
    }
  });
  replaceText(ta, { start: 4, end: 7, text: "select()", cursor: 7 });
  assert.equal(ta.value, "X = select() + 1");
  assert.deepEqual([ta.selectionStart, ta.selectionEnd], [11, 11]);
  assert.deepEqual(ta.execCalls, ["select()"]);

  replaceText(ta, { start: 4, end: 12, text: "select()", cursor: 8 }); // it is there already: nothing to undo
  assert.equal(ta.execCalls.length, 1);
  assert.equal(ta.selectionStart, 12);
});
