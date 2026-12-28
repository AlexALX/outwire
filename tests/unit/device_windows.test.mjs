// Places and sizes of the windows with screens, buttons and keyboards.
import test from "node:test";
import assert from "node:assert/strict";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { getCardShape, getDeviceShape } from "../../js/ui/nodes/windows/device_content.js";
import { fitDevice, placeDevice, pullDevice } from "../../js/ui/nodes/windows/device_windows.js";

const ROOM = { width: 1000, height: 734, header: 34 };
const getShape = (name) => getDeviceShape(new (ENTITY_CLASSES.get(`gmod_wire_${name}`))({ id: name }));
const SCREEN = getShape("egp"), BUTTON = getShape("button");

test("of screens and of what the player presses only the picture is shown, of the rest the card", () => {
  for (const name of ["screen", "textscreen", "consolescreen", "digitalscreen"]) assert.equal(getShape(name), SCREEN, name);
  for (const name of ["button", "keyboard", "indicator"]) assert.ok(getShape(name).min <= getShape(name).width, name);
  assert.equal(getShape("gate"), null);
  assert.deepEqual(getCardShape({ width: 310, height: 200 }), { width: 310, height: 200, min: 150 });
  assert.equal(getCardShape({ width: 310, height: 2000 }).height, 496, "the rest is scrolled");
  assert.equal(getCardShape({ width: 310, height: 2000, picture: 699.5 }).height, 700, "but never a part of its picture");
  assert.equal(getCardShape({ width: 310, height: 2000, picture: 90 }).height, 496);
});

test("a window with a screen is always completely in the room", () => {
  assert.deepEqual(fitDevice({ x: 900, y: -20, size: 300 }, SCREEN, ROOM), { x: 700, y: 0, size: 300 });
  assert.deepEqual(fitDevice({ x: 10, y: 600, size: 300 }, SCREEN, ROOM), { x: 10, y: 400, size: 300 });
  assert.deepEqual(fitDevice({ x: 10, y: 10, size: 5000 }, SCREEN, ROOM), { x: 10, y: 0, size: 700 });
});

test("new windows are near the middle and cover others only if there is no room", () => {
  const first = placeDevice([], SCREEN, ROOM);
  assert.deepEqual(first, { x: 255, y: 105, size: 490 });
  const box = { x: 255, y: 105, width: 490, height: 524 };
  const second = placeDevice([box], SCREEN, ROOM);
  assert.deepEqual(second, { x: 287, y: 137, size: 490 });
  assert.deepEqual(placeDevice([box, { ...box, x: 287, y: 137 }], SCREEN, ROOM), { x: 319, y: 169, size: 490 });
  assert.equal(placeDevice([], SCREEN, { width: 390, height: 844, header: 44 }).size, 390);

  assert.deepEqual(placeDevice([], BUTTON, ROOM), { x: 400, y: 310, size: 200 });
  const { x, y, size } = placeDevice([box], BUTTON, ROOM);
  assert.equal(size, 200);
  assert.ok(x >= 0 && x + 200 <= 1000 && y >= 0 && y + 114 <= 734);
  assert.ok(x + 200 <= 255 || x >= 745 || y + 114 <= 105 || y >= 629, "beside the screen");
});

test("a pulled window keeps its shape and its other side stays where it is", () => {
  const box = { x: 100, y: 100, size: 300 };
  assert.deepEqual(pullDevice(box, "e", 50, 999, SCREEN, ROOM), { x: 100, y: 100, size: 350 });
  assert.deepEqual(pullDevice(box, "s", 999, 50, SCREEN, ROOM), { x: 100, y: 100, size: 350 });
  assert.deepEqual(pullDevice(box, "se", 20, 50, SCREEN, ROOM), { x: 100, y: 100, size: 350 });
  assert.deepEqual(pullDevice(box, "sw", -40, 0, SCREEN, ROOM), { x: 60, y: 100, size: 340 });
  assert.deepEqual(pullDevice(box, "sw", 40, 0, SCREEN, ROOM), { x: 140, y: 100, size: 260 });
  assert.deepEqual(pullDevice(box, "w", 999, 0, SCREEN, ROOM), { x: 260, y: 100, size: 140 });
  assert.deepEqual(pullDevice(box, "w", -999, 0, SCREEN, ROOM), { x: 0, y: 100, size: 400 }, "not over the edge of the page");
  assert.deepEqual(pullDevice(box, "e", 9999, 0, SCREEN, ROOM), { x: 100, y: 100, size: 600 });
  assert.deepEqual(pullDevice({ x: 0, y: 0, size: 200 }, "s", 0, 40, BUTTON, ROOM), { x: 0, y: 0, size: 300 });
});
