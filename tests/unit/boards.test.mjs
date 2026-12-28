import test from "node:test";
import assert from "node:assert/strict";
import { exportBlueprint, importBlueprint } from "../../js/circuit/blueprint.js";
import { Boards, BOARD_SIZE, findFreePlace } from "../../js/circuit/boards.js";
import { CircuitWorld } from "../../js/circuit/circuit_world.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { getRoomAbove } from "../../js/ui/nodes/boards/board_layer.js";
import { findInFrame } from "../../js/ui/nodes/canvas/selection_frame.js";
import { copyNodes, moveCopy } from "../../js/ui/nodes/node_clipboard.js";
import { createView, press, spawn } from "./test_view.mjs";

const at = (x, y, width, height) => ({ position: { x, y }, width, height });
const getIds = (items) => items.map(({ id }) => id);
const getPlace = (world, { id }) => Object.values((world.nodes.get(id) ?? world.boards.get(id)).position);

test("boards have valid properties whatever a blueprint says", () => {
  const events = [];
  const boards = new Boards(({ type, board }) => events.push(`${type} ${board.id}`));
  const usual = boards.add();
  assert.deepEqual(usual.getProps(), {
    position: { x: 120, y: 120 }, width: BOARD_SIZE.width, height: BOARD_SIZE.height, name: "", color: "#2f7a4d", look: "pcb",
    wires: "curves"
  });
  assert.equal(usual.displayName, "Board");
  const odd = boards.add({ position: { x: "\"><img>", y: 5 }, width: "abc", height: 1, name: 7, color: "red;}", look: "wood", wires: "pipes" });
  assert.deepEqual(odd.getProps(), { ...usual.getProps(), position: { x: 120, y: 5 }, height: BOARD_SIZE.minHeight });
  boards.change(odd.id, { name: " CPU ", color: "#ABCDEF", look: "metal", width: "300.4", id: "x" });
  assert.deepEqual([odd.displayName, odd.color, odd.look, odd.width, odd.height, odd.id], ["CPU", "#abcdef", "metal", 300, 80, "board_2"]);
  boards.change("board_9", { name: "nobody" });
  boards.remove("board_9");

  // One that was removed gets its number back, unless another one has it
  boards.remove(usual.id);
  assert.equal(boards.add({}).id, "board_3");
  assert.equal(boards.add({}, "board_1").id, "board_1");
  assert.equal(boards.add({}, "board_1").id, "board_4");
  assert.deepEqual(events, [
    "board:added board_1", "board:added board_2", "board:changed board_2", "board:removed board_1",
    "board:added board_3", "board:added board_1", "board:added board_4"
  ]);
});

test("what lies on a board has its middle there, and smaller boards lie on bigger ones", () => {
  const boards = new Boards(() => {});
  const small = boards.add(at(100, 100, 200, 200));
  const big = boards.add(at(0, 0, 1000, 800));
  const twin = boards.add(at(100, 100, 200, 200));
  const overhanging = boards.add(at(900, 700, 180, 180)); // its middle is on the big one, that of its card is not
  const outside = boards.add(at(2000, 0, 300, 300));
  assert.deepEqual(boards.getAll(), [big, outside, small, twin, overhanging], "from the bottom to the top");
  const box = (id, x, y) => ({ id, x, y, width: 100, height: 40 });
  assert.equal(boards.findUnder(box("a", 150, 150)), twin, "of two boards of the same size the later one is above");
  assert.equal(boards.findUnder(box("a", 951, 100)), null, "most of it is not on the board");
  assert.equal(boards.findUnder(box("a", 949, 100)), big);
  assert.deepEqual([big, small, twin].map((board) => boards.findUnder(board.box, board)), [null, big, small]);

});

