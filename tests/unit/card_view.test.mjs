import test from "node:test";
import assert from "node:assert/strict";
import { normalizeCardView } from "../../js/circuit/circuit_node.js";
import { PortFilter, isEmptyPortValue, placePortHint } from "../../js/ui/nodes/canvas/card_view.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { CircuitWorld } from "../../js/circuit/circuit_world.js";
import { createDefaultValue, createE2Table } from "../../js/wire/types.js";
import { Angle } from "../../js/world/angle.js";
import { makeVec } from "../../js/world/vector.js";
import { Entity } from "../../js/world/entities.js";

test("default values of all port types are empty", () => {
  for (const type of ["n", "s", "t", "r", "e", "xwl", "v", "xv2", "xv4", "a", "m"]) {
    assert.equal(isEmptyPortValue(createDefaultValue(type)), true, type);
  }
  assert.equal(isEmptyPortValue([0, 0, 0]), true);
  assert.equal(isEmptyPortValue(createE2Table()), true);
  assert.equal(isEmptyPortValue(Object.assign(new Entity(), { valid: false })), true);
});

test("a value that was set is not empty", () => {
  const values = [1, -0.5, "0", [0, 1], makeVec(0, 0, 2), new Angle(0, 90, 0), { ...createE2Table(), size: 1 }];
  for (const value of values) assert.equal(isEmptyPortValue(value), false, JSON.stringify(value));
});

test("a wirelink is not empty", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const screen = await world.spawnEntity("gmod_wire_consolescreen");
  assert.equal(isEmptyPortValue(screen), false);
});

test("the views show the right ports", () => {
  const filter = new PortFilter(() => 0);
  const shown = (view, value, wired) => filter.isShown(view, `${view}:${value}:${wired}`, { value, wired });
  assert.deepEqual([shown("full", 0, false), shown("full", 5, false), shown("full", 0, true)], [true, true, true]);
  assert.deepEqual([shown("compact", 0, false), shown("compact", 5, false), shown("compact", 0, true)], [false, true, true]);
  assert.deepEqual([shown("minimal", 0, false), shown("minimal", 5, false), shown("minimal", 0, true)], [false, false, true]);
});

test("a port that blinks does not disappear between the pulses", () => {
  let time = 0;
  const filter = new PortFilter(() => time);
  const isShown = (value, isBusy) => filter.isShown("compact", "chip:out:Clk", { value, wired: false }, isBusy);
  assert.equal(isShown(0), false);
  for (; time < 10000; time += 500) assert.equal(isShown(time % 1000 ? 0 : 1), true);
  time += 5000;
  assert.equal(isShown(0), false);

  // While the player types on a keyboard all its outputs are there, or its card would change with every key
  assert.equal(isShown(0, true), true);
  time += 1000;
  assert.equal(isShown(0), true);
  assert.equal(filter.isShown("minimal", "chip:out:Clk", { value: 1, wired: false }, true), false);
});

test("the hint of a port is outside of its card while there is room", () => {
  const size = { width: 100, height: 20 };
  const area = { left: 0, right: 1000 };
  const cardAt = (left) => ({ left, right: left + 10, top: 50, bottom: 60 });
  assert.deepEqual(placePortHint(cardAt(500), size, area, false), { left: 394, top: 45 });
  assert.deepEqual(placePortHint(cardAt(500), size, area, true), { left: 516, top: 45 });
  assert.equal(placePortHint(cardAt(50), size, area, false).left, 66); // an input at the left border
  assert.equal(placePortHint(cardAt(950), size, area, true).left, 844); // an output at the right one
});

test("an unknown view is the full one", () => {
  assert.equal(normalizeCardView("minimal"), "minimal");
  assert.equal(normalizeCardView("<b>"), "full");
  assert.equal(normalizeCardView(undefined), "full");
});
