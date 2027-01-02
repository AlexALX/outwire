import test from "node:test";
import assert from "node:assert/strict";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { ReteWorldView } from "../../js/ui/nodes/rete_adapter.js";
import { BoardDocks } from "../../js/ui/nodes/boards/board_docks.js";
import { LinkDocks } from "../../js/ui/nodes/canvas/link_docks.js";
import { PlugDocks } from "../../js/ui/nodes/canvas/plug_docks.js";
import { attachSelectionFrame } from "../../js/ui/nodes/canvas/selection_frame.js";
import { CircuitHistory } from "../../js/ui/nodes/circuit_history.js";
import { CircuitWorld } from "../../js/circuit/circuit_world.js";
import { EntityWorld } from "../../js/world/entities.js";

/** Cards of a world that can be selected and dragged by a fake pointer. */
function createView(world, props = {}) {
  const view = Object.assign(Object.create(ReteWorldView.prototype), {
    world,
    cardEls: new Map(),
    selectedIds: new Set(),
    selected: [], // what the page was told
    onSelect: (entity) => view.selected.push(entity),
    _findDropHost: () => null,
    _markDropHost() {},
    _snapGuide: { setAttribute() {} },
    _blockedGuide: { setAttribute() {} },
    _plugDocks: new PlugDocks({ world, getCardBox: (id) => view.getCardBox(id) }),
    _linkDocks: new LinkDocks({ world, getCardBox: (id) => view.getCardBox(id) }),
    canvas: { x: 0, y: 0, zoom: 0.5 }, // its place on the screen
    _clientToArea: (x, y) => ({ x: (x - view.canvas.x) / view.canvas.zoom, y: (y - view.canvas.y) / view.canvas.zoom }),
    refreshReadouts() {},
    redrawWires() {},
    ...props
  });
  view._boardDocks = new BoardDocks({
    world, plugDocks: view._plugDocks, linkDocks: view._linkDocks,
    getCardBox: (id) => view.getCardBox(id), getEntities: () => view.getCanvasEntities()
  });
  return view;
}

function createDrag(view, entity) {
  const handlers = new Map();
  const header = { addEventListener: (type, handler) => handlers.set(type, handler) };
  const classList = { add() {}, remove() {}, toggle() {}, contains: () => false };
  view._enableCardDrag({ querySelector: () => header, classList, style: {} }, entity);
  const event = { button: 0, pointerId: 1, target: { closest: () => null }, stopPropagation() {} };
  return (type, clientX, clientY, keys = {}) => handlers.get(type)({ ...event, type, clientX, clientY, ...keys });
}

const createDragView = (world, props) => {
  const view = createView(world, props);
  return (entity) => createDrag(view, entity);
};

test("dragging a node header selects the node", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const entity = await world.spawnEntity("gmod_wire_button", { id: "node-1" });
  const view = createView(world);

  createDrag(view, entity)("pointerdown", 10, 20);
  assert.equal(view.selectedId, "node-1");
  assert.deepEqual(view.selected, [entity]);
});

test("a card stays under the mouse when the canvas is zoomed while it is dragged", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const entity = await world.spawnEntity("gmod_wire_button");
  world.updateNode(entity.id, { position: { x: 100, y: 100 } });
  const { position } = world.nodes.get(entity.id);
  const view = createView(world);
  const drag = createDrag(view, entity);
  const getHeld = (x, y) => {
    const mouse = view._clientToArea(x, y);
    const card = world.nodes.get(entity.id).position;
    return { x: mouse.x - card.x, y: mouse.y - card.y };
  };

  const held = getHeld(60, 55);
  drag("pointerdown", 60, 55);
  drag("pointermove", 80, 75);
  assert.deepEqual(world.nodes.get(entity.id).position, { x: position.x + 40, y: position.y + 40 });
  assert.deepEqual(getHeld(80, 75), held);

  view.canvas = { x: -80, y: -75, zoom: 1 }; // the wheel at 80, 75
  assert.deepEqual(getHeld(80, 75), held);
  drag("pointermove", 81, 75);
  assert.deepEqual(getHeld(81, 75), held);
  drag("pointermove", 200, 10);
  assert.deepEqual(getHeld(200, 10), held);
  drag("pointerup", 200, 10);
  assert.deepEqual(getHeld(200, 10), held);
});