test("a board has what stands on it and on the boards on it", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  const [big, small, overhanging, outside] = [
    at(0, 0, 1000, 800), at(100, 100, 300, 200), at(900, 700, 180, 180), at(2000, 0, 300, 300)
  ].map((props) => world.boards.add(props));
  const places = [[500, 500], [150, 150], [880, 750], [1500, 0]];
  const [onBig, onSmall, onOverhanging] = await Promise.all(places.map(([x, y]) => spawn(world, "button", x, y)));
  const getContent = (...boards) => {
    const content = view.getWholeBoardContent(boards);
    return [content.entities, new Set(content.boards)];
  };
  assert.deepEqual(getContent(big), [[onBig, onSmall, onOverhanging], new Set([big, small, overhanging])]);
  assert.deepEqual(getContent(small), [[onSmall], new Set([small])]);
  assert.deepEqual(getContent(outside, overhanging), [[onOverhanging], new Set([outside, overhanging])]);
  assert.deepEqual(getContent(), [[], new Set()]);
});

test("the strip with the name of a board only gets as high as there is room above it", () => {
  const box = (x, y, width, height) => ({ x, y, width, height });
  const [table, first, below, beside, half] = [
    box(0, 0, 1000, 900), box(20, 100, 400, 200), box(100, 340, 400, 200), box(600, 20, 300, 200), box(450, 500, 300, 200)
  ];
  const getRoom = (own, ...others) => getRoomAbove(own, [own, ...others]);
  assert.equal(getRoom(table, first, below), Infinity, "what lies on it is not in the way");
  assert.equal(getRoom(first, table, below, beside), 100 - 30 - 8, "the name of the one that it lies on");
  assert.equal(getRoom(below, table, first, beside), 340 - 300 - 8);
  assert.equal(getRoom(beside, table), 0, "there is none");
  assert.equal(getRoom(half, below), 500 - 370 - 8, "it covers a part of that one");
});

test("something new gets the nearest place that is free", () => {
  const box = { x: 0, y: 0, width: 100, height: 100 };
  assert.deepEqual(findFreePlace(box, []), { x: 0, y: 0 });
  assert.deepEqual(findFreePlace(box, [{ x: 120, y: 0, width: 50, height: 50 }]), { x: 0, y: 0 }, "it is just beside it");
  assert.deepEqual(findFreePlace(box, [{ x: 60, y: -500, width: 500, height: 1000 }]), { x: -60, y: 0 });
  assert.deepEqual(findFreePlace(box, [{ x: -500, y: 50, width: 1000, height: 1000 }]), { x: 0, y: -70 });
  // The first place beside it is taken too
  const wall = [{ x: -900, y: -10, width: 1000, height: 1000 }, { x: 150.5, y: -900, width: 99.3, height: 2000 }];
  assert.deepEqual(findFreePlace({ ...box, y: 300 }, wall), { x: 270, y: 300 });
});

test("blueprints have boards only if there are some", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  await spawn(world, "button", 10, 10);
  assert.equal("boards" in exportBlueprint(world), false);
  const board = world.boards.add({ ...at(0, 0, 400, 300), name: "CPU", color: "#5b3f8c", look: "metal" });
  const blueprint = JSON.parse(JSON.stringify(exportBlueprint(world)));
  assert.deepEqual(blueprint.boards, [{ id: board.id, ...board.getProps() }]);

  // Another circuit takes the place of this one, or its board comes along
  const { boards } = await importBlueprint(world, blueprint);
  const [copy, ...others] = world.boards.getAll();
  assert.deepEqual([others, boards.get(board.id), copy.getProps()], [[], copy, board.getProps()]);
  assert.notEqual(copy.id, board.id);
  await importBlueprint(world, blueprint, { clearExisting: false });
  assert.equal(world.boards.getAll().length, 2);
  await importBlueprint(world, { entities: [], boards: [null, 5] });
  assert.equal(world.boards.getAll().length, 2, "damaged ones are usual ones");
  await importBlueprint(world, { entities: [] });
  assert.deepEqual(world.boards.getAll(), []);
});

