import test from "node:test";
import assert from "node:assert/strict";
import { exportBlueprint, importBlueprint } from "../../js/circuit/blueprint.js";
import { CircuitWorld } from "../../js/circuit/circuit_world.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { CONNECTOR_GAP } from "../../js/ui/nodes/cables/connector_shapes.js";
import { copyNodes, moveCopy } from "../../js/ui/nodes/node_clipboard.js";
import { createView, press, spawn } from "./test_view.mjs";

// Cards are 230 pixels wide and 100 high there, their connectors are 40 below the top
const PCI = { connector: "pci" };
const at = (x, y, width, height) => ({ position: { x, y }, width, height });

function createWorld() {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  const getPlace = ({ id }) => Object.values((world.nodes.get(id) ?? world.boards.get(id)).position);
  const getSide = ({ id }) => world.nodes.get(id).connectorSide;
  const drag = (target, x, y) => {
    const mouse = press(view, target);
    mouse.move(Math.round(x / 2), Math.round(y / 2));
    mouse.move(x, y);
    mouse.release();
  };
  return { world, view, getPlace, getSide, drag };
}

/** A motherboard with three slots at its right edge and a card for them, which has its plug at the left edge. */
async function createComputer() {
  const all = createWorld();
  const { world } = all;
  const main = world.boards.add({ ...at(0, 0, 600, 500), name: "Motherboard" });
  const slots = [];
  for (const y of [40, 160, 280]) slots.push(await spawn(world, "socket", 370, y, PCI, "right"));
  const chip = await spawn(world, "button", 50, 100);
  const createCard = async (x, y, height = 200) => {
    const board = world.boards.add({ ...at(x, y, 400, height), name: "Card" });
    return { board, plug: await spawn(world, "plug", x, y + 40, PCI, "left"), button: await spawn(world, "button", x + 160, y + 60) };
  };
  return { ...all, main, slots, chip, createCard };
}

test("a plug or a socket sticks to the edge of its board and looks outwards", async () => {
  const { world, view, getPlace, getSide, drag } = createWorld();
  world.boards.add(at(0, 0, 800, 400));
  const [socket, plug, button] = [await spawn(world, "socket", 300, 150, PCI), await spawn(world, "plug", 300, 150, PCI), await spawn(world, "button", 300, 150)];

  drag(socket, -270, 10); // 30 pixels from the edge
  assert.deepEqual([getPlace(socket), getSide(socket)], [[0, 160], "left"]);
  drag(plug, 300, 10);
  assert.deepEqual([getPlace(plug), getSide(plug)], [[570, 160], "right"], "its right side is at the edge");
  drag(button, -290, 0);
  assert.deepEqual(getPlace(button), [10, 150], "only connectors do this");

  // Up and down along the edge, but not under the strip with the name and the corner
  drag(socket, 20, -500 + 340);
  assert.deepEqual(getPlace(socket), [0, 36]);
  drag(socket, -20, 280);
  assert.deepEqual(getPlace(socket), [0, 400 - 32 - 100]);
  drag(socket, 50, -100);
  assert.deepEqual([getPlace(socket), getSide(socket)], [[50, 168], "left"], "farther away it is free again");
  drag(socket, -200, 0);
  assert.deepEqual(getPlace(socket), [-150, 168], "and outside of the board too");
  for (let i = 0; i < 4; i += 1) await view.history.undo();
  assert.deepEqual([getPlace(socket), getSide(socket)], [[0, 160], "left"]);
});

test("a click does not bring a card to the edge", async () => {
  const { world, getPlace, drag } = createWorld();
  world.boards.add(at(0, 0, 800, 400));
  const socket = await spawn(world, "socket", 20, 100, PCI, "left");
  drag(socket, 2, 1);
  assert.deepEqual(getPlace(socket), [22, 101]);
  drag(socket, 5, 0);
  assert.deepEqual(getPlace(socket), [0, 101]);
  drag(socket, 1, 1);
  assert.deepEqual(getPlace(socket), [0, 102], "one that stands there stays");
});

