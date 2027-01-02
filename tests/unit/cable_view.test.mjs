import test from "node:test";
import assert from "node:assert/strict";
import { exportBlueprint } from "../../js/circuit/blueprint.js";
import { UNITS_PER_PIXEL } from "../../js/circuit/circuit_node.js";
import { ROPE_LENGTH, ROPE_STRETCH } from "../../js/libs/alx_pc/cables.js";
import { CircuitWorld } from "../../js/circuit/circuit_world.js";
import { canHaveCable, CONNECTOR_TYPES } from "../../js/libs/alx_pc/connector_types.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { getCurve, getRopePath, getSag, RopeSwing } from "../../js/ui/nodes/cables/cable_rope.js";
import { CABLE_HINT, getCableTexts } from "../../js/ui/nodes/cables/cable_hint.js";
import { CABLE_COLORS, drawCableEnd, drawCordRoot, drawRope, getCableEndWidth } from "../../js/ui/nodes/cables/cable_shapes.js";
import { CONNECTOR_GAP } from "../../js/ui/nodes/cables/connector_shapes.js";
import { createView, press, spawn } from "./test_view.mjs";

const start = { x: 0, y: 0, direction: 1 };
const end = { x: 400, y: 100, direction: -1 };

test("a cable that is longer than the way hangs down, a stretched one is a smooth line", () => {
  const curve = getCurve(start, end);
  assert.deepEqual([curve.points[0], curve.points.at(-1)], [{ x: 0, y: 0 }, { x: 400, y: 100 }]);
  assert.ok(curve.length > Math.hypot(400, 100) && curve.length < 500);
  assert.equal(getSag(curve.length, curve.length), 0);
  assert.equal(getSag(100, curve.length), 0);
  const sags = [450, 500, 5000].map((length) => getSag(length, curve.length));
  assert.ok(sags[0] > 0 && sags[0] < sags[1] && sags[1] < sags[2]);
  assert.equal(getSag(5000, 1000), 170, "it does not hang down to the end of the canvas");

  const getPoints = (offset) => getRopePath(curve, offset).slice(1).split("L").map((point) => point.split(",").map(Number));
  const [straight, hanging] = [getPoints({ x: 0, y: 0 }), getPoints({ x: 0, y: 80 })];
  assert.deepEqual([hanging[0], hanging.at(-1)], [[0, 0], [400, 100]], "the ends stay in their connectors");
  assert.ok(Math.abs(hanging[20][1] - straight[20][1] - 80) < 0.2);
});

test("a cable swings when an end moves and comes to rest", () => {
  const swing = new RopeSwing(100);
  assert.equal(swing.isMoving, false);
  swing.move({ x: 60, y: 0 }, 90);
  assert.ok(swing.offset.x < 0, "its middle stays behind");
  let ms = 0;
  for (; swing.isMoving && ms < 10_000; ms += 16) swing.swing(16);
  assert.ok(ms > 200 && ms < 4000, `${ms} ms`);
  assert.deepEqual(swing.offset, { x: 0, y: 90 });

  // As far in the same time, whatever the screen shows per second
  const [fast, slow] = [new RopeSwing(100), new RopeSwing(100)];
  for (const each of [fast, slow]) each.move({ x: 60, y: 20 }, 50);
  for (let i = 0; i < 21; i++) fast.swing(5);
  for (let i = 0; i < 5; i++) slow.swing(21);
  assert.ok(Math.abs(fast.offset.x - slow.offset.x) < 0.01 && Math.abs(fast.offset.y - slow.offset.y) < 0.01);

  const tight = new RopeSwing(0);
  tight.move({ x: 60, y: 20 }, 0);
  assert.deepEqual(tight.offset, { x: 0, y: 0 });
});

test("every type that can have a cable has a picture for it", () => {
  const types = ["", ...Object.keys(CONNECTOR_TYPES).filter(canHaveCable)];
  assert.equal(types.length, Object.keys(CONNECTOR_TYPES).length - 2);
  const pictures = types.flatMap((type) => {
    assert.ok(getCableEndWidth(type) > 0, type);
    return [drawCableEnd(type), drawCordRoot(type, ""), drawRope(type, "", false), drawRope(type, CABLE_COLORS[0], true)];
  });
  assert.ok(pictures.every((svg) => !/undefined|NaN/.test(svg)));
  assert.equal(new Set(types.map(drawCableEnd)).size, types.length);
});