test("Ctrl and Shift add cards to the selection and take them out", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const [a, b] = [await world.spawnEntity("gmod_wire_button"), await world.spawnEntity("gmod_wire_button")];
  const view = createView(world);
  const [dragA, dragB] = [createDrag(view, a), createDrag(view, b)];
  const click = (drag, keys) => {
    drag("pointerdown", 0, 0, keys);
    drag("pointerup", 0, 0, keys);
  };

  click(dragA);
  click(dragB, { ctrlKey: true });
  assert.deepEqual(view.getSelectedEntities(), [a, b]);
  assert.equal(view.selectedId, null);
  assert.deepEqual(view.selected, [a, null]);

  click(dragA, { shiftKey: true });
  assert.deepEqual(view.getSelectedEntities(), [b]);
  assert.equal(view.selectedId, b.id);

  // A click without a key selects one of several cards, but only when the button goes up
  click(dragA, { ctrlKey: true });
  dragA("pointerdown", 0, 0);
  assert.equal(view.selectedIds.size, 2);
  dragA("pointermove", 2, 1); // a hand is not that steady
  dragA("pointerup", 2, 1);
  assert.deepEqual(view.getSelectedEntities(), [a]);
  assert.deepEqual(world.nodes.get(a.id).position, { x: 120, y: 120 });
});

test("all selected cards are dragged together, with the plugs in their sockets", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const spawn = (className, x, y) => world.spawnEntity(className, { node: { position: { x, y } } });
  const button = await spawn("gmod_wire_button", 0, 0);
  const socket = await spawn("gmod_wire_socket", 100.5, 0);
  const plug = await spawn("gmod_wire_plug", 400.5, 0);
  const other = await spawn("gmod_wire_button", 700, 0);
  world.linkPlug(socket.id, plug.id);
  const getX = ({ id }) => world.nodes.get(id).position.x;
  const view = createView(world);
  const drag = createDrag(view, button);

  view.select([button, socket]);
  drag("pointerdown", 0, 0);
  drag("pointermove", 50, 0);
  drag("pointermove", 100, 0);
  assert.deepEqual([button, socket, plug, other].map(getX), [200, 301, 601, 700]);
  assert.deepEqual(button.worldOrigin, [0, 0, 64]); // it follows when the cards are dropped
  drag("pointerup", 100, 0);
  assert.deepEqual(button.worldOrigin, [400, 0, 64]);
  assert.deepEqual(plug.worldOrigin, [1202, 0, 64]);
  assert.equal(view.selectedIds.size, 2);

  // A plug that is selected too moves only once
  view.select([button, socket, plug]);
  drag("pointerdown", 0, 0);
  drag("pointermove", -100, 0);
  drag("pointerup", -100, 0);
  assert.deepEqual([button, socket, plug].map(getX), [0, 101, 401]);
  assert.equal(plug.linkedSocketId, socket.id);

  // Without its socket it is pulled out
  view.select([button, plug]);
  drag("pointerdown", 0, 0);
  drag("pointermove", 200, 0);
  drag("pointerup", 200, 0);
  assert.deepEqual([button, socket, plug].map(getX), [400, 101, 801]);
  assert.equal(plug.linkedSocketId, null);
});

test("a dish that is dropped at a Transferer is linked to it and moves with it", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const spawn = (className, x, y) => world.spawnEntity(className, { node: { position: { x, y } } });
  const laser = await spawn("gmod_wire_data_transferer", 0, 0);
  const dish = await spawn("gmod_wire_data_satellitedish", 500, 0);
  const history = new CircuitHistory({ world });
  const view = createView(world, { history });
  const [dragDish, dragLaser] = [createDrag(view, dish), createDrag(view, laser)];
  const getX = ({ id }) => world.nodes.get(id).position.x;
  const dragBy = (drag, distance) => {
    drag("pointerdown", 0, 0);
    drag("pointermove", distance / 2, 0); // the canvas is zoomed out to 50%
    drag("pointerup", distance / 2, 0);
  };

  dragBy(dragDish, -450);
  assert.ok(dish.transmitter === laser);
  assert.equal(getX(dish), 24, "next to the card, which has no width in this test");
  dragBy(dragLaser, 200);
  assert.deepEqual([laser, dish].map(getX), [200, 224]);

  dragBy(dragDish, 300);
  assert.ok(dish.transmitter === laser, "it stays linked when it is taken away");
  dragBy(dragLaser, 100);
  assert.deepEqual([laser, dish].map(getX), [300, 524]);

  for (let i = 0; i < 4; i += 1) await history.undo();
  assert.equal(dish.transmitter, null);
  assert.deepEqual([laser, dish].map(getX), [0, 500]);
});