test("a usual socket has the same width at the right edge whatever it shows", async () => {
  const { world, view, getPlace, drag } = createWorld();
  world.boards.add(at(0, 0, 800, 400));
  const [socket, plug] = [await spawn(world, "socket", 400, 100), await spawn(world, "plug", 688, 100)];
  world.linkPlug(socket.id, plug.id);
  assert.deepEqual(view._boardDocks.getFixedIds(), new Set());
  drag(socket, 150, 0);
  assert.deepEqual(getPlace(socket), [520, 100]);
  assert.deepEqual(getPlace(plug), [520 + 230 + CONNECTOR_GAP, 100], "its plug comes along");
  assert.deepEqual(view._boardDocks.getFixedIds(), new Set([socket.id]));
});

test("a usual socket does not jump between the edge and the mouse", async () => {
  for (const isMinimal of [false, true]) {
    const { world, view, getPlace } = createWorld();
    world.boards.add(at(0, 0, 800, 400));
    const socket = await spawn(world, "socket", 300, 100);
    const { getCardBox } = view;
    let isFixed = false; // as with .is-at-edge in nodes.css
    view.refreshReadouts = () => { isFixed = view._boardDocks.getFixedIds().has(socket.id); };
    const [narrow, wide] = isMinimal ? [130, 200] : [230, 280];
    view.getCardBox = (id) => ({ ...getCardBox(id), isMinimal, width: isFixed ? wide : narrow });
    const mouse = press(view, socket);
    const columns = [];
    for (let x = 1; x < 450; x += 4) {
      mouse.move(x, 0);
      columns.push(getPlace(socket)[0]);
    }
    mouse.release();
    const atEdge = columns.map((x) => x === 800 - wide);
    assert.ok(atEdge.indexOf(true) > 10 && atEdge.lastIndexOf(true) < atEdge.length - 5);
    assert.ok(atEdge.slice(atEdge.indexOf(true), atEdge.lastIndexOf(true)).every(Boolean), `${columns}`);
  }
});

test("a board goes into a slot with everything that stands on it", async () => {
  const { world, view, main, slots, chip, createCard, getPlace, drag } = await createComputer();
  const { board, plug, button } = await createCard(900, 300);
  const before = [board, plug, button].map(getPlace);
  drag(board, -250, -260); // 34 pixels from the first slot
  const x = 600 + CONNECTOR_GAP;
  assert.equal(plug.linkedSocketId, slots[0].id);
  assert.deepEqual([board, plug, button].map(getPlace), [[x, 0], [x, 40], [x + 160, 60]]);
  assert.deepEqual(button.worldOrigin.slice(0, 2), [2 * (x + 160), -120], "the entities follow");
  assert.deepEqual([getPlace(main), getPlace(chip)], [[0, 0], [50, 100]]);

  // From now on it goes with the motherboard, but not the other way round
  drag(main, 100, 30);
  assert.deepEqual([main, chip, board, plug, button].map(getPlace), [[100, 30], [150, 130], [x + 100, 30], [x + 100, 70], [x + 260, 90]]);
  assert.deepEqual(view.withoutBoardContent([main, board, chip, plug]), [main]);
  drag(board, 20, 30);
  assert.deepEqual([board, plug].map(getPlace), [[x + 100, 30], [x + 100, 70]], "it was not pulled out");
  assert.equal(plug.linkedSocketId, slots[0].id);
  drag(board, 300, 30);
  assert.deepEqual([main, board, plug, button].map(getPlace), [[100, 30], [x + 400, 60], [x + 400, 100], [x + 560, 120]]);
  assert.equal(plug.linkedSocketId, null);

  for (let i = 0; i < 2; i += 1) await view.history.undo();
  assert.equal(plug.linkedSocketId, slots[0].id);
  await view.history.undo();
  assert.deepEqual([board, plug, button].map(getPlace), before);
  assert.deepEqual([plug.linkedSocketId, slots.map(getPlace)], [null, [[370, 40], [370, 160], [370, 280]]]);
});

