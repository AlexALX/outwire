import test from "node:test";
import assert from "node:assert/strict";
import { UndoHistory } from "../../js/ui/nodes/cd/undo_history.js";

const createHistory = (text = "") => {
  const history = new UndoHistory((a, b) => a.text === b.text);
  history.reset({ text });
  return history;
};

test("undo and redo go through the states", () => {
  const history = createHistory("a");
  assert.equal(history.undo(), null);
  history.record({ text: "b" });
  history.record({ text: "c" });
  assert.equal(history.undo().text, "b");
  assert.equal(history.undo().text, "a");
  assert.equal(history.undo(), null);
  assert.equal(history.redo().text, "b");
  // The same state is no change, so there is still something to redo
  history.record({ text: "b", place: 1 });
  assert.equal(history.redo().text, "c");
  assert.equal(history.redo(), null);
  assert.deepEqual(history.undo(), { text: "b", place: 1 });
  history.record({ text: "d" });
  assert.equal(history.redo(), null);
  assert.equal(history.undo().text, "b");
});

test("what is changed little by little is one step", () => {
  const history = createHistory();
  history.record({ text: "1" }, "size", 0);
  history.record({ text: "12" }, "size", 900);
  history.record({ text: "123" }, "size", 1800);
  history.record({ text: "1234" }, "size", 9000); // after a pause
  history.record({ text: "x" }, "name", 9001);
  history.record({ text: "y" }, "", 9002);
  history.record({ text: "z" }, "", 9003);
  const texts = [];
  for (let state = history.undo(); state; state = history.undo()) texts.push(state.text);
  assert.deepEqual(texts, ["y", "x", "1234", "123", ""]);
});

test("typing after an undo is a step of its own", () => {
  const history = createHistory();
  history.record({ text: "1" }, "size", 0);
  history.record({ text: "2" }, "", 1);
  history.undo();
  history.record({ text: "12" }, "size", 2);
  assert.equal(history.undo().text, "1");
});
