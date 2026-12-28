// Where the chat of the nodes page is: the box of its window, and what the browser remembers.
import test from "node:test";
import assert from "node:assert/strict";
import { fitBox, getLayoutState, readChatState, resizeBox } from "../../js/ui/nodes/windows/chat_window.js";

const SCREEN = { width: 1280, height: 720 };
const box = (x, y, width = 460, height = 340) => ({ x, y, width, height });

test("a window is completely on the screen", () => {
  assert.deepEqual(fitBox(box(100, 50), SCREEN), box(100, 50));
  assert.deepEqual(fitBox(box(1400, 700), SCREEN), box(820, 380));
  assert.deepEqual(fitBox(box(-200, -5), SCREEN), box(0, 0));
  assert.deepEqual(fitBox(box(50, 50, 2000, 900), SCREEN), box(8, 8, 1272, 712));
});

test("the other side stays where it is while an edge is pulled", () => {
  assert.deepEqual(resizeBox(box(100, 50), "se", 40, -20), box(100, 50, 500, 320));
  assert.deepEqual(resizeBox(box(100, 50), "nw", 40, -20), box(140, 30, 420, 360));
  // It does not get smaller than it can be
  assert.deepEqual(resizeBox(box(100, 50), "w", 400, 0), box(260, 50, 300));
  assert.deepEqual(resizeBox(box(100, 50), "n", 0, 400), box(100, 210, 460, 180));
});

test("a missing or damaged state gives the defaults", () => {
  const defaults = { open: true, tab: "chat", docked: true, folded: true, box: null, dockHeight: 230 };
  for (const text of [null, "", "{", "null", "5", "[]", '{"tab":"x","box":{"x":"1","y":2},"dockHeight":"9"}']) {
    assert.deepEqual(readChatState(text), defaults, String(text));
  }
  const state = { open: false, tab: "console", docked: false, folded: false, box: box(5, 7, 600, 400), dockHeight: 300 };
  assert.deepEqual(readChatState(JSON.stringify(state)), state);
});

test("the position of an older version stays", () => {
  assert.deepEqual(readChatState('{"open":true,"tab":"chat","position":{"x":5,"y":7}}').box, box(5, 7));
});

test("a layout of the page always has a docked chat at hand, and makes no window of a folded one", () => {
  const change = (open, docked, folded, shallDock) => {
    const next = getLayoutState({ open, docked, folded }, shallDock);
    return !next.open ? "closed" : !next.docked ? "window" : next.folded ? "folded" : "docked";
  };
  assert.equal(change(false, false, false, true), "folded");
  assert.equal(change(true, false, false, true), "docked");
  assert.equal(change(true, true, true, true), "folded");
  assert.equal(change(true, true, true, false), "closed");
  assert.equal(change(true, true, false, false), "window");
  assert.equal(change(false, true, false, false), "closed");
});