test("a board in a slot belongs there, whatever it covers", async () => {
  const { world, main, slots, createCard, getPlace, drag } = await createComputer();
  const lying = await createCard(700, -40, 400); // the other one is in the way of it
  const { board, plug, button } = await createCard(700, 700, 200);
  world.updateNode(lying.plug.id, { position: { x: 700, y: 290 } });
  world.updateNode(lying.button.id, { position: { x: 860, y: 290 } });
  drag(board, -70, -580);
  assert.deepEqual([plug.linkedSocketId, getPlace(board)], [slots[1].id, [616, 120]]);
  drag(lying.board, 0, -500);
  assert.deepEqual([lying.board, lying.plug, lying.button].map(getPlace), [[700, -540], [700, -210], [860, -210]]);
  assert.deepEqual([board, plug, button].map(getPlace), [[616, 120], [616, 160], [776, 180]]);

  // On a table with the whole computer it stands on that one
  const table = world.boards.add(at(-100, -100, 1500, 1000));
  drag(table, 50, 50);
  assert.deepEqual([main, board, button].map(getPlace), [[50, 50], [666, 170], [826, 230]]);
});

test("the slots below a board make room for it", async () => {
  const { world, view, main, slots, createCard, getPlace, drag } = await createComputer();
  const [first, second] = [await createCard(700, 700, 260), await createCard(1500, 700, 220)];
  drag(second.board, 1500 - 2384, -580); // into the second slot
  assert.equal(second.plug.linkedSocketId, slots[1].id);
  assert.deepEqual([getPlace(second.board), slots.map(({ id }) => world.nodes.get(id).position.y)], [[616, 120], [40, 160, 343]]);
  assert.equal(main.height, 500);

  // The first one is so high that the others with the second board have to go farther down
  drag(first.board, -90, -690);
  assert.equal(first.plug.linkedSocketId, slots[0].id);
  assert.deepEqual([first.board, first.plug, first.button].map(getPlace), [[616, 0], [616, 40], [776, 60]]);
  assert.deepEqual([second.board, second.plug, second.button].map(getPlace), [[616, 268], [616, 308], [776, 328]]);
  assert.deepEqual(slots.map(getPlace), [[370, 40], [370, 308], [370, 491]]);
  assert.equal(main.height, 491 + 100 + 32, "the motherboard gets higher");
  const changed = await view.history.undo();
  assert.ok(changed.includes(main));
  assert.deepEqual([main.height, getPlace(second.board), getPlace(second.button)], [500, [616, 120], [776, 180]]);
  await view.history.redo();
  assert.deepEqual([main.height, getPlace(second.board), getPlace(second.button)], [623, [616, 268], [776, 328]]);
});

test("a socket that comes to a board takes it, and the plug comes with the board", async () => {
  const { world, createCard, getPlace, getSide, drag } = await createComputer();
  const { board, plug, button } = await createCard(2000, 0);
  const socket = await spawn(world, "socket", 1500, 0, PCI, "right"); // on no board
  drag(socket, 230, 60);
  assert.equal(plug.linkedSocketId, socket.id);
  assert.deepEqual([socket, board, plug, button].map(getPlace), [[1730, 60], [1976, 20], [1976, 60], [2136, 80]]);

  // Its own card moves the board too, and the plug alone leaves it
  drag(socket, 0, 100);
  assert.deepEqual([socket, board, button].map(getPlace), [[1730, 160], [1976, 120], [2136, 180]]);
  drag(plug, 0, 300);
  assert.deepEqual([plug.linkedSocketId, getPlace(board), getPlace(plug)], [null, [1976, 120], [1976, 460]]);

  // A board cannot turn, so its plug has to look to the socket
  const wrong = await spawn(world, "socket", 1500, 1000, PCI, "left");
  world.boards.add(at(1300, 960, 240, 200));
  const other = await spawn(world, "plug", 1300, 1000, PCI, "left");
  drag(wrong, 40, 10);
  assert.deepEqual([wrong.linkedPlugId, getSide(other)], [null, "left"]);
});

test("a motherboard that is moved to a card takes it too", async () => {
  const { main, slots, createCard, getPlace, drag } = await createComputer();
  const { board, plug, button } = await createCard(1000, 120);
  drag(main, 350, 30);
  assert.equal(plug.linkedSocketId, slots[1].id);
  assert.deepEqual([main, board, plug, button].map(getPlace), [[350, 30], [966, 150], [966, 190], [1126, 210]]);
});