test("the ends of a cable stand at the connectors of their sockets", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  const plugs = await world.cables.create({ x: 0, y: 0 }, { connector: "hdmi" });
  const [right, left] = [await spawn(world, "socket", 1000, 0, { connector: "hdmi" }), await spawn(world, "socket", 2000, 0, { connector: "hdmi" }, "left")];
  assert.deepEqual(plugs.map(({ id }) => world.nodes.get(id).connectorSide), ["left", "right"]);
  view._dock(plugs[0], right);
  view._dock(plugs[1], left);
  const getState = () => plugs.map(({ id }) => {
    const { position, connectorSide } = world.nodes.get(id);
    return [position.x, position.y, connectorSide];
  });
  const width = getCableEndWidth("hdmi");
  assert.deepEqual(getState(), [[1230 + CONNECTOR_GAP, 23, "left"], [2000 - CONNECTOR_GAP - width, 23, "right"]]);
  assert.deepEqual(plugs.map(({ id }) => view._getCableEnd(id)), [
    { x: 1246 + width, y: 40, direction: 1 }, { x: 1984 - width, y: 40, direction: -1 }
  ]);

  // Another type for one end is one for both, and the wider connectors stay in their places
  view.changeConnector(right, "usb");
  assert.equal(left.config.connector, "usb");
  assert.deepEqual(getState(), [[1246, 23, "left"], [1984 - getCableEndWidth("usb"), 23, "right"]]);
});

test("a plug of a cable gets its place again when it becomes a card", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  const [plug] = await world.cables.create({ x: 0, y: 0 });
  const socket = await spawn(world, "socket", 1000, 0);
  view._dock(plug, socket);
  const getPlace = () => world.nodes.get(plug.id).position;
  assert.deepEqual(getPlace(), { x: 1246, y: 23 });
  const show = (cardView) => {
    const node = world.nodes.get(plug.id);
    view.refreshReadouts = () => node.setProps({ cardView });
    view._updateNodeCard(node);
  };
  show("full");
  assert.deepEqual(getPlace(), { x: 1246, y: 0 }, "as any plug");
  show("minimal");
  assert.deepEqual(getPlace(), { x: 1246, y: 23 });
});

test("ends without a card belong to their cable", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  view.onSelect = () => {};
  const [plug, other] = await world.cables.create({ x: 0, y: 0 });
  assert.deepEqual(view.withCableEnds([plug]), [plug, other]);
  assert.deepEqual(view.withCableEnds([other, plug]), [other, plug]);

  world.updateNode(other.id, { cardView: "full" });
  assert.deepEqual(view.withCableEnds([plug]), [plug]);
  assert.deepEqual(view.withCableEnds([other]), [other, plug]);

  view.removeCable(world.cables.get(plug.id));
  assert.deepEqual([...world.entities.values()], [other]);
  assert.deepEqual(world.cables.getAll(), []);
});

/** The ropes as a blueprint has them, without the numbers of the constraints. */
const getRopes = (world) => exportBlueprint(world).constraints ?? [];

test("two plugs with cards get a rope and stay when it is removed", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  view.onSelect = () => {};
  const [plug, other] = [await spawn(world, "plug", 0, 0), await spawn(world, "plug", 1730, 0, {}, "right")];
  await view.addRope(plug, other);
  const [rope] = getRopes(world);
  assert.deepEqual([rope.entities, [...view.selectedIds]], [[plug.id, other.id], [plug.id, other.id]]);
  const pixels = rope.length / UNITS_PER_PIXEL;
  assert.ok(pixels > 1500 && pixels < 1900, "it hangs down a bit, also between plugs that are far from each other");
  for (const remove of [() => view.removeCable(world.cables.get(plug.id)), () => view.removeRope(other)]) {
    remove();
    assert.deepEqual([world.entities.size, getRopes(world)], [2, []]);
    await view.history.undo();
    assert.deepEqual(getRopes(world), [rope]);
  }
  await view.history.undo();
  assert.deepEqual([world.entities.size, getRopes(world)], [2, []]);
});

test("a rope for one plug brings another plug like it", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  const config = { connector: "usb", arrayInput: true, socketKey: "x" };
  const [plug, socket] = [await spawn(world, "plug", 0, 0, config, "right"), await spawn(world, "socket", -500, 0, config, "left")];
  await Promise.all([view.addRope(plug), view.addRope(plug)]); // a double click
  assert.equal(world.entities.size, 3);
  const other = world.cables.getOther(plug.id);
  assert.deepEqual(other.config, config);
  const getNode = ({ id }) => {
    const { position, connectorSide, cardView } = world.nodes.get(id);
    return [position, connectorSide, cardView];
  };
  assert.deepEqual(getNode(other), [{ x: -200 - 230, y: 0 }, "left", "full"], "it looks like the first one");
  assert.equal(world.cables.get(plug.id).length, ROPE_LENGTH.usual);

  // One step back and forward
  await view.history.undo();
  assert.deepEqual([...world.entities.values()], [plug, socket]);
  await view.history.redo();
  assert.deepEqual([world.entities.size, getRopes(world).length], [3, 1]);
  await view.addRope(plug);
  assert.equal(world.entities.size, 3, "it has one already");
  const board = await spawn(world, "plug", 0, 0, { connector: "pci" });
  await view.addRope(board);
  assert.equal(world.entities.size, 4, "boards have none");

  // Without wires and in the minimal view it was only a card because it had no rope
  view.removeRope(plug);
  world.updateNode(plug.id, { cardView: "minimal" });
  world.setConnectorSide(plug.id, "right");
  view._dock(plug, socket);
  const { x, y } = world.nodes.get(plug.id).position;
  await view.addRope(plug);
  assert.notDeepEqual(world.nodes.get(plug.id).position, { x, y }, "as a cable it stands closer to the socket");
  const end = view._getCableEnd(plug.id);
  const place = { x: end.x - 200 - getCableEndWidth("usb"), y: end.y - 17 };
  assert.deepEqual(getNode(world.cables.getOther(plug.id)), [place, "left", "minimal"], "both are only connectors");
  await view.history.undo();
  assert.deepEqual(world.nodes.get(plug.id).position, { x, y });
});