/** Cards with a size, which the real ones have of CSS. */
const createCards = (sizes) => new Map(sizes.map(([{ id }, offsetWidth, isMinimal = false]) => [id, {
  offsetWidth, offsetHeight: 100, classList: { add() {}, remove() {}, toggle() {}, contains: (name) => isMinimal && name === "entity-card--minimal" }
}]));

test("a plug turns to the side of the socket that it is dropped at", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const spawn = (className, x, side) => world.spawnEntity(className, { node: { position: { x, y: 0 }, side } });
  const [left, right] = [await spawn("gmod_wire_socket", 1000, "left"), await spawn("gmod_wire_socket", 2000)];
  const plug = await spawn("gmod_wire_plug", 500);
  const history = new CircuitHistory({ world });
  const view = createView(world, { history, cardEls: createCards([[left, 230], [right, 230], [plug, 280]]) });
  const drag = createDrag(view, plug);
  const getState = () => {
    const { position, connectorSide } = world.nodes.get(plug.id);
    return [plug.linkedSocketId, position.x, connectorSide];
  };
  const dragTo = (x) => {
    left.cooldownUntil = right.cooldownUntil = 0; // a plug was pulled out a moment ago
    const distance = x - world.nodes.get(plug.id).position.x;
    drag("pointerdown", 0, 0);
    drag("pointermove", distance / 2, 0); // the canvas is zoomed out to 50%
    drag("pointerup", distance / 2, 0);
  };

  dragTo(1290); // the place at the right of a socket with the connector at the left
  assert.deepEqual(getState(), [null, 1290, "left"]);
  dragTo(680);
  assert.deepEqual(getState(), [left.id, 704, "right"]);
  dragTo(2300);
  assert.deepEqual(getState(), [right.id, 2246, "left"]);
  assert.deepEqual(world.nodes.get(plug.id).getSavedProps(), { position: { x: 2246, y: 0 } }, "the usual side is not saved");

  await history.undo();
  assert.deepEqual(getState(), [left.id, 704, "right"]);
  await history.undo();
  assert.deepEqual(getState(), [null, 1290, "left"]);
  await history.redo();
  assert.deepEqual(getState(), [left.id, 704, "right"]);
});

test("a connector turns together with what is docked at it", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const spawn = (className, x, y = 0) => world.spawnEntity(className, { node: { position: { x, y } } });
  const [socket, plug] = [await spawn("gmod_wire_socket", 1000), await spawn("gmod_wire_plug", 1288, 7)];
  const [laser, dish] = [await spawn("gmod_wire_data_transferer", 3000), await spawn("gmod_wire_data_satellitedish", 3324)];
  const [second, away] = [
    await spawn("gmod_wire_data_satellitedish", 3324, 124), await spawn("gmod_wire_data_satellitedish", 5000)
  ];
  const button = await spawn("gmod_wire_button", 0);
  world.linkPlug(socket.id, plug.id);
  for (const other of [dish, second, away]) other.linkTo(laser);
  const history = new CircuitHistory({ world });
  const cardEls = createCards([[socket, 230], [plug, 280], [laser, 300], [dish, 300], [second, 300], [away, 300]]);
  const view = createView(world, { history, cardEls });
  const turn = (entity, side) => history.track(() => view.turnConnector(entity, side));
  const getState = (...entities) => entities.map(({ id }) => {
    const { position: { x, y }, connectorSide } = world.nodes.get(id);
    return [x, y, connectorSide];
  });

  assert.equal(world.nodes.get(button.id).connectorSide, null);
  turn(socket, "left");
  assert.deepEqual(getState(socket, plug), [[1000, 0, "left"], [704, 7, "right"]]);
  turn(plug, "left"); // the same from the other card
  assert.deepEqual(getState(socket, plug), [[1000, 0, "right"], [1246, 7, "left"]]);
  assert.equal(plug.linkedSocketId, socket.id);

  const station = [laser, dish, second, away];
  const before = getState(...station);
  const place = [...laser.pos];
  turn(laser, "left");
  const turned = [[3000, 0, "left"], [2676, 0, "right"], [2676, 124, "right"], [5000, 0, "left"]];
  assert.deepEqual(getState(...station), turned);
  assert.deepEqual(laser.pos, place, "beams still hit it");
  turn(away, "right"); // it stands somewhere else, so it turns alone
  assert.deepEqual(getState(...station), [...turned.slice(0, 3), [5000, 0, "right"]]);
  await history.undo();
  await history.undo();
  assert.deepEqual(getState(...station), before);
  await history.redo();
  assert.deepEqual(getState(...station), turned);
});

