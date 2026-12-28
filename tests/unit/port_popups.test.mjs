import test from "node:test";
import assert from "node:assert/strict";
import { findFreeTop } from "../../js/ui/nodes/canvas/port_popups.js";

const area = { left: 0, top: 0, right: 1000, bottom: 600 };
const box = (left, top) => ({ left, top, width: 250, height: 80 });

test("the value of a port does not cover those that are open", () => {
  assert.equal(findFreeTop(box(100, 200), [], area), 200);
  assert.equal(findFreeTop(box(100, 200), [box(400, 200)], area), 200, "that one is beside it");
  assert.equal(findFreeTop(box(100, 200), [box(100, 180)], area), 266, "below it, with a gap");
  assert.equal(findFreeTop(box(100, 200), [box(100, 220)], area), 134, "above it is nearer");
  assert.equal(findFreeTop(box(100, 200), [box(100, 180), box(100, 266)], area), 94, "the next free place");
});

test("a value stays where it is when there is no room around it", () => {
  assert.equal(findFreeTop(box(100, 20), [box(100, 20)], { ...area, bottom: 110 }), 20);
  assert.equal(findFreeTop(box(100, 20), [box(100, 30)], area), 116, "there is no room above it");
});