test("a plug without wires loses its card when it gets a cable, and stays in its socket", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  const [socket, plug, other] = [await spawn(world, "socket", 1000, 0), await spawn(world, "plug", 1288, 0), await spawn(world, "plug", 2000, 0)];
  const [farSocket, farPlug] = [await spawn(world, "socket", 5000, 0), await spawn(world, "plug", 7000, 0)];
  const getPlaces = () => [plug, other, farPlug].map(({ id }) => world.nodes.get(id).position);
  for (const { id } of [plug, other, farPlug]) world.updateNode(id, { cardView: "minimal" });
  world.linkPlug(socket.id, plug.id);
  world.linkPlug(farSocket.id, farPlug.id);
  const before = getPlaces();
  await view.addRope(plug, other);
  assert.deepEqual(getPlaces(), [{ x: 1246, y: 23 }, before[1], before[2]]);
  await view.history.undo();
  assert.deepEqual(getPlaces(), before);

  // One that does not stand at its socket stays where it is
  await view.addRope(farPlug, other);
  assert.deepEqual(getPlaces(), before);
});

test("the dragged end of a cable looks away from the other one", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  const [plug, other] = await world.cables.create({ x: 0, y: 0 });
  const getSides = () => [plug, other].map(({ id }) => world.nodes.get(id).connectorSide);
  world.updateNode(other.id, { position: { x: -300, y: 0 } });
  view._turnCableEnd(other);
  assert.deepEqual(getSides(), ["left", "left"]);
  view._turnCableEnd(other, await spawn(world, "socket", -400, 0, {}, "left"));
  assert.deepEqual(getSides(), ["left", "right"]);
});

/** Two sockets far from each other with a cable between them, of which only one end may be plugged in. */
async function createDevices(view, { isPlugged = true } = {}) {
  const { world } = view;
  const [left, right] = [await spawn(world, "socket", 0, 0), await spawn(world, "socket", 800, 0, {}, "left")];
  const plugs = await world.cables.create({ x: 0, y: 0 });
  view._dock(plugs[0], left);
  if (isPlugged) view._dock(plugs[1], right);
  else world.updateNode(plugs[1].id, { position: { x: 600, y: 300 } });
  return { left, right, plugs, rope: world.cables.get(plugs[0].id) };
}

const getWay = (view, plugs) => {
  const [a, b] = plugs.map(({ id }) => view._getCableEnd(id));
  return Math.hypot(a.x - b.x, a.y - b.y);
};

test("a cable is dragged as a whole by its rope, and by an end when both are selected", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  const plugs = await world.cables.create({ x: 0, y: 0 });
  const rope = world.cables.get(plugs[0].id);
  const getPlaces = () => plugs.map(({ id }) => Object.values(world.nodes.get(id).position));
  const before = getPlaces();

  const click = press(view, rope);
  click.move(2, 1);
  click.release();
  assert.deepEqual([getPlaces(), view.getSelectedEntities()], [before, plugs]);

  const byRope = press(view, rope);
  byRope.move(500, 300);
  byRope.move(3000, 40);
  byRope.release();
  assert.deepEqual(getPlaces(), [[3000, 40], [3290, 56]], "its length does not matter when both ends move");
  assert.deepEqual(plugs[1].worldOrigin.slice(0, 2), [6580, -112], "the entities follow");
  await view.history.undo();
  assert.deepEqual(getPlaces(), before, "it was one step");

  view.select(plugs);
  const byEnd = press(view, plugs[1]);
  byEnd.move(100, 50);
  byEnd.release();
  assert.deepEqual(getPlaces(), [[100, 50], [390, 66]]);

  // A click takes only this end
  press(view, plugs[1]).release();
  assert.deepEqual(view.getSelectedEntities(), [plugs[1]]);
  const alone = press(view, plugs[1]);
  alone.move(0, 100);
  alone.release();
  assert.deepEqual(getPlaces(), [[100, 50], [390, 166]]);

  // With other cards it is one of the group, whatever the mouse holds
  const button = await spawn(world, "button", 500, 0);
  view.select([...plugs, button]);
  const group = press(view, rope);
  group.move(10, 10);
  group.release();
  assert.deepEqual([getPlaces(), world.nodes.get(button.id).position], [[[110, 60], [400, 176]], { x: 510, y: 10 }]);
  assert.equal(view.selectedIds.size, 3);
});

