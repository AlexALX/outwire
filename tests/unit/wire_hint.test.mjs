import test from "node:test";
import assert from "node:assert/strict";
import { WireHint, placeAtCursor } from "../../js/ui/nodes/canvas/wire_hint.js";

/** An element inside of one with this attribute. */
const createPart = (attribute, id) => ({
  closest: (selector) => (selector === `[${attribute}]` ? { getAttribute: (name) => (name === attribute ? id : null) } : null)
});
const wireEl = (id) => createPart("data-wire-id", id);
const nothing = { closest: () => null };

/** Wires "a" and "b" with a hint. `shown` is what it says, null: it is hidden. */
function createHint(t) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const canvas = new EventTarget();
  const state = { shown: null, mouse: null, under: null, values: { a: "1", b: "2" } };
  const hint = new WireHint(canvas, {
    attribute: "data-wire-id",
    getTexts: (id) => (state.values[id] ? { value: state.values[id] } : null),
    show: (texts, mouse) => Object.assign(state, { shown: texts?.value ?? null, mouse }),
    findElement: () => state.under
  });
  const send = (type, target, { x = 0, buttons = 0, relatedTarget = null } = {}) => {
    const event = new Event(type);
    Object.defineProperty(event, "target", { value: target });
    canvas.dispatchEvent(Object.assign(event, { clientX: x, clientY: 0, buttons, relatedTarget }));
  };
  return { state, hint, send, wait: (ms) => t.mock.timers.tick(ms) };
}

test("the hint of a wire comes after a moment and goes along with the cursor", (t) => {
  const { state, send, wait } = createHint(t);
  send("pointerover", wireEl("a"), { x: 10 });
  wait(400);
  assert.equal(state.shown, null);
  send("pointermove", wireEl("a"), { x: 20 });
  wait(100);
  assert.deepEqual([state.shown, state.mouse], ["1", { x: 20, y: 0 }]);
  send("pointermove", wireEl("a"), { x: 30 });
  assert.equal(state.mouse.x, 30);

  send("pointerout", wireEl("a"), { relatedTarget: wireEl("b") });
  assert.equal(state.shown, null, "the next wire has its own moment");
  send("pointerover", wireEl("b"));
  wait(500);
  assert.equal(state.shown, "2");
  send("pointerout", wireEl("b"), { relatedTarget: nothing });
  assert.equal(state.shown, null);
  wait(1000);
  assert.equal(state.shown, null);
});

test("wires that are drawn again do not disturb the hint", (t) => {
  const { state, hint, send, wait } = createHint(t);
  send("pointerover", wireEl("a"));
  wait(300);
  send("pointerover", wireEl("a")); // another element in the same place
  wait(200);
  assert.equal(state.shown, "1");

  state.under = wireEl("a");
  state.values.a = "5";
  hint.update();
  assert.equal(state.shown, "5");
  state.under = nothing; // the wire goes somewhere else now
  hint.update();
  assert.equal(state.shown, null);

  send("pointerover", wireEl("b"));
  delete state.values.b; // removed before the hint has come
  wait(500);
  hint.update();
  assert.equal(state.shown, null);
});

test("there is no hint while the mouse moves something", (t) => {
  const { state, send, wait } = createHint(t);
  send("pointerover", wireEl("a"), { buttons: 1 });
  wait(1000);
  assert.equal(state.shown, null);
  send("pointerover", createPart("data-rope-id", "a"));
  wait(1000);
  assert.equal(state.shown, null, "a cable has a hint of its own");
  send("pointerover", wireEl("a"));
  wait(500);
  assert.equal(state.shown, "1");
  send("pointerdown", wireEl("a"), { buttons: 1 });
  assert.equal(state.shown, null);
});

test("the hint of a wire stays inside of the canvas", () => {
  const size = { width: 100, height: 40 };
  const area = { left: 0, right: 1000, top: 50, bottom: 600 };
  assert.deepEqual(placeAtCursor({ x: 300, y: 300 }, size, area), { left: 314, top: 318 });
  assert.deepEqual(placeAtCursor({ x: 950, y: 590 }, size, area), { left: 836, top: 532 });
  assert.deepEqual(placeAtCursor({ x: 20, y: 60 }, { width: 990, height: 545 }, area), { left: 0, top: 50 }, "or at its left top corner");
});
