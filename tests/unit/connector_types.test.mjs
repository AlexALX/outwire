import test from "node:test";
import assert from "node:assert/strict";
import { exportBlueprint, importBlueprint } from "../../js/circuit/blueprint.js";
import { CircuitWorld } from "../../js/circuit/circuit_world.js";
import { CONNECTOR_TYPES, normalizeConnector } from "../../js/libs/alx_pc/connector_types.js";
import { WirePlugEntity } from "../../js/entities/gmod_wire_plug.js";
import { WireSocketEntity } from "../../js/entities/gmod_wire_socket.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { CircuitHistory } from "../../js/ui/nodes/circuit_history.js";
import { CONNECTOR_GAP, drawConnector } from "../../js/ui/nodes/cables/connector_shapes.js";
import { getConnectorColor } from "../../js/wire/wire_colors.js";
import { CardDrag } from "../../js/ui/nodes/canvas/card_drag.js";
import { BoardDocks } from "../../js/ui/nodes/boards/board_docks.js";
import { PlugDocks } from "../../js/ui/nodes/canvas/plug_docks.js";
import { ReteWorldView } from "../../js/ui/nodes/rete_adapter.js";

const createWorld = () => new CircuitWorld(ENTITY_CLASSES);
const spawn = (world, kind, config = {}, x = 0, side = "") => (
  world.spawnEntity(`gmod_wire_${kind}`, { config, node: { position: { x, y: 0 }, side } })
);
const getMeta = (entity) => entity.renderCardPreview().children[1].text;

test("a connector with a type only fits into one of the same type", async () => {
  const world = createWorld();
  const types = ["", "sata", "hdmi"];
  for (const [i, socketType] of types.entries()) {
    const socket = await spawn(world, "socket", { connector: socketType });
    const fits = [];
    for (const type of types) fits.push(socket.canLink(await spawn(world, "plug", { connector: type })));
    assert.deepEqual(fits, types.map((_, k) => k === i));
  }

  // The key counts as well
  const socket = await spawn(world, "socket", { connector: "sata", socketKey: "disk" });
  assert.equal(socket.canLink(await spawn(world, "plug", { connector: "sata" })), false);
  assert.equal(socket.canLink(await spawn(world, "plug", { connector: "sata", socketKey: "disk" })), true);
});

test("plugs and sockets have no type until somebody chooses one", async () => {
  const world = createWorld();
  for (const kind of ["plug", "socket"]) {
    const entity = await spawn(world, kind);
    assert.equal(entity.config.connector, "");
    assert.equal(getMeta(entity), "A-H · key:default");
    entity.updateConfig({ connector: "front_usb" }, world);
    assert.equal(getMeta(entity), "A-H · Front USB");
    entity.updateConfig({ socketKey: "left" }, world);
    assert.equal(getMeta(entity), "A-H · Front USB · key:left");
    entity.updateConfig({ connector: "<b>" }, world);
    assert.equal(entity.config.connector, "");
  }
  for (const damaged of [undefined, null, 5, {}, "toString", "SATA"]) assert.equal(normalizeConnector(damaged), "");
});

test("the classes of Wiremod do without the addition for ALX PC", async () => {
  const world = new CircuitWorld(new Map([WirePlugEntity, WireSocketEntity].map((Cls) => [Cls.className, Cls])));
  const [socket, plug] = [await spawn(world, "socket"), await spawn(world, "plug", { connector: "sata" })];
  assert.equal("connector" in plug.config, false);
  assert.deepEqual([socket, plug].map(getMeta), ["A-H · key:default", "A-H · key:default"]);
  assert.ok(world.linkPlug(socket.id, plug.id));
  socket.setInput("A", 5);
  assert.equal(socket.writeCell(1, 2), true);
  assert.deepEqual([plug.outputs.get("A").value, plug.readCell(1)], [5, 2]);
  plug.updateConfig({ arrayInput: true }, world);
  assert.deepEqual([...plug.inputs.keys()], ["In"]);
  world.unlinkPlugByPlugId(plug.id);
  assert.equal(plug.readCell(1), 0);
});