test("ends in sockets stay there while the rest of the cable is dragged", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  const { left, right, plugs, rope } = await createDevices(view, { isPlugged: false });
  const docked = world.nodes.get(plugs[0].id).position;
  for (const target of [rope, plugs[1]]) {
    const before = world.nodes.get(plugs[1].id).position;
    const drag = press(view, target);
    drag.move(-40, 20);
    drag.release();
    assert.deepEqual(world.nodes.get(plugs[1].id).position, { x: before.x - 40, y: before.y + 20 });
    assert.deepEqual([world.nodes.get(plugs[0].id).position, plugs[0].linkedSocketId], [docked, left.id]);
    assert.equal(view.selectedIds.size, 2);
  }

  // The end under the mouse clicks into a socket although the whole cable is selected
  world.cables.setLook(plugs[0].id, { length: 4000 });
  const { x, y } = world.nodes.get(plugs[1].id).position;
  const plugIn = press(view, plugs[1]);
  plugIn.move(740 - x, 30 - y);
  plugIn.release();
  assert.equal(plugs[1].linkedSocketId, right.id);

  // Both are plugged in: pulled a bit they go back, pulled hard they come out
  const places = plugs.map(({ id }) => world.nodes.get(id).position);
  const pull = press(view, rope);
  pull.move(0, 40);
  pull.release();
  assert.deepEqual(plugs.map(({ id }) => world.nodes.get(id).position), places);
  const pullHard = press(view, rope);
  pullHard.move(0, 200);
  pullHard.release();
  assert.deepEqual(plugs.map(({ linkedSocketId }) => linkedSocketId), [null, null]);
  await view.history.undo();
  assert.deepEqual(plugs.map(({ linkedSocketId }) => linkedSocketId), [left.id, right.id]);
});

test("the ends of a cable that is held by its rope go into sockets", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  const { left, right, plugs, rope } = await createDevices(view, { isPlugged: false });
  world.cables.setLook(plugs[0].id, { length: 4000 });
  const getHosts = () => plugs.map(({ linkedSocketId }) => linkedSocketId);
  const getPosition = ({ id }) => world.nodes.get(id).position;
  const lines = [];
  view._snapGuide = { setAttribute: (name, line) => lines.push(line) };

  // One end is in a socket already, the other one follows the mouse
  world.updateNode(plugs[1].id, { position: { x: 500, y: 300 }, side: "left" });
  const place = view._plugDocks.getPlace(right, plugs[1]);
  const one = press(view, rope);
  one.move(place.x - 500 - 20, place.y - 300 + 10);
  assert.deepEqual([getHosts(), world.nodes.get(plugs[1].id).connectorSide], [[left.id, null], "right"], "it turns to the socket");
  assert.match(lines.at(-1), /^M[^M]+$/);
  one.release();
  assert.deepEqual([getHosts(), getPosition(plugs[1])], [[left.id, right.id], place]);
  await view.history.undo();
  assert.deepEqual([getHosts(), getPosition(plugs[1])], [[left.id, null], { x: 500, y: 300 }], "it was one step");

  // Both ends are loose, and each of them finds a socket of its own
  const others = [await spawn(world, "socket", 0, 1000), await spawn(world, "socket", 1000, 1020, {}, "left")];
  world.unlinkPlugByPlugId(plugs[0].id);
  const places = others.map((socket, i) => view._plugDocks.getPlace(socket, plugs[i]));
  plugs.forEach(({ id }, i) => world.updateNode(id, { position: { x: places[i].x + 10 * i, y: places[i].y + 500 } }));
  const both = press(view, rope);
  both.move(5, -490);
  assert.match(lines.at(-1), /^M[^M]+M[^M]+$/);
  both.release();
  assert.deepEqual([getHosts(), plugs.map(getPosition)], [others.map(({ id }) => id), places]);
  await view.history.undo();

  // The rope lets only one of them in, and the other one stays where it is
  world.updateNode(others[1].id, { position: { x: 1060, y: 1020 } });
  for (const socket of others) socket.cooldownUntil = 0;
  const start = plugs.map(getPosition);
  world.cables.setLook(plugs[0].id, { length: (getWay(view, plugs) + 12) * UNITS_PER_PIXEL / ROPE_STRETCH });
  const short = press(view, rope);
  short.move(0, -500);
  short.release();
  assert.deepEqual(getHosts(), [others[0].id, null]);
  assert.deepEqual(getPosition(plugs[1]), { x: start[1].x, y: start[1].y - 500 });
});

test("the plug of a cord that is held by its rope goes into a socket", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  const socket = await spawn(world, "socket", 0, 0);
  await view.addRope(socket);
  const plug = world.cables.getCordPlug(socket.id);
  const other = await spawn(world, "socket", 700, 0, {}, "left");
  const { x, y } = world.nodes.get(plug.id).position;
  const place = view._plugDocks.getPlace(other, plug);
  const drag = press(view, world.cables.get(plug.id));
  drag.move(place.x - x - 10, place.y - y);
  drag.release();
  assert.deepEqual([plug.linkedSocketId, world.nodes.get(plug.id).position], [other.id, place]);
});