test("copies and Shift+Delete have a board without those in its slots, a card in a slot is whole", async () => {
  const { view, main, slots, chip, createCard, drag } = await createComputer();
  const { board, plug, button } = await createCard(700, 100);
  drag(board, -70, -100);
  assert.equal(plug.linkedSocketId, slots[0].id);
  assert.deepEqual(view.getWholeBoardContent([main]), { entities: [...slots, chip], boards: [main] });
  assert.deepEqual(view.getWholeBoardContent([board]), { entities: [plug, button], boards: [board] });
});

test("cards at the right edge go along with it, and a board in a socket stays there", async () => {
  const { view, main, slots, createCard, getPlace, drag, world } = await createComputer();
  const { board, plug, button } = await createCard(700, 100);
  drag(board, -70, -100);
  const grip = press(view, main, { isGrip: true });
  grip.move(500, 10);
  grip.move(100, 20);
  grip.release();
  assert.deepEqual([main.width, main.height, slots.map((slot) => getPlace(slot)[0])], [700, 520, [470, 470, 470]]);
  assert.deepEqual([board, plug, button].map(getPlace), [[716, 0], [716, 40], [876, 60]]);
  await view.history.undo();
  assert.deepEqual([main.width, getPlace(slots[0]), getPlace(button)], [600, [370, 40], [776, 60]]);

  // At the left edge of the motherboard the card has its plug at the right
  const left = await spawn(world, "socket", 0, 60, PCI, "left");
  const card = world.boards.add(at(-416, 20, 400, 200));
  const cardPlug = await spawn(world, "plug", -16 - 230, 60, PCI, "right");
  world.linkPlug(left.id, cardPlug.id);
  view.changeBoard(card, { width: 500 });
  assert.deepEqual([getPlace(card), card.width, getPlace(cardPlug)], [[-516, 20], 500, [-246, 60]]);
});

test("a board sticks to the edges of the one that it lies on, and its connectors look out of both", async () => {
  const { world, view, getPlace, getSide, drag } = createWorld();
  const main = world.boards.add(at(0, 0, 1000, 800));
  const small = world.boards.add(at(1500, 100, 400, 200));
  const socket = await spawn(world, "socket", 1500 + 400 - 230, 140, PCI, "right");
  const all = () => [small, socket].map(getPlace);

  drag(small, -870, 100); // 30 pixels over the edge
  assert.deepEqual([all(), getSide(socket)], [[[600, 200], [770, 240]], "right"]);
  assert.equal(small.board, main.id);
  drag(small, -35, 50);
  assert.deepEqual(all(), [[600, 250], [770, 290]]);
  drag(small, -36, 0);
  assert.deepEqual(all(), [[564, 250], [734, 290]], "it leaves the edge");
  drag(small, -580, -400);
  assert.deepEqual(getPlace(small), [-16, -150], "its middle is not on the board any more");
  drag(small, 0, 170);
  assert.deepEqual(getPlace(small), [0, 36], "not under the strip with the name");
  drag(small, 590, 600);
  assert.deepEqual(getPlace(small), [600, 800 - 32 - 200], "nor on the corner");
  await view.history.undo();
  assert.deepEqual(all(), [[0, 36], [170, 76]]);

  // On a canvas that is zoomed out the way on the screen counts, and several boards in the hand do not stick
  view._getZoom = () => 0.1;
  drag(small, 480, 100);
  assert.deepEqual(getPlace(small), [600, 136]);
  view._getZoom = () => 1;
  const other = world.boards.add(at(3000, 0, 300, 200));
  view.select([small, other]);
  const mouse = press(view, small);
  mouse.move(-20, 0);
  mouse.release();
  assert.deepEqual([small, other].map(getPlace), [[580, 136], [2980, 0]]);
});

