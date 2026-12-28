// What the menus of nodes and of the scene have in common.
import test from "node:test";
import assert from "node:assert/strict";
import { cleanItems } from "../../js/ui/common/action_menu.js";
import { releaseCapture } from "../../js/ui/common/pointers.js";

test("a menu has no lines at its ends and never two beside each other", () => {
  const [a, b] = [{ title: "a" }, { title: "b" }];
  assert.deepEqual(cleanItems([null, a, null, null, b, null]), [a, null, b]);
  assert.deepEqual(cleanItems([null]), []);
});

test("what has caught a finger lets it go when a menu opens, but not what is around", () => {
  const released = [];
  const create = (name, parentElement, id) => ({
    name, parentElement, hasPointerCapture: (other) => other === id, releasePointerCapture: () => released.push(name)
  });
  const root = create("root", null, 5), cover = create("cover", root, 5), edge = create("edge", cover, 6);
  releaseCapture({ target: edge, pointerId: 5 }, root);
  assert.deepEqual(released, ["cover"]);
});
