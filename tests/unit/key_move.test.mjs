import test from "node:test";
import assert from "node:assert/strict";
import { CircuitWorld } from "../../js/circuit/circuit_world.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { KeyMove } from "../../js/ui/nodes/canvas/key_move.js";
import { createView, spawn } from "./test_view.mjs";

function createKeys(view) {
  const keys = new KeyMove(() => view.startKeyMove());
  const press = (key, options = {}) => keys.press({ key, ...options }, options.activeElement);
  const release = (key) => keys.release({ key });
  return {
    keys, press, release,
    tap(key, options) {
      press(key, options);
      release(key);
    }
  };
}

const createWorld = () => new CircuitWorld(ENTITY_CLASSES);
const getPlace = (world, { id }) => {
  const { x, y } = world.nodes.get(id).position;
  return [x, y];
};

test("arrow keys move what is selected, and everything until the last one is let go is one step for undo", async () => {
  const world = createWorld();
  const view = createView(world);
  const [a, b, other] = [await spawn(world, "button", 100, 100), await spawn(world, "button", 100, 300), await spawn(world, "button", 900, 0)];
  const { press, release, tap } = createKeys(view);
  assert.equal(press("ArrowLeft"), false, "nothing is selected");

  view.select([a, b]);
  assert.equal(press("ArrowRight"), true);
  press("ArrowRight", { repeat: true });
  press("ArrowDown");
  release("ArrowRight");
  press("Control", { ctrlKey: true });
  press("ArrowDown", { ctrlKey: true });
  assert.equal(view.history.canUndo, false, "an arrow is still held");
  release("ArrowDown");
  assert.deepEqual([a, b, other].map((entity) => getPlace(world, entity)), [[120, 111], [120, 311], [900, 0]]);

  view.select([other]);
  tap("ArrowUp");
  tap("ArrowLeft", { shiftKey: true });
  assert.deepEqual(getPlace(world, other), [850, -10]);
  for (const place of [[900, -10], [900, 0]]) {
    await view.history.undo();
    assert.deepEqual(getPlace(world, other), place);
  }
  await view.history.undo();
  assert.deepEqual([a, b].map((entity) => getPlace(world, entity)), [[100, 100], [100, 300]]);
  assert.equal(view.history.canUndo, false);
});

test("other keys end the way, and sliders and lists keep their arrows", async () => {
  const world = createWorld();
  const view = createView(world);
  const card = await spawn(world, "button", 0, 0);
  view.select([card]);
  const { keys, press } = createKeys(view);
  press("ArrowRight");
  assert.equal(press("Shift", { shiftKey: true }), false);
  assert.equal(view.history.canUndo, false);
  assert.equal(press("z", { ctrlKey: true }), false);
  assert.equal(view.history.canUndo, true);
  assert.equal(press("ArrowLeft", { altKey: true }), false, "the browser goes back");
  assert.equal(press("ArrowLeft", { activeElement: { closest: () => ({}) } }), false);
  assert.deepEqual(getPlace(world, card), [10, 0]);
  keys.end();
  assert.deepEqual(getPlace(world, card), [10, 0]);
});

test("a board moves with what is on it and does not stick to edges", async () => {
  const world = createWorld();
  const view = createView(world);
  const big = world.boards.add({ position: { x: 0, y: 0 }, width: 1200, height: 900 });
  const board = world.boards.add({ position: { x: 0, y: 100 }, width: 600, height: 400 });
  const card = await spawn(world, "button", 100, 200);
  const socket = await spawn(world, "socket", 0, 300, {}, "left");
  view.select([board]);
  const { tap } = createKeys(view);
  tap("ArrowRight");
  assert.deepEqual([board.position, big.position], [{ x: 10, y: 100 }, { x: 0, y: 0 }]);
  assert.deepEqual([card, socket].map((entity) => getPlace(world, entity)), [[110, 200], [10, 300]]);

  view.select([socket]);
  tap("ArrowRight");
  assert.deepEqual(getPlace(world, socket), [20, 300], "it leaves the edge");
});

test("a plug goes back into its socket after a short way, and a long one pulls it out", async () => {
  const world = createWorld();
  const view = createView(world);
  const socket = await spawn(world, "socket", 500, 100, {}, "left");
  const plug = await spawn(world, "plug", 0, 0, {}, "right");
  view._dock(plug, socket);
  const start = getPlace(world, plug);
  const { tap, press, release } = createKeys(view);

  view.select([socket]);
  tap("ArrowDown");
  assert.deepEqual(getPlace(world, plug), [start[0], start[1] + 10], "it goes along with its socket");
  await view.history.undo();
  assert.deepEqual(getPlace(world, plug), start);

  view.select([plug]);
  tap("ArrowLeft");
  assert.deepEqual([getPlace(world, plug), plug.linkedSocketId], [start, socket.id]);
  for (let i = 0; i < 40; i++) press("ArrowLeft");
  release("ArrowLeft");
  assert.deepEqual([getPlace(world, plug), plug.linkedSocketId], [[start[0] - 400, start[1]], null]);
  await view.history.undo();
  assert.deepEqual([getPlace(world, plug), plug.linkedSocketId], [start, socket.id]);
});