test("boards at the right edge go along when the one below them gets another size, and a corner sticks too", async () => {
  const { world, view, main, slots, createCard, getPlace, drag } = await createComputer();
  world.boards.change(main.id, { width: 1500 });
  for (const slot of slots) world.updateNode(slot.id, { position: { x: 300, y: getPlace(slot)[1] } });
  const inner = world.boards.add(at(300 - 20, 30, 250, 440)); // the slots stand at its right edge
  const free = world.boards.add(at(1300, 100, 200, 120));
  const { board, plug } = await createCard(700, 100);
  drag(board, -(700 - 516) + 5, -100); // into the first slot
  assert.deepEqual([plug.linkedSocketId, getPlace(board)], [slots[0].id, [546, 0]]);
  assert.deepEqual([board.board, inner.board], [main.id, main.id]);

  const pull = (target, x, y) => {
    const grip = press(view, target, { isGrip: true });
    grip.move(x, y);
    grip.release();
  };
  pull(main, 100, 0);
  assert.deepEqual([main.width, getPlace(free), getPlace(board), getPlace(inner)], [1600, [1400, 100], [546, 0], [280, 30]]);
  await view.history.undo();
  assert.deepEqual([main.width, getPlace(free)], [1500, [1300, 100]]);

  // The card gets as long as the motherboard, and the motherboard as long as a card in a slot
  pull(board, 530, 0);
  assert.equal(546 + board.width, 1500);
  pull(board, -150, 0);
  assert.equal(546 + board.width, 1350);
  pull(main, -130, 0);
  assert.deepEqual([main.width, getPlace(free)], [1350, [1150, 100]]);
});

test("a board in a slot ends at the edge of the motherboard", async () => {
  const { world, view, main, createCard, getPlace, drag } = await createComputer();
  world.boards.change(main.id, { width: 1000 });
  const slot = await spawn(world, "socket", 300, 380, PCI, "right"); // not at the edge
  const { board, plug } = await createCard(1500, 100);
  const port = await spawn(world, "socket", 1500 + 400 - 230, 180, PCI, "right"); // looks out of the card
  const inSlot = 300 + 230 + CONNECTOR_GAP; // where a card begins then

  // It ends 1000 - inSlot - 400 pixels too early, that is too much to do something
  drag(board, inSlot - 1500 + 9, 240 + 5);
  assert.deepEqual([plug.linkedSocketId, getPlace(board), board.width], [slot.id, [inSlot, 340], 400]);

  // The slot takes the card to the edge
  drag(slot, 1000 - 400 - inSlot - 20, 30);
  assert.deepEqual([getPlace(slot), getPlace(board), getPlace(port)], [[600 - CONNECTOR_GAP - 230, 410], [600, 370], [770, 450]]);
  assert.equal(board.width, 400);

  // Another slot is a bit nearer to the edge: the card gets shorter, and longer again in the first one
  const other = await spawn(world, "socket", 620 - CONNECTOR_GAP - 230, 60, PCI, "right");
  drag(board, 25, -350);
  assert.deepEqual([plug.linkedSocketId, getPlace(board), board.width, getPlace(port)], [other.id, [620, 20], 380, [770, 100]]);
  await view.history.undo();
  assert.deepEqual([plug.linkedSocketId, getPlace(board), board.width, getPlace(port)], [slot.id, [600, 370], 400, [770, 450]]);
  await view.history.redo();
  assert.deepEqual([plug.linkedSocketId, board.width], [other.id, 380]);
  slot.cooldownUntil = 0; // it has just lost its plug
  drag(board, -25, 353);
  assert.deepEqual([plug.linkedSocketId, getPlace(board), board.width, getPlace(port)], [slot.id, [600, 370], 400, [770, 450]]);
});

test("a connector at an edge turns to the other edge of its board", async () => {
  const { view, main, slots, createCard, getPlace, getSide, drag } = await createComputer();
  view.turnConnector(slots[2], "left");
  assert.deepEqual([getPlace(slots[2]), getSide(slots[2])], [[0, 280], "left"]);
  const { board, plug } = await createCard(700, 100);
  drag(board, -70, -100);
  view.turnConnector(slots[0], "left");
  assert.deepEqual([getPlace(slots[0]), getSide(slots[0]), getSide(plug)], [[0, 40], "left", "right"]);
  assert.deepEqual([getPlace(main), getPlace(board), getPlace(plug)], [[0, 0], [-416, 0], [-246, 40]]);
  view.turnConnector(plug, "left");
  assert.deepEqual([getPlace(slots[0]), getPlace(board), getPlace(plug)], [[370, 40], [616, 0], [616, 40]]);
});