test("what is docked keeps its distance when a card gets another width", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const spawn = (className, x, side) => world.spawnEntity(className, { node: { position: { x, y: 0 }, side } });
  const [socket, plug] = [await spawn("gmod_wire_socket", 1000, "left"), await spawn("gmod_wire_plug", 700, "right")];
  const [other, otherPlug] = [await spawn("gmod_wire_socket", 2000), await spawn("gmod_wire_plug", 2288.5)];
  world.linkPlug(socket.id, plug.id);
  world.linkPlug(other.id, otherPlug.id);
  const cards = { full: createCards([[socket, 230], [plug, 280], [other, 230], [otherPlug, 230]]) };
  cards.minimal = createCards([[socket, 120, true], [plug, 180, true], [other, 120, true], [otherPlug, 120, true]]);
  const view = createView(world, { cardEls: new Map(cards.full) });
  const getPlaces = () => [socket, plug, other, otherPlug].map(({ id }) => world.nodes.get(id).position.x);
  const show = ({ id }, name) => {
    view.refreshReadouts = () => view.cardEls.set(id, cards[name].get(id));
    view._updateNodeCard(world.nodes.get(id));
  };

  show(socket, "minimal");
  show(otherPlug, "minimal");
  assert.deepEqual(getPlaces(), [1000, 700, 2000, 2288.5], "the edges at the connector stay where they are");
  show(plug, "minimal");
  show(other, "minimal");
  assert.deepEqual(getPlaces(), [1000, 800, 2000, 2179]);
  for (const entity of [socket, plug, other]) show(entity, "full");
  assert.deepEqual(getPlaces(), [1000, 700, 2000, 2289]);
});

test("a disc in a group is not put into a drive", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const disc = await world.spawnEntity("gmod_wire_cd_disk", { node: { position: { x: 0, y: 0 } } });
  const button = await world.spawnEntity("gmod_wire_button");
  const taken = [];
  const view = createView(world, { _findDropHost: () => ({ take: (entity) => taken.push(entity) }) });
  const drag = createDrag(view, disc);
  const dragAway = () => ["pointerdown", "pointermove", "pointerup"].forEach((type, i) => drag(type, i * 50, 0));

  view.select([disc, button]);
  dragAway();
  assert.deepEqual(taken, []);
  view.select([disc]);
  dragAway();
  assert.deepEqual(taken, [disc]);
});

test("of a card inside of another one the whole card is selected with other nodes", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const host = await world.spawnEntity("gmod_wire_button");
  const part = await world.spawnEntity("gmod_wire_cd_disk", { hostNodeId: host.id });
  const other = await world.spawnEntity("gmod_wire_button");
  const view = createView(world);

  assert.deepEqual(view.getCanvasEntities(), [host, other]);
  view.select([part]);
  assert.deepEqual(view.getSelectedEntities(), [part]);
  view._toggleSelected(other);
  assert.deepEqual(view.getSelectedEntities(), [host, other]);
  view._toggleSelected(part);
  assert.deepEqual(view.getSelectedEntities(), [other]);
});