test("a board moves with everything that stands on it, and going back is one step", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  const big = world.boards.add(at(0, 0, 1000, 800));
  const small = world.boards.add(at(500, 400, 300, 200));
  const other = world.boards.add(at(2000, 0, 1000, 800));
  const [button, chip, free] = [await spawn(world, "button", 50, 50), await spawn(world, "button", 520, 440), await spawn(world, "button", 1500, 0)];
  const getPlaces = () => [big, small, other, button, chip, free].map((item) => getPlace(world, item));
  const before = getPlaces();

  const click = press(view, big);
  click.move(2, 1);
  click.release();
  assert.deepEqual([getPlaces(), view.getSelected()], [before, [big]], "a click only selects it");

  const drag = press(view, big);
  drag.move(700, 0);
  drag.move(-100, 30); // on the way it took nothing along that is somewhere else
  drag.release();
  const after = [[-100, 30], [400, 430], [2000, 0], [-50, 80], [420, 470], [1500, 0]];
  assert.deepEqual(getPlaces(), after);
  assert.deepEqual(chip.worldOrigin.slice(0, 2), [840, -940], "the entities follow");
  const changed = await view.history.undo();
  assert.deepEqual(getPlaces(), before);
  assert.deepEqual([new Set(changed), view.withoutBoardContent(changed)], [new Set([button, chip, big, small]), [big]]);
  await view.history.redo();
  assert.deepEqual(getPlaces(), after);
  await view.history.undo();

  // The small one alone, and then a card with a board in the hand of a card
  const alone = press(view, small);
  alone.move(0, 10);
  alone.release();
  assert.deepEqual(getPlaces().slice(0, 5), [[0, 0], [500, 410], [2000, 0], [50, 50], [520, 450]]);
  view.select([free, small]);
  const group = press(view, free);
  group.move(5, 5);
  group.release();
  assert.deepEqual(getPlaces().slice(1), [[505, 415], [2000, 0], [50, 50], [525, 455], [1505, 5]]);

  // With Ctrl boards are added to what is selected and taken out again, a click takes one of them
  press(view, big, { ctrlKey: true }).release();
  assert.deepEqual(view.getSelected(), [free, big, small]);
  press(view, small, { ctrlKey: true }).release();
  assert.deepEqual(view.getSelected(), [free, big]);
  press(view, big).release();
  assert.deepEqual(view.getSelected(), [big]);
});

test("a board gets another size at its corner", () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  const board = world.boards.add(at(0, 0, 400, 300));
  const getSize = () => [board.width, board.height];
  const drag = press(view, board, { isGrip: true });
  drag.move(50, -20);
  assert.deepEqual(getSize(), [450, 280]);
  drag.move(-1000, 40);
  drag.release();
  assert.deepEqual([getSize(), view.getSelected()], [[BOARD_SIZE.minWidth, 340], [board]]);
  return view.history.undo().then(() => assert.deepEqual(getSize(), [400, 300]));
});

test("the board under a dragged card is marked if it is another one", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const marked = [];
  const view = createView(world);
  view._boardLayer = { mark: (board) => marked.push(board?.id ?? null), update() {} };
  world.boards.add(at(0, 0, 600, 400));
  const second = world.boards.add(at(1000, 0, 600, 400));
  const drag = press(view, await spawn(world, "button", 100, 100));
  for (const x of [50, 700, 1000]) drag.move(x, 0);
  drag.release();
  assert.deepEqual(marked, [null, null, second.id, null]);
});

test("plugs belong to the board of their sockets, and ropes hold them", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  const board = world.boards.add(at(0, -100, 700, 600));
  const [own, second, far] = [await spawn(world, "socket", 0, 0), await spawn(world, "socket", 0, 200), await spawn(world, "socket", 2000, 0, {}, "left")];
  const inside = await world.cables.create({ x: 0, y: 0 });
  view._dock(inside[0], own);
  world.updateNode(inside[1].id, { position: { x: 400, y: 100 } }); // it lies on the board
  const outside = await world.cables.create({ x: 0, y: 0 });
  view._dock(outside[0], second);
  view._dock(outside[1], far);
  world.cables.setLook(outside[0].id, { length: 5000 });
  const lying = await spawn(world, "plug", 1970, 0, {}, "right"); // in a socket that is somewhere else
  const getContent = (item) => new Set(view._boardDocks.look().getContent([item]).entities);
  assert.deepEqual(getContent(board), new Set([own, second, ...inside, outside[0]]));
  assert.deepEqual(new Set(view.getWholeBoardContent([board]).entities), new Set([own, second, ...inside]), "a cable is copied as a whole");
  world.updateNode(outside[1].id, { cardView: "full" });
  assert.deepEqual(new Set(view.getWholeBoardContent([board]).entities), new Set([own, second, ...inside]));

  const drag = press(view, board);
  drag.move(-100, 0);
  drag.move(-3000, 0);
  drag.release();
  assert.deepEqual([own, second].map((entity) => getPlace(world, entity)), [[-3000, 0], [-3000, 200]]);
  assert.deepEqual([inside[0].linkedSocketId, outside[0].linkedSocketId, outside[1].linkedSocketId], [own.id, null, far.id]);
  const [left] = getPlace(world, outside[0]);
  assert.ok(left > -1500, "the plug that was pulled out stays there");
  await view.history.undo();
  assert.equal(outside[0].linkedSocketId, second.id);
  assert.equal(getPlace(world, lying)[0], 1970);
});