test("cards that get another size stay at their edges", async () => {
  const { world, view, main, slots, createCard, getPlace, drag } = await createComputer();
  const { board, plug } = await createCard(700, 100);
  drag(board, -70, -100);
  const { getCardBox } = view;
  const sizes = new Map();
  view.getCardBox = (id) => ({ ...getCardBox(id), ...sizes.get(id) });
  const resize = (entity, size) => view._change(() => sizes.set(entity.id, size));

  resize(slots[0], { width: 200, height: 100 });
  assert.deepEqual([getPlace(slots[0]), getPlace(board)], [[400, 40], [616, 0]]);
  const rows = () => slots.map(({ id }) => world.nodes.get(id).position.y);
  const [, second, third] = rows();
  resize(slots[1], { width: 230, height: 180 });
  assert.deepEqual(rows(), [40, second, second + 188]);
  assert.ok(second + 188 > third);
  assert.equal(main.height, Math.max(500, second + 188 + 132));
  resize(plug, { width: 300, height: 100 });
  assert.deepEqual([getPlace(plug), getPlace(board)], [[616, 40], [616, 0]]);

  // Another view of the card, as the page shows it, and back again
  const node = world.nodes.get(slots[0].id);
  view.refreshReadouts = () => sizes.set(node.id, node.cardView === "full" ? { width: 230, height: 400 } : { width: 200, height: 80 });
  world.updateNode(node.id, { cardView: "minimal" });
  view.refreshReadouts();
  world.subscribe(({ type, props }) => type === "node:changed" && props.cardView && view._updateNodeCard(node));
  const before = [...slots, board, plug].map(getPlace);
  view.history.track(() => world.updateNode(node.id, { cardView: "full" }));
  assert.deepEqual([getPlace(slots[0]), getPlace(plug), rows()[1]], [[370, 40], [616, 40], 448]);
  const changed = await view.history.undo();
  assert.ok(changed.includes(slots[0]));
  assert.deepEqual([node.cardView, [...slots, board, plug].map(getPlace)], ["minimal", before]);
  await view.history.redo();
  assert.deepEqual([node.cardView, rows()[1]], ["full", 448]);
});

test("a blueprint needs nothing more for a board in a slot", async () => {
  const { world, createCard, drag } = await createComputer();
  const { board } = await createCard(700, 100);
  drag(board, -70, -100);
  const next = createWorld();
  const { boards, idMap } = await importBlueprint(next.world, JSON.parse(JSON.stringify(exportBlueprint(world))));
  const [main, card] = [...boards.values()];
  next.drag(main, 1000, 0);
  assert.deepEqual([next.getPlace(main), next.getPlace(card)], [[1000, 0], [1616, 0]]);
  assert.equal(idMap.size, world.entities.size);
});

test("a board takes back all cables that it has lost on the way, and near ones also later", async () => {
  const { world, view, getPlace } = createWorld();
  const board = world.boards.add(at(2000, 0, 800, 600));
  const pairs = [];
  for (const y of [100, 250, 400]) {
    const [near, far] = [await spawn(world, "socket", 2000, y, {}, "left"), await spawn(world, "socket", 1300, y)];
    const plugs = await world.cables.create({ x: 1700, y });
    world.cables.setLook(plugs[0].id, { length: 900 });
    view._dock(plugs[0], far);
    view._dock(plugs[1], near);
    pairs.push({ near, plug: plugs[1] });
  }
  // A cord from the board to a socket that stands beside it
  const [keyboard, port] = [await spawn(world, "socket", 2500, 100, {}, "right"), await spawn(world, "socket", 3100, 100, {}, "left")];
  await view.addRope(keyboard);
  const cord = world.cables.getCordPlug(keyboard.id);
  view._dock(cord, port);
  pairs.push({ near: port, plug: cord });
  const isLinked = () => pairs.map(({ near, plug }) => plug.linkedSocketId === near.id);
  const places = pairs.map(({ plug }) => getPlace(plug));
  const all = [true, true, true, true];

  const way = press(view, board);
  way.move(400, 0);
  assert.deepEqual(isLinked(), [false, false, false, true]);
  way.move(-1500, 0);
  assert.deepEqual(isLinked(), [false, false, false, false]);
  way.move(0, 0);
  way.release();
  assert.deepEqual([isLinked(), pairs.map(({ plug }) => getPlace(plug)), getPlace(board)], [all, places, [2000, 0]]);

  const farther = press(view, board);
  farther.move(400, 0);
  farther.release();
  assert.deepEqual(isLinked(), [false, false, false, true]);
  const back = press(view, board);
  back.move(-400, 0);
  back.release();
  assert.deepEqual([isLinked(), pairs.map(({ plug }) => getPlace(plug))], [all, places]);
  await view.history.undo();
  assert.deepEqual([isLinked(), getPlace(board)], [[false, false, false, true], [2400, 0]], "it was one step");
});