test("a removed entity leaves the selection", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const [a, b] = [await world.spawnEntity("gmod_wire_button"), await world.spawnEntity("gmod_wire_button")];
  const view = createView(world, { _enqueueNodeOp: async () => {} });
  view._bindWorldEvents();
  view.select([a, b]);
  world.removeEntity(a.id);
  assert.equal(view.selectedId, b.id);
});

test("a plug moves together with its socket", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const plug = await world.spawnEntity("gmod_wire_plug", { node: { position: { x: 300, y: 25 } } });
  const socket = await world.spawnEntity("gmod_wire_socket", { node: { position: { x: 10, y: 20 } } });
  world.linkPlug(socket.id, plug.id);
  const moved = [];
  world.subscribe(({ type, node }) => type === "node:changed" && moved.push(node.id));
  const getPosition = ({ id }) => world.nodes.get(id).position;

  const drag = createDragView(world)(socket);
  drag("pointerdown", 100, 100);
  drag("pointermove", 110, 95);
  drag("pointermove", 120, 90);
  assert.deepEqual(getPosition(socket), { x: 50, y: 0 });
  assert.deepEqual(getPosition(plug), { x: 340, y: 5 });
  assert.deepEqual(moved, [plug.id, socket.id, plug.id, socket.id]);

  world.unlinkPlugByPlugId(plug.id); // pulled out
  drag("pointermove", 100, 100);
  assert.deepEqual(getPosition(plug), { x: 340, y: 5 });
});

test("a double click on a line removes the wire or pulls the plug out", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const plug = await world.spawnEntity("gmod_wire_plug");
  const socket = await world.spawnEntity("gmod_wire_socket");
  const button = await world.spawnEntity("gmod_wire_button");
  world.connect(button.id, "Out", plug.id, "A");
  world.linkPlug(socket.id, plug.id);
  const [wire] = world.wires.values();
  const [link] = world.plugLinks.values();
  const { position } = world.nodes.get(plug.id);

  const handlers = new Map();
  const _wiresLayer = { addEventListener: (type, handler) => handlers.set(type, handler) };
  const history = new CircuitHistory({ world });
  createView(world, { _wiresLayer, history })._bindWireRemoval();
  const click = (dataset) =>
    handlers.get("dblclick")({ target: { closest: () => ({ dataset }) }, preventDefault() {}, stopPropagation() {} });

  click({ plugLinkId: link.id });
  assert.equal(world.plugLinks.size, 0);
  assert.equal(socket.linkedPlugId, null);
  assert.equal(plug.linkedSocketId, null);
  assert.equal(world.wires.size, 1);
  assert.deepEqual(world.nodes.get(plug.id).position, position);

  click({ wireId: wire.id });
  assert.equal(world.wires.size, 0);

  await history.undo();
  assert.equal(world.wires.size, 1);
  assert.equal(world.plugLinks.size, 0);
  await history.undo();
  assert.equal(world.plugLinks.size, 1);
});

test("dragging several cards is one step of the history, a click is none", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const spawn = (x) => world.spawnEntity("gmod_wire_button", { node: { position: { x, y: 0 } } });
  const [a, b] = [await spawn(0), await spawn(100)];
  const getPlaces = () => [a, b].map(({ id }) => world.nodes.get(id).position.x);
  const history = new CircuitHistory({ world });
  const view = createView(world, { history });
  const drag = createDrag(view, a);

  view.select([a, b]);
  drag("pointerdown", 0, 0);
  for (const x of [5, 10, 15]) drag("pointermove", x, 0);
  drag("pointerup", 15, 0);
  drag("pointerdown", 0, 0);
  drag("pointerup", 0, 0);
  assert.deepEqual(getPlaces(), [30, 130]);
  assert.deepEqual(await history.undo(), [a, b]);
  assert.deepEqual(getPlaces(), [0, 100]);
  assert.equal(await history.undo(), null);
});

