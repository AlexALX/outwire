// Dots on the tabs of the chat and the console while something new is in them.
import test from "node:test";
import assert from "node:assert/strict";
import { NewsMarks } from "../../js/ui/common/news_marks.js";

function createElement(outputTab) {
  const classes = new Set();
  const classList = {
    add: (name) => classes.add(name),
    remove: (name) => classes.delete(name),
    contains: (name) => classes.has(name),
    toggle: (name, isOn) => (isOn ? classes.add(name) : classes.delete(name))
  };
  return { dataset: { outputTab }, classList, get isMarked() { return classes.has("has-news"); } };
}

function createMarks() {
  const chat = createElement("chat"), log = createElement("console"), button = createElement();
  const state = { open: true, folded: false, tab: "chat" };
  const marks = new NewsMarks({
    tabs: [chat, log], button, isShown: (tab) => state.open && !state.folded && state.tab === tab, isOpen: () => state.open
  });
  const change = (changes) => {
    Object.assign(state, changes);
    marks.update();
  };
  return { marks, change, getMarked: () => [chat, log, button].map(({ isMarked }) => isMarked) };
}

test("only a tab that nobody sees gets a mark, until it is shown", () => {
  const { marks, change, getMarked } = createMarks();
  marks.mark("chat");
  assert.deepEqual(getMarked(), [false, false, false]);
  marks.mark("console");
  assert.deepEqual(getMarked(), [false, true, false]);
  change({ tab: "console" });
  assert.deepEqual(getMarked(), [false, false, false]);
});

test("the button has the mark while the tabs are closed, but not while they are only folded", () => {
  const { marks, change, getMarked } = createMarks();
  change({ folded: true });
  marks.mark("chat");
  assert.deepEqual(getMarked(), [true, false, false]);
  change({ open: false });
  assert.deepEqual(getMarked(), [true, false, true]);
  marks.mark("console");
  change({ open: true, folded: false });
  assert.deepEqual(getMarked(), [false, true, false], "the console still has something new");
});