const getContent = (view, board) => {
  const { entities, boards } = view._boardDocks.look().getContent([board]);
  return [new Set(entities), new Set(boards)];
};
const only = (board, ...entities) => [new Set(entities), new Set([board])];

test("boards that are dropped half over each other do not mix", async () => {
  const { world, view, slots, createCard, getPlace, drag } = await createComputer();
  const [gpu, hdd] = [await createCard(700, 700, 260), await createCard(1500, 700, 200)];
  const gpuCards = only(gpu.board, gpu.plug, gpu.button);
  const hddCards = only(hdd.board, hdd.plug, hdd.button);
  drag(gpu.board, 700, 20); // most of its cards are over the smaller board now, and the middle of that one is over it
  assert.deepEqual([getContent(view, gpu.board), getContent(view, hdd.board)], [gpuCards, hddCards]);

  // Each one moves alone, and the plug is still at its edge
  drag(gpu.board, 10, 0);
  drag(hdd.board, 150, 30);
  drag(gpu.board, 0, 5);
  assert.deepEqual([gpu.board, gpu.plug, gpu.button].map(getPlace), [[1410, 725], [1410, 765], [1570, 785]]);
  assert.deepEqual([hdd.board, hdd.plug, hdd.button].map(getPlace), [[1650, 730], [1650, 770], [1810, 790]]);
  drag(gpu.board, 620 - 1410, 10 - 725);
  assert.deepEqual([gpu.plug.linkedSocketId, getPlace(gpu.board)], [slots[0].id, [616, 0]]);
  assert.deepEqual(getContent(view, hdd.board), hddCards);

  for (let i = 0; i < 4; i += 1) await view.history.undo();
  assert.deepEqual([getContent(view, gpu.board), getContent(view, hdd.board)], [gpuCards, hddCards]);
  await view.history.undo();
  assert.deepEqual([getPlace(gpu.board), getPlace(gpu.plug)], [[700, 700], [700, 740]]);

  // A blueprint has it too, and so have copies
  await view.history.redo();
  const next = createWorld();
  const { boards, idMap } = await importBlueprint(next.world, JSON.parse(JSON.stringify(exportBlueprint(world))));
  const find = ({ id }) => next.world.entities.get(idMap.get(id));
  const newHdd = boards.get(hdd.board.id);
  assert.deepEqual(getContent(next.view, newHdd), only(newHdd, find(hdd.plug), find(hdd.button)));
  const copy = copyNodes(world, [gpu.plug, gpu.button, hdd.button], (id) => view.getCardBox(id), [gpu.board]);
  const pasted = await importBlueprint(world, moveCopy(copy, { x: 5000, y: 0 }), { clearExisting: false });
  const [board, plug, button, alone] = [
    pasted.boards.get(gpu.board.id), ...[gpu.plug, gpu.button, hdd.button].map(({ id }) => world.entities.get(pasted.idMap.get(id)))
  ];
  assert.deepEqual(getContent(view, board), only(board, plug, button, alone), "a card without its board stands on what is there");
});