test("an entity follows its card in the 3D world when the card is dropped", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES, { entityWorld: new EntityWorld() });
  const disc = await world.spawnEntity("gmod_wire_cd_disk", { node: { position: { x: 0, y: 0 } } });
  // A CD Lock on the way must not catch the disc
  const lock = await world.spawnEntity("gmod_wire_cd_lock", { node: { position: { x: 100, y: 0 } } });
  let dropHost = null;
  const drag = createDragView(world, { _findDropHost: () => dropHost })(disc);

  drag("pointerdown", 0, 0);
  drag("pointermove", 50, 0);
  assert.deepEqual(world.nodes.get(disc.id).position, { x: 100, y: 0 });
  world.step(50);
  assert.deepEqual(disc.pos, [0, 0, 64]);
  drag("pointermove", 200, 0);
  drag("pointerup", 200, 0);
  world.step(50);
  assert.deepEqual(disc.pos, [800, 0, 64]);
  assert.equal(lock.disk, null);

  // A contraption that does not take it sends it back
  dropHost = { take: () => false };
  drag("pointerdown", 0, 0);
  drag("pointermove", 50, 50);
  drag("pointerup", 50, 50);
  assert.deepEqual(world.nodes.get(disc.id).position, { x: 400, y: 0 });
  assert.deepEqual(disc.pos, [800, 0, 64]);
});

/** The canvas with a fake mouse, see attachSelectionFrame(). Boxes and mouse are in the same coordinates. */
function createCanvas(t, boxes, selected = [], options = {}) {
  const createTarget = () => {
    const handlers = new Map();
    return { handlers, addEventListener: (type, handler) => handlers.set(type, handler) };
  };
  const container = createTarget();
  const { window: oldWindow, document: oldDocument } = globalThis;
  const page = createTarget();
  globalThis.window = page;
  globalThis.document = { createElement: () => ({ style: {}, remove() {} }) };
  t.after(() => Object.assign(globalThis, { window: oldWindow, document: oldDocument }));

  const results = [];
  attachSelectionFrame({
    container,
    layer: { appendChild() {} },
    toCanvas: (x, y) => ({ x, y }),
    getZoom: () => 1,
    getBoxes: () => boxes,
    getSelected: () => selected,
    onSelect: (ids) => results.push(ids),
    ...options
  });
  return {
    container,
    results,
    /** @returns {boolean} did the canvas get the press, so that it moves? */
    mouse(type, clientX, clientY, props = {}) {
      let isStopped = false;
      const target = { closest: (selector) => (selector.includes(".entity-card") && props.isOnCard ? {} : null) };
      const event = { button: 0, pointerId: 1, target, type, clientX, clientY, stopPropagation: () => { isStopped = true; }, ...props };
      (type === "pointerdown" ? container : page).handlers.get(type)(event);
      return !isStopped;
    }
  };
}

test("a click on the empty canvas clears the selection, moving the canvas does not", (t) => {
  const { mouse, results } = createCanvas(t, []);
  assert.equal(mouse("pointerdown", 10, 10), true);
  mouse("pointermove", 11, 11);
  mouse("pointerup", 11, 11);
  assert.deepEqual(results, [[]]);

  mouse("pointerdown", 10, 10);
  mouse("pointermove", 90, 10);
  mouse("pointermove", 10, 10); // back again is still no click
  mouse("pointerup", 10, 10);
  mouse("pointerdown", 10, 10, { isOnCard: true });
  mouse("pointerup", 10, 10);
  mouse("pointerdown", 10, 10, { ctrlKey: true });
  mouse("pointerup", 10, 10);
  assert.equal(results.length, 1);
});

test("in the mode for fingers everything on the canvas is only there to be selected", (t) => {
  const picked = [];
  let isSelecting = true;
  const boxes = [{ id: "a", x: 0, y: 0, width: 10, height: 10 }];
  const { container, mouse, results } = createCanvas(t, boxes, ["b"], {
    isSelecting: () => isSelecting, isHandle: (el) => el === "handle", onPick: (el) => picked.push(el)
  });
  const finger = { pointerType: "touch" };
  const card = { ...finger, target: "card" };
  assert.equal(mouse("pointerdown", 50, 50, card), false);
  mouse("pointerup", 55, 50, finger); // a finger is never still
  assert.deepEqual([picked, results], [["card"], []]);

  assert.equal(mouse("pointerdown", 50, 50, card), false);
  mouse("pointermove", 5, 5, finger);
  mouse("pointerup", 5, 5, finger);
  assert.deepEqual([picked.length, results.splice(0)], [1, [["b", "a"]]]);

  // The second finger is there
  mouse("pointerdown", 50, 50, card);
  mouse("pointermove", 5, 5, finger);
  mouse("pointercancel", 5, 5, finger);
  assert.deepEqual(results.splice(0), [["b", "a"], ["b"]]);

  assert.equal(mouse("pointerdown", 50, 50, { ...finger, target: "handle" }), true, "what is selected can be dragged");
  mouse("pointerup", 50, 50, finger);
  assert.deepEqual([picked.length, results], [1, []]);

  let clicks = 0;
  const click = () => container.handlers.get("click")({ preventDefault() {}, stopPropagation: () => { clicks += 1; } });
  click();
  isSelecting = false;
  click();
  assert.equal(clicks, 1, "buttons on cards work again");
});