test("the end of a cable stops where its rope ends", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  const { plugs, rope } = await createDevices(view, { isPlugged: false });
  view.select([plugs[1]]);
  const reach = rope.length / UNITS_PER_PIXEL * ROPE_STRETCH;
  const start = world.nodes.get(plugs[1].id).position;
  const drag = press(view, plugs[1]);
  for (const place of [[900, 0], [3000, 1000], [3000, 1010], [2000, 5000]]) {
    drag.move(...place);
    assert.ok(Math.abs(getWay(view, plugs) - reach) < 1.5, `${getWay(view, plugs)} of ${reach}`);
  }
  drag.move(-30, 10);
  assert.deepEqual(world.nodes.get(plugs[1].id).position, { x: start.x - 30, y: start.y + 10 }, "it is at the mouse again");
  drag.release();

  // Turned cards can be too far apart, and they can get nearer again
  world.updateNode(plugs[1].id, { position: { x: 5000, y: 0 } });
  const back = press(view, plugs[1]);
  back.move(-100, 0);
  assert.equal(world.nodes.get(plugs[1].id).position.x, 4900);
  back.move(0, 0);
  assert.ok(Math.abs(getWay(view, plugs) - reach) < 1.5);
  back.release();
});

test("a socket that is dragged too far away loses the plug of a cable", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  const { left, right, plugs } = await createDevices(view);
  const usual = await spawn(world, "plug", 1000, 1000);
  const usualSocket = await spawn(world, "socket", 700, 1000);
  view._dock(usual, usualSocket);
  const getState = () => [left, right, ...plugs].map(({ id, linkedPlugId, linkedSocketId }) => (
    [Object.values(world.nodes.get(id).position), linkedPlugId ?? linkedSocketId]
  ));
  world.cables.setLook(plugs[0].id, { length: 1000 });
  const before = getState();

  view.select([right, usualSocket]);
  const drag = press(view, right);
  drag.move(60, 0);
  assert.equal(plugs[1].linkedSocketId, right.id);
  const last = world.nodes.get(plugs[1].id).position;
  drag.move(300, 0);
  drag.move(400, 0);
  drag.release();
  assert.deepEqual([plugs[1].linkedSocketId, right.linkedPlugId], [null, null]);
  const lost = world.nodes.get(plugs[1].id).position;
  assert.deepEqual(lost, { x: last.x - 36, y: last.y }, "it springs back from where the rope has held it");
  assert.deepEqual(plugs[1].worldOrigin.slice(0, 2), [lost.x * UNITS_PER_PIXEL, -lost.y * UNITS_PER_PIXEL]);
  assert.equal(world.nodes.get(right.id).position.x, 1200);
  assert.equal(usual.linkedSocketId, usualSocket.id, "a plug without a rope goes along");
  assert.equal(plugs[0].linkedSocketId, left.id);
  const after = getState();
  await view.history.undo();
  assert.deepEqual(getState(), before);
  await view.history.redo();
  assert.deepEqual(getState(), after);
  await view.history.undo();

  // Both devices move: the way of the cable stays the same
  view.select([left, right]);
  const both = press(view, left);
  both.move(5000, 0);
  both.release();
  assert.deepEqual([plugs[0].linkedSocketId, plugs[1].linkedSocketId], [left.id, right.id]);
});

/** Watches what is marked as too short. @returns {() => [string[], string]} ids of the plugs, and the lines to their sockets */
function watchShortRopes(view) {
  let lines = "";
  view._blockedGuide = { setAttribute: (name, value) => { lines = value; } };
  const createCard = () => {
    const classes = new Set();
    const add = (name) => classes.add(name);
    const remove = (...names) => names.forEach((name) => classes.delete(name));
    return { classList: { add, remove, toggle: (name, isOn) => (isOn ? add : remove)(name), contains: (name) => classes.has(name) } };
  };
  view.cardEls = new Map([...view.world.entities.keys()].map((id) => [id, createCard()]));
  return () => [[...view.cardEls].filter(([, { classList }]) => classList.contains("is-rope-short")).map(([id]) => id), lines];
}

test("a rope that is too short is shown, and its plug goes in again when the socket comes back", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  const { right, plugs } = await createDevices(view);
  world.cables.setLook(plugs[0].id, { length: 1000 }); // the socket can go 60 pixels to the right
  const getShort = watchShortRopes(view);
  const nothing = [[], ""];
  const getX = () => world.nodes.get(plugs[1].id).position.x;
  const before = getX();

  const drag = press(view, right);
  drag.move(55, 0);
  assert.deepEqual([getShort(), plugs[1].linkedSocketId], [nothing, right.id]);
  for (const x of [70, 150, 2000, 70]) {
    drag.move(x, 0);
    const { x: tipX, y } = view._getConnector(plugs[1].id);
    assert.deepEqual(getShort(), [[plugs[1].id], `M${tipX},${y}L${800 + x},40`], "from the plug to the socket that it was in");
    assert.deepEqual([view._snapCandidate, plugs[1].linkedSocketId], [null, null]);
  }
  assert.ok(getX() < before + 25, "it does not look as if it was still plugged in");
  drag.release();
  assert.deepEqual([getShort(), plugs[1].linkedSocketId], [nothing, null]);

  // Near enough, but the rope does not reach it
  const near = press(view, right);
  near.move(-3, 0);
  assert.deepEqual([getShort()[0], view._snapCandidate], [[plugs[1].id], null]);
  near.move(-15, 0);
  assert.deepEqual([getShort(), view._snapCandidate], [nothing, { docked: plugs[1], host: right }]);
  near.release();
  assert.deepEqual([plugs[1].linkedSocketId, getX()], [right.id, before + 55]);

  // All on one way
  const again = press(view, right);
  again.move(30, 0);
  assert.equal(plugs[1].linkedSocketId, null);
  again.move(0, 0);
  again.release();
  assert.deepEqual([plugs[1].linkedSocketId, getX()], [right.id, before + 55]);

  // The mouse wants to bring a plug farther than its rope goes
  view.select([plugs[1]]);
  const pull = press(view, plugs[1]);
  pull.move(1000, 0);
  assert.deepEqual(getShort(), [[plugs[1].id], ""]);
  pull.move(-150, 0);
  assert.deepEqual(getShort(), nothing);
  right.cooldownUntil = 0;
  pull.move(30, 5);
  assert.deepEqual([getShort(), view._snapCandidate], [nothing, { docked: plugs[1], host: right }], "farther than its socket is no problem");
  pull.release();
});