test("a card belongs to its board until it is moved by itself", async () => {
  const { world, view, getPlace, drag } = createWorld();
  const [first, second] = [world.boards.add(at(0, 0, 600, 400)), world.boards.add(at(1000, 0, 500, 300))];
  const [card, loose] = [await spawn(world, "button", 300, 100), await spawn(world, "button", 700, 100)];
  const getBoards = () => [card, loose].map((entity) => view._boardDocks.findBoard(entity));
  drag(second, -500, 0);
  assert.deepEqual(getBoards(), [first, second], "only what stood nowhere goes onto the board that comes under it");
  drag(second, -250, 0);
  assert.deepEqual([getBoards(), getPlace(card), getPlace(loose)], [[first, second], [300, 100], [450, 100]]);
  drag(card, 10, 0);
  assert.deepEqual(getBoards(), [second, second]);
  await view.history.undo();
  assert.deepEqual([getBoards(), getPlace(card)], [[first, second], [300, 100]]);
  await view.history.redo();
  assert.deepEqual(getBoards(), [second, second]);

  // It leaves a board that gets too small for it
  view.changeBoard(second, { width: 150 });
  assert.deepEqual(getBoards(), [first, first]);
});

test("a board goes onto another one that comes under it only as a whole", async () => {
  const { world, view, drag } = createWorld();
  const [big, small, other] = [at(0, 0, 900, 600), at(1200, 0, 300, 200), at(1200, 400, 300, 200)].map((props) => world.boards.add(props));
  const getBoards = () => [small, other].map((board) => view._boardDocks.findLowerBoard(board));
  drag(big, 500, 0); // it ends at 1400
  assert.deepEqual(getBoards(), [null, null]);
  drag(big, 200, 0);
  assert.deepEqual(getBoards(), [big, big]);
  drag(small, 240, 0); // the user puts it there: its middle is enough
  assert.deepEqual(getBoards(), [big, big]);
  drag(small, 20, 0);
  assert.deepEqual(getBoards(), [null, big]);
});

test("what stood on a board that is removed belongs to the one below it", async () => {
  const { world, view, getPlace, drag } = createWorld();
  const [table, first, second] = [at(0, 0, 2000, 900), at(100, 100, 500, 400), at(1000, 100, 600, 400)].map((props) => world.boards.add(props));
  const card = await spawn(world, "button", 300, 200);
  drag(second, -900, 0); // under the first one
  const find = () => view._boardDocks.findBoard(card);
  assert.equal(find(), first);
  view.history.track(() => view.removeBoards([first]));
  assert.equal(find(), table);
  drag(second, 0, 100);
  assert.deepEqual([find(), getPlace(card)], [table, [300, 200]]);
  for (let i = 0; i < 2; i += 1) await view.history.undo();
  assert.equal(find(), world.boards.get(first.id));

  // A new board takes only the cards that it was made for
  const other = await spawn(world, "button", 1500, 600);
  const [one, two] = [await spawn(world, "button", 1200, 600), await spawn(world, "button", 1200, 720)];
  const board = view.history.track(() => view.addBoardUnder([one, two], at(1150, 550, 700, 300)));
  assert.deepEqual([one, two, other].map((entity) => view._boardDocks.findBoard(entity)), [board, board, table]);
  await view.history.undo();
  assert.deepEqual([one, two, other].map((entity) => view._boardDocks.findBoard(entity)), [table, table, table]);
});

test("blueprints that do not say what stands on a board, or say something wrong, work too", async () => {
  const { world, view, main, slots, chip } = await createComputer();
  view._boardDocks.remember();
  const blueprint = JSON.parse(JSON.stringify(exportBlueprint(world)));
  assert.deepEqual([blueprint.boards[0].board, blueprint.entities.map(({ node }) => node.board)], [null, Array(4).fill(main.id)]);
  for (const change of [
    (item) => delete item.board,
    (item) => { item.board = "board_77"; },
    (item) => { item.board = item.id ?? 5; }
  ]) {
    const damaged = structuredClone(blueprint);
    for (const item of [...damaged.boards, ...damaged.entities.map(({ node }) => node)]) change(item);
    const next = createWorld();
    const { boards, idMap } = await importBlueprint(next.world, damaged);
    const [board] = boards.values();
    const cards = [...slots, chip].map(({ id }) => next.world.entities.get(idMap.get(id)));
    assert.deepEqual(getContent(next.view, board), only(board, ...cards));
    next.drag(board, 100, 0);
    assert.deepEqual(next.getPlace(cards[3]), [150, 100]);
  }
});