test("the scene draws the same frame, also above things while a key is held, but not where nothing can be selected", (t) => {
  const picked = [];
  const boxes = [{ id: "panel", x: 0, y: 0, width: 100, height: 100, isBig: true }, { id: "label", x: 40, y: 40, width: 10, height: 10 }];
  const { container, mouse, results } = createCanvas(t, boxes, [], {
    itemSelector: ".scene-item", isOff: (el) => el === "zoom button", isSelecting: (e) => e.ctrlKey, isHandle: () => false,
    onPick: (el) => picked.push(el)
  });
  const thing = { target: { closest: (selector) => (selector === ".scene-item" ? {} : null) } };
  assert.equal(mouse("pointerdown", 20, 20, thing), true, "it is moved");
  mouse("pointerup", 20, 20);
  assert.equal(mouse("pointerdown", 20, 20, { ...thing, ctrlKey: true }), false);
  mouse("pointermove", 60, 60);
  mouse("pointerup", 60, 60);
  assert.deepEqual(results.splice(0), [["label"]], "the panel is not completely in the frame");
  mouse("pointerdown", 20, 20, { ...thing, ctrlKey: true });
  mouse("pointerup", 20, 20);
  assert.deepEqual([picked, results], [[thing.target], []]);

  assert.equal(mouse("pointerdown", 20, 20, { target: "zoom button", ctrlKey: true }), true);
  mouse("pointerup", 20, 20);
  let clicks = 0;
  container.handlers.get("click")({ target: "zoom button", ctrlKey: true, preventDefault() {}, stopPropagation: () => { clicks += 1; } });
  assert.deepEqual([picked.length, results, clicks], [1, [], 0]);
});

test("a click adds to the selection in this mode, and another one takes it out", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const [a, b] = [await world.spawnEntity("gmod_wire_button"), await world.spawnEntity("gmod_wire_button")];
  const view = createView(world, { container: { classList: { toggle() {} } } });
  const board = world.boards.add({ position: { x: 0, y: 0 } });
  const getSelected = () => [...view.selectedIds];
  view._pick([a]);
  view._pick([b]);
  assert.deepEqual(getSelected(), [b.id]);
  view.isSelecting = true;
  view._pick([a]);
  view._pick([board]);
  view._pick([]); // the empty canvas
  assert.deepEqual(getSelected(), [b.id, a.id, board.id]);
  view._pick([a]);
  assert.deepEqual(getSelected(), [b.id, board.id]);
});

test("a frame on the canvas selects the cards that it touches", (t) => {
  const boxes = [
    { id: "a", x: 100, y: 100, width: 50, height: 50 },
    { id: "b", x: 200, y: 100, width: 50, height: 50 },
    { id: "c", x: 100, y: 300, width: 50, height: 50 }
  ];
  const { mouse, results } = createCanvas(t, boxes, ["c"]);
  assert.equal(mouse("pointerdown", 260, 160, { shiftKey: true }), false);
  mouse("pointermove", 240, 140); // up and to the left
  mouse("pointermove", 230, 130);
  mouse("pointermove", 140, 140);
  mouse("pointermove", 160, 140);
  mouse("pointerup", 160, 140);
  mouse("pointermove", 0, 0);
  assert.deepEqual(results, [["c", "b"], ["c", "a", "b"], ["c", "b"]]);
});