test("sockets that are dragged with others take back the plugs that they have lost on the way", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  const { right, plugs } = await createDevices(view);
  const [button, stranger] = [await spawn(world, "button", 800, 500), await spawn(world, "plug", 560, 1000)];
  const second = await spawn(world, "socket", 800, 1000, {}, "left");
  world.cables.setLook(plugs[0].id, { length: 1000 });
  const getShort = watchShortRopes(view);
  view.select([right, second, button]);
  const drag = press(view, right);
  drag.move(400, 0);
  assert.deepEqual([plugs[1].linkedSocketId, getShort()[0]], [null, [plugs[1].id]]);
  drag.move(5, 0);
  assert.deepEqual([view._snapCandidate?.docked, getShort()], [plugs[1], [[], ""]]);
  drag.release();
  assert.deepEqual([right.linkedPlugId, second.linkedPlugId], [plugs[1].id, null], "a group does not take other plugs");
  assert.equal(stranger.linkedSocketId, null);
  await view.history.undo();
  assert.deepEqual([right.linkedPlugId, world.nodes.get(right.id).position.x], [plugs[1].id, 800], "it was one step");
});

test("a socket takes a free plug that it is dropped at", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  const [socket, plug, button] = [await spawn(world, "socket", 0, 0), await spawn(world, "plug", 1000, 20, {}, "right"), await spawn(world, "button", 0, 500)];
  const getState = () => [socket, plug].map(({ id }) => {
    const { position: { x, y }, connectorSide } = world.nodes.get(id);
    return [x, y, connectorSide];
  });
  const before = getState();
  const drag = (entity, x, y) => {
    const mouse = press(view, entity);
    mouse.move(x, y);
    assert.equal(plug.linkedSocketId, null, "not before the drop");
    mouse.release();
  };

  drag(socket, 500, 0);
  assert.equal(plug.linkedSocketId, null, "too far away");
  await view.history.undo();
  drag(socket, 740, 0);
  assert.equal(plug.linkedSocketId, socket.id);
  const after = getState();
  assert.deepEqual(after, [[740, 0, "right"], [986, 0, "left"]], "the plug comes to the socket and turns");
  assert.deepEqual(plug.worldOrigin.slice(0, 2), [1972, 0]);
  await view.history.undo();
  assert.deepEqual([getState(), plug.linkedSocketId], [before, null], "it was one step");
  await view.history.redo();
  assert.deepEqual([getState(), plug.linkedSocketId], [after, socket.id]);
  await view.history.undo();
  socket.cooldownUntil = 0;

  // Only a single card, and only what fits
  view.select([socket, button]);
  drag(socket, 740, 0);
  assert.equal(plug.linkedSocketId, null);
  await view.history.undo();
  view.select([]);
  plug.updateConfig({ socketKey: "other" }, world);
  drag(socket, 740, 0);
  assert.equal(plug.linkedSocketId, null);
});

test("a socket and a plug click together only if they are the nearest ones for each other", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  const socket = await spawn(world, "socket", 0, 0);
  const [far, near] = [await spawn(world, "plug", 288, 60), await spawn(world, "plug", 288, 30)];
  assert.equal(view._plugDocks.findPlug(socket), near);
  await spawn(world, "socket", 0, 35);
  assert.equal(view._plugDocks.findPlug(socket), null, "it belongs to the other socket");
  world.removeEntity(near.id);
  assert.equal(view._plugDocks.findPlug(socket), null);
  world.updateNode(far.id, { position: { x: 288, y: 10 } });
  assert.equal(view._plugDocks.findPlug(socket), far);
});