test("a plug and its socket change the type together", async () => {
  const world = createWorld();
  const [socket, plug, other] = [await spawn(world, "socket"), await spawn(world, "plug"), await spawn(world, "plug")];
  const getTypes = () => [socket, plug, other].map(({ config }) => config.connector);
  world.linkPlug(socket.id, plug.id);
  socket.setInput("A", 5);
  socket.updateConfig({ connector: "audio" }, world);
  assert.deepEqual(getTypes(), ["audio", "audio", ""]);
  plug.updateConfig({ connector: "usb" }, world);
  assert.deepEqual(getTypes(), ["usb", "usb", ""]);
  assert.equal(plug.linkedSocketId, socket.id);
  assert.equal(plug.outputs.get("A").value, 5);

  world.unlinkPlugByPlugId(plug.id);
  plug.updateConfig({ connector: "" }, world);
  assert.deepEqual(getTypes(), ["usb", "", ""]);
});

test("a blueprint keeps the type of a connector and its plug", async () => {
  const src = createWorld();
  const [socket, plug] = [await spawn(src, "socket", { connector: "ps2" }), await spawn(src, "plug", { connector: "ps2" }, 266)];
  assert.ok(src.linkPlug(socket.id, plug.id));
  const dst = createWorld();
  const { errors, idMap } = await importBlueprint(dst, JSON.stringify(exportBlueprint(src)));
  assert.deepEqual(errors, []);
  const [pastedSocket, pastedPlug] = [socket, plug].map(({ id }) => dst.entities.get(idMap.get(id)));
  assert.deepEqual([pastedSocket, pastedPlug].map(({ config }) => config.connector), ["ps2", "ps2"]);
  assert.equal(pastedSocket.linkedPlugId, pastedPlug.id);
});

/** The canvas without a page: cards are 230 pixels wide, those with a drawn connector 250. */
function createView(world) {
  const view = Object.assign(Object.create(ReteWorldView.prototype), {
    world,
    cardEls: new Map(),
    refreshReadouts() {},
    redrawWires() {},
    getCardBox: (id) => ({
      ...world.nodes.get(id).position, width: world.entities.get(id).config.connector ? 250 : 230, height: 100, isMinimal: false
    })
  });
  const getCardBox = (id) => view.getCardBox(id);
  view._plugDocks = new PlugDocks({ world, getCardBox });
  view._linkDocks = { getHost: () => null, getDocked: () => [], isDockable: () => false };
  view._boardDocks = new BoardDocks({
    world, plugDocks: view._plugDocks, linkDocks: view._linkDocks, getCardBox, getEntities: () => view.getCanvasEntities()
  });
  return view;
}

test("drawn connectors reach into each other, and undo brings the usual ones back", async () => {
  const world = createWorld();
  const [socket, plug] = [await spawn(world, "socket", {}, 1000), await spawn(world, "plug", {}, 1288)];
  const [left, leftPlug] = [await spawn(world, "socket", {}, 3000, "left"), await spawn(world, "plug", {}, 2750, "right")];
  world.linkPlug(socket.id, plug.id);
  world.linkPlug(left.id, leftPlug.id);
  const view = createView(world);
  const history = new CircuitHistory({ world });
  const change = (entity, type) => history.track(() => view.changeConnector(entity, type));
  const getState = () => [socket, plug, left, leftPlug].map(({ id, config }) => [world.nodes.get(id).position.x, config.connector]);
  const before = getState();

  change(plug, "sata");
  change(left, "pci");
  const after = [[1000, "sata"], [1250 + CONNECTOR_GAP, "sata"], [3000, "pci"], [3000 - CONNECTOR_GAP - 250, "pci"]];
  assert.deepEqual(getState(), after);
  await history.undo();
  await history.undo();
  assert.deepEqual(getState(), before);
  await history.redo();
  await history.redo();
  assert.deepEqual(getState(), after);
  assert.deepEqual([plug.linkedSocketId, leftPlug.linkedSocketId], [socket.id, left.id]);

  // Pulled out, another type, undo: the plug goes back only when it fits again
  history.track(() => world.unlinkPlugByPlugId(plug.id));
  change(plug, "hdmi");
  await history.undo();
  await history.undo();
  assert.equal(plug.linkedSocketId, socket.id);
  assert.deepEqual(getState(), after);
});

