import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CodeLayer, findChangedLines } from "../../js/ui/editor/field/code_layer.js";
import { highlightE2 } from "../../js/ui/editor/expression2/syntax_e2.js";
import { createCoreRegistry } from "../../js/expression2/core/init.js";

test("only lines that are different are changed", () => {
  const change = (before, after) => findChangedLines(before.split(""), after.split(""));
  assert.deepEqual(change("abc", "abc"), { start: 3, removed: 0, added: 0 });
  assert.deepEqual(change("abc", "axc"), { start: 1, removed: 1, added: 1 });
  assert.deepEqual(change("abc", "abxc"), { start: 2, removed: 0, added: 1 });
  assert.deepEqual(change("abc", "ac"), { start: 1, removed: 1, added: 0 });
  assert.deepEqual(change("aaa", "aa"), { start: 2, removed: 1, added: 0 });
  assert.deepEqual(change("aa", "aaaa"), { start: 2, removed: 0, added: 2 });
  assert.deepEqual(change("", "ab"), { start: 0, removed: 0, added: 2 });
  assert.deepEqual(change("ab", ""), { start: 0, removed: 2, added: 0 });
});

/** An element whose children are the lines, and the range that changes them. */
function createElements() {
  const highlightEl = { children: [] };
  let changed = 0;
  globalThis.document = {
    createRange: () => ({
      setStart(el, start) {
        Object.assign(this, { el, start });
      },
      setEnd(el, end) {
        this.end = end;
      },
      deleteContents() {
        this.el.children.splice(this.start, this.end - this.start);
      },
      createContextualFragment: (html) => html.match(/<span>.*?\n<\/span>/gs) ?? [],
      insertNode(lines) {
        changed += lines.length;
        this.el.children.splice(this.start, 0, ...lines);
      }
    })
  };
  return { highlightEl, gutterEl: { textContent: "" }, getChanged: () => changed };
}

test("a code layer shows the same after changes as if it was made anew", () => {
  const registry = createCoreRegistry();
  const { highlightEl, gutterEl, getChanged } = createElements();
  const layer = new CodeLayer({ highlightEl, gutterEl, highlight: highlightE2 });
  const check = (code, message) => {
    layer.show(code, registry, null);
    const expected = highlightE2(code, registry, null).split("\n").map((line) => `<span>${line}\n</span>`);
    assert.deepEqual(highlightEl.children, expected, message);
    assert.equal(gutterEl.textContent, expected.map((_, i) => i + 1).join("\n"), message);
  };

  const code = readFileSync(new URL("../../tests/expression2/runtime/libraries/changed.txt", import.meta.url), "utf8")
    .replace(/\r\n?/g, "\n");
  check("", "nothing");
  check(code, "a whole program");
  const before = getChanged();
  check(`${code}X`, "a letter at the end");
  assert.equal(getChanged() - before, 1);
  check(`#[\n${code}`, "a comment that goes on to the end");
  check(code, "without it");
  check(code.split("\n").reverse().join("\n"), "other lines");
  check("", "nothing again");
});