test("a plug only clicks into a socket that its rope reaches", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  const { right, plugs } = await createDevices(view, { isPlugged: false });
  const { x, y } = view._plugDocks.getPlace(right, plugs[1]);
  world.updateNode(plugs[1].id, { position: { x: x - 30, y } });
  const layout = view._boardDocks.look();
  const findSnaps = () => [right, plugs[1]].map((entity) => view._findSnap(entity, layout));
  const snap = { docked: plugs[1], host: right };
  assert.deepEqual(findSnaps(), [snap, snap]);
  const reach = getWay(view, plugs) + 20;
  world.cables.setLook(plugs[1].id, { length: reach * UNITS_PER_PIXEL / ROPE_STRETCH });
  assert.deepEqual(findSnaps(), [null, null], "10 pixels are missing");
  assert.deepEqual([right, plugs[1]].map((entity) => view._findSnap(entity, layout, true)), [snap, snap], "it is shown why");
  view._isPullingCable = true;
  assert.deepEqual(findSnaps(), [snap, snap], "a new cable gets as long as it has to be");
});

test("a rope does not get shorter than the way between its ends", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  const { plugs, rope } = await createDevices(view);
  const shortest = Math.ceil(getWay(view, plugs) * UNITS_PER_PIXEL / ROPE_STRETCH);
  view.setRopeLook(plugs[1], { length: 300, color: "#112233" });
  assert.deepEqual([rope.length, rope.color], [shortest, "#112233"]);
  view.setRopeLook(plugs[0], { length: 20_000 });
  assert.equal(rope.length, 20_000);
  view.setRopeLook(plugs[0], { color: "" });
  assert.deepEqual([rope.length, rope.color], [20_000, ""]);
  view.setRopeLook(plugs[0], { length: 1e6 });
  assert.equal(rope.length, ROPE_LENGTH.max);
});

/** A socket with a cord whose plug is in another socket, which is 400 pixels to the right of it. */
async function createCorded(view, config = {}) {
  const { world } = view;
  const [socket, farSocket] = [await spawn(world, "socket", 0, 0, config), await spawn(world, "socket", 630, 0, config, "left")];
  await view.addRope(socket);
  const plug = world.cables.getCordPlug(socket.id);
  view._dock(plug, farSocket);
  return { socket, plug, farSocket };
}

test("a socket gets a cord with a plug like it", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  const config = { connector: "ps2", socketKey: "keyboard", arrayInput: true };
  const [right, left] = [await spawn(world, "socket", 0, 0, config), await spawn(world, "socket", 2000, 0, config, "left")];
  for (const [socket, side] of [[right, "right"], [left, "left"]]) {
    await view.addRope(socket);
    const plug = world.cables.getCordPlug(socket.id);
    const { connectorSide, cardView } = world.nodes.get(plug.id);
    assert.deepEqual([connectorSide, cardView], [side, "minimal"], "it looks away from the card");
    assert.deepEqual([plug.config.connector, plug.config.socketKey, plug.config.arrayInput], ["ps2", "keyboard", true]);
    const [end, root] = [plug, socket].map(({ id }) => view._getCableEnd(id));
    assert.deepEqual([root.x, root.y, root.direction], side === "right" ? [230, 40, 1] : [2000, 40, -1]);
    assert.deepEqual([end.x - root.x, end.y, end.direction], [root.direction * 200, 40, -root.direction]);
    assert.deepEqual(view.getSelectedEntities(), [socket]);
    await view.addRope(socket);
    assert.equal(world.cables.getCordPlug(socket.id), plug, "it has only one");
  }
  await view.history.undo();
  assert.deepEqual([world.entities.size, world.cables.get(left.id)], [3, null]);
  await view.history.redo();
  assert.equal(world.cables.getCordPlug(left.id).config.socketKey, "keyboard");
});

test("a socket and its cord are one thing", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  const { socket, plug, farSocket } = await createCorded(view);
  assert.deepEqual(view.withCableEnds([socket]), [socket, plug]);
  assert.deepEqual(view.withCableEnds([plug]), [plug, socket]);
  assert.deepEqual(view.withCableEnds([farSocket]), [farSocket]);
  world.updateNode(plug.id, { cardView: "full" });
  assert.deepEqual(view.withCableEnds([socket]), [socket, plug]);
  world.updateNode(plug.id, { cardView: "minimal" });

  view.removeCable(world.cables.get(socket.id));
  assert.deepEqual([...world.entities.values()], [socket, farSocket], "the socket is a usual one again");
  assert.equal(farSocket.linkedPlugId, null);
  await view.history.undo();
  assert.deepEqual([world.cables.getCordPlug(socket.id)?.id, farSocket.linkedPlugId], [plug.id, plug.id]);
});

