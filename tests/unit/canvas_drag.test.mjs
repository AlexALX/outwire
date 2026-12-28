import test from "node:test";
import assert from "node:assert/strict";
import { CanvasDrag } from "../../js/ui/nodes/canvas/canvas_drag.js";

test("a canvas that is zoomed while it is dragged does not jump back", () => {
  const canvas = { x: 100, y: 50, k: 1 };
  const drag = new CanvasDrag();
  drag.config = { getCurrentPosition: () => canvas, getZoom: () => 1 };
  drag.events = { start() {}, translate: (x, y) => Object.assign(canvas, { x, y }), drag() {} };
  const at = (pageX, pageY) => ({ pageX, pageY, pointerType: "mouse", button: 0, preventDefault() {}, stopPropagation() {} });

  drag.move(at(5, 5));
  assert.deepEqual(canvas, { x: 100, y: 50, k: 1 }, "nothing is held yet");

  drag.down(at(10, 10));
  drag.move(at(30, 20));
  assert.deepEqual(canvas, { x: 120, y: 60, k: 1 });

  Object.assign(canvas, { x: -300, y: 400, k: 2 }); // the wheel
  drag.move(at(31, 20));
  assert.deepEqual(canvas, { x: -299, y: 400, k: 2 });
  drag.move(at(41, 25));
  assert.deepEqual(canvas, { x: -289, y: 405, k: 2 });

  drag.up(at(41, 25));
  drag.move(at(90, 90));
  assert.deepEqual(canvas, { x: -289, y: 405, k: 2 });
});