test("the cord of a socket goes with its board, a cord from outside does not", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  const [keyboard, computer] = [world.boards.add(at(0, 0, 400, 300)), world.boards.add(at(1000, 0, 400, 300))];
  const [corded, plug] = await world.cables.createCord({ x: 50, y: 50 });
  const socket = await spawn(world, "socket", 1050, 50, {}, "left");
  view._dock(plug, socket);
  assert.deepEqual([keyboard, computer].map((board) => view.getWholeBoardContent([board]).entities), [[corded, plug], [socket]]);
  assert.deepEqual(new Set(view._boardDocks.look().getContent([computer]).entities), new Set([plug, socket]));
});

test("boards are copied with what stands on them and come back when they were removed", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  const board = world.boards.add({ ...at(0, 0, 500, 400), name: "Device" });
  const button = await spawn(world, "button", 20, 40);
  const copy = moveCopy(copyNodes(world, [button], (id) => view.getCardBox(id), [board]), { x: 1000, y: 100 });
  assert.deepEqual([copy.ids, copy.box], [[button.id, board.id], { x: 1000, y: 100, width: 500, height: 400 }]);
  const { idMap, boards } = await importBlueprint(world, copy, { clearExisting: false });
  const [newBoard, newButton] = [boards.get(board.id), world.entities.get(idMap.get(button.id))];
  assert.deepEqual([newBoard.name, getPlace(world, newBoard), getPlace(world, newButton)], ["Device", [1000, 100], [1020, 140]]);
  view.history.addCreated([newBoard, newButton]);

  view.history.track(() => {
    world.removeEntity(button.id);
    world.boards.remove(board.id);
  }, [button]);
  assert.deepEqual([world.boards.getAll(), world.entities.size], [[newBoard], 1]);
  const back = await view.history.undo();
  assert.deepEqual(getIds(back), [button.id, board.id]);
  assert.deepEqual(world.boards.get(board.id).getProps(), board.getProps());
  await view.history.undo();
  assert.deepEqual([getIds(world.boards.getAll()), world.entities.size], [[board.id], 1], "the copy is gone");
  await view.history.redo();
  assert.deepEqual([getIds(world.boards.getAll()), world.entities.size], [getIds([board, newBoard]), 2]);

  // Settings of a board are a step too
  const end = view.history.begin([board.id]);
  world.boards.change(board.id, { name: "Dev" });
  world.boards.change(board.id, { name: "Desk", color: "#112233" });
  end();
  await view.history.undo();
  assert.deepEqual([world.boards.get(board.id).name, world.boards.get(board.id).color], ["Device", "#2f7a4d"]);
});

test("a frame selects cards that it touches and boards that are completely in it", () => {
  const boxes = [{ id: "card", x: 0, y: 0, width: 100, height: 100 }, { id: "board", x: 0, y: 0, width: 100, height: 100, isBig: true }];
  assert.deepEqual(findInFrame({ x: 50, y: 50, width: 10, height: 10 }, boxes), ["card"]);
  assert.deepEqual(findInFrame({ x: -1, y: -1, width: 90, height: 200 }, boxes), ["card"]);
  assert.deepEqual(findInFrame({ x: -1, y: -1, width: 102, height: 102 }, boxes), ["card", "board"]);
});