test("the plug of a cord goes along with its socket", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  const { socket, plug, farSocket } = await createCorded(view);
  const getX = () => [socket, plug, farSocket].map(({ id }) => world.nodes.get(id).position.x);
  const before = getX();
  const reach = world.cables.get(socket.id).length / UNITS_PER_PIXEL * ROPE_STRETCH;
  const drag = async (entity, ...places) => {
    view.select([entity]);
    const mouse = press(view, entity);
    for (const place of places) mouse.move(...place);
    mouse.release();
  };

  await drag(socket, [-20, 0]);
  assert.deepEqual([getX(), plug.linkedSocketId], [[before[0] - 20, before[1], before[2]], farSocket.id], "it is in the other socket");
  await view.history.undo();
  assert.deepEqual(getX(), before);

  // Farther than the cord is long: the plug comes out and follows
  await drag(socket, [-20, 0], [-900, 0]);
  assert.deepEqual([plug.linkedSocketId, farSocket.linkedPlugId], [null, null]);
  assert.equal(getX()[0], before[0] - 900);
  assert.ok(Math.abs(getWay(view, [plug, socket]) - reach) < 1.5, `${getWay(view, [plug, socket])} of ${reach}`);
  const pulled = getX();
  await drag(socket, [-100, 0]);
  assert.deepEqual(getX(), [pulled[0] - 100, pulled[1] - 100, pulled[2]], "a loose one always goes along");
  await view.history.undo();
  await view.history.undo();
  assert.deepEqual([getX(), plug.linkedSocketId], [before, farSocket.id]);

  // It goes in again when its socket brings it back
  await drag(socket, [-900, 0], [-100, 0]);
  assert.deepEqual([getX(), plug.linkedSocketId], [[before[0] - 100, before[1], before[2]], farSocket.id]);
  await view.history.undo();

  // The other socket loses it, and it stays at the end of the cord
  await drag(farSocket, [900, 0]);
  assert.deepEqual([getX().slice(0, 2), plug.linkedSocketId], [[before[0], before[1]], null]);
  await view.history.undo();

  // The mouse takes the plug by the cord and cannot bring it farther away
  const rope = world.cables.get(socket.id);
  const byRope = press(view, rope);
  byRope.move(60, 300);
  byRope.release();
  assert.deepEqual([view.getSelectedEntities(), getX()[0], plug.linkedSocketId], [[plug], before[0], null]);
  await drag(plug, [5000, 0]);
  assert.ok(Math.abs(getWay(view, [plug, socket]) - reach) < 1.5);
});

test("the plug of a cord only clicks into sockets that it reaches, and its own socket takes none", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  const socket = await spawn(world, "socket", 0, 0);
  await view.addRope(socket);
  const plug = world.cables.getCordPlug(socket.id);
  const near = await spawn(world, "socket", 700, 0, {}, "left");
  const far = await spawn(world, "socket", 3000, 0, {}, "left");
  assert.deepEqual([near, far].map((other) => view._canReach(plug, other)), [true, false]);
  const { x, y } = view._plugDocks.getPlace(near, plug);
  assert.equal(view._plugDocks.findHost(plug, { x: x - 20, y }), near);
  const other = await spawn(world, "plug", 250, 0);
  assert.equal(view._plugDocks.findPlug(socket), null);
  assert.equal(view._plugDocks.findHost(other, { x: 235, y: 0 }), null);
});

test("the hint of a cable says where its ends are and what each of them sends", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const config = { connector: "hdmi" };
  const [socket, plug, other, farSocket] = [
    await spawn(world, "socket", 0, 0, config), await spawn(world, "plug", 300, 0, config),
    await spawn(world, "plug", 600, 0, config), await spawn(world, "socket", 900, 0, config)
  ];
  const rope = world.cables.connect(plug.id, other.id);
  const getTexts = () => getCableTexts(rope, { world, getName: ({ id }) => id, format: JSON.stringify });
  world.linkPlug(socket.id, plug.id);
  assert.deepEqual(getTexts(), {
    name: "HDMI cable", first: socket.id, firstSends: "sends 0", second: "Not plugged in", secondSends: ""
  });
  for (const key of Object.keys(getTexts())) assert.ok(CABLE_HINT.includes(`data-text="${key}"`), key);

  world.linkPlug(farSocket.id, other.id);
  socket.setInput("A", 20);
  socket.setInput("C", -1.5);
  farSocket.setInput("H", 7);
  const { firstSends, second, secondSends } = getTexts();
  assert.deepEqual([firstSends, second, secondSends], ["sends A: 20, C: -1.5", farSocket.id, "sends H: 7"]);

  // A wire of the user counts more than the rope
  const chip = await spawn(world, "button", 0, 300);
  world.connect(chip.id, [...chip.outputs.keys()][0], other.id, "A");
  assert.equal(getTexts().firstSends, "sends C: -1.5");

  plug.updateConfig({ arrayInput: true }, world);
  assert.equal(getTexts().firstSends, "sends [null,20,0,-1.5,0,0,0,0,0]", "an array as it is");
});

test("the hint of a cord begins with its socket", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const [socket, plug] = await world.cables.createCord({ x: 0, y: 0 });
  const getTexts = () => getCableTexts(world.cables.get(socket.id), { world, getName: ({ id }) => id, format: String });
  socket.setInput("B", 3);
  assert.deepEqual(getTexts(), {
    name: "Cord", first: socket.id, firstSends: "sends B: 3", second: "Not plugged in", secondSends: ""
  });
  const host = await spawn(world, "socket", 900, 0);
  world.linkPlug(host.id, plug.id);
  host.setInput("A", 4);
  assert.deepEqual([getTexts().second, getTexts().secondSends], [host.id, "sends A: 4"]);
});