test("a plug goes back into its socket unless it is pulled out", async () => {
  const world = createWorld();
  const [socket, plug] = [await spawn(world, "socket", { connector: "sata" }, 1000), await spawn(world, "plug", { connector: "sata" }, 1300)];
  const [usual, usualPlug] = [await spawn(world, "socket", {}, 3000), await spawn(world, "plug", {}, 3300)];
  world.linkPlug(socket.id, plug.id);
  world.linkPlug(usual.id, usualPlug.id);
  const [other, farPlug] = [await spawn(world, "socket", {}, 5000), await spawn(world, "plug", {}, 5600)];
  world.linkPlug(other.id, farPlug.id);
  const view = createView(world);
  new CardDrag({
    world,
    plugDocks: view._plugDocks,
    linkDocks: view._linkDocks,
    getCardBox: (id) => view.getCardBox(id),
    toCanvas: (x, y) => ({ x, y }),
    entities: [...world.entities.values()],
    held: null
  }, { clientX: 0, clientY: 0 }).settlePlugs();
  assert.equal(world.nodes.get(plug.id).position.x, 1250 + CONNECTOR_GAP);
  assert.equal(world.nodes.get(usualPlug.id).position.x, 3230 + CONNECTOR_GAP);
  assert.equal(world.nodes.get(farPlug.id).position.x, 5600, "one that somebody has put far away stays there");
});

test("all ports are at the edge without the drawn connector", async () => {
  const world = createWorld();
  const view = createView(world);
  const getDirections = ({ id }) => [view._getPortDirection(id, true), view._getPortDirection(id, false)];
  const socket = await spawn(world, "socket");
  assert.deepEqual(getDirections(socket), [1, -1]);
  view.changeConnector(socket, "usb");
  assert.deepEqual(getDirections(socket), [-1, -1]);
  view.turnConnector(socket, "left");
  assert.deepEqual(getDirections(socket), [1, 1]);
  assert.deepEqual(getDirections(await spawn(world, "button")), [1, -1]);
});

test("the model and the color in the game are different for every type", () => {
  const seen = { plug: new Map(), socket: new Map() };
  for (const [type, connector] of Object.entries(CONNECTOR_TYPES)) {
    for (const end of ["plug", "socket"]) {
      const { model, colors } = connector[end];
      assert.match(model, /^models\/[a-z0-9_/]+\.mdl$/, type);
      assert.ok(colors.length === 1 || colors.filter(({ note }) => !note).length <= 1, type);
      for (const { rgb } of colors) {
        assert.ok(rgb.length === 3 && rgb.every((v) => Number.isInteger(v) && v >= 0 && v <= 255), type);
        const key = `${model} ${rgb}`;
        assert.ok(!seen[end].has(key), `${type} and ${seen[end].get(key)}`);
        seen[end].set(key, type);
      }
    }
  }
});

test("every type has a picture for the socket and one for the plug, also the usual one and the one of dishes", () => {
  const types = ["", "dish", ...Object.keys(CONNECTOR_TYPES)];
  const pictures = types.flatMap((type) => {
    assert.match(getConnectorColor(type), /^#[0-9a-f]{6}$/, type);
    return [drawConnector(type, true), drawConnector(type, false)];
  });
  assert.equal(new Set(pictures).size, 2 * types.length);
  assert.ok(pictures.every((svg) => !/undefined|NaN/.test(svg)));
});
