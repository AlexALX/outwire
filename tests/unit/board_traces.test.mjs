import test from "node:test";
import assert from "node:assert/strict";
import { exportBlueprint, importBlueprint } from "../../js/circuit/blueprint.js";
import { CircuitWorld } from "../../js/circuit/circuit_world.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { BoardTraces } from "../../js/ui/nodes/boards/board_traces.js";
import { drawTrace, routeTraces } from "../../js/ui/nodes/boards/trace_router.js";
import { createView, spawn } from "./test_view.mjs";

const box = (x, y, width, height) => ({ x, y, width, height });
const at = (x, y, direction) => ({ x, y, direction });
const wire = (id, start, end, net = id) => ({ id, net, start, end });

/** Is a part of this line in the box, more than its edge? */
const isUnder = (line, { x, y, width, height }) => line.some((point, i) => {
  if (!i) return false;
  const before = line[i - 1];
  return Array.from({ length: 101 }, (_, k) => k / 100).some((part) => {
    const [px, py] = [before.x + (point.x - before.x) * part, before.y + (point.y - before.y) * part];
    return px > x + 1 && px < x + width - 1 && py > y + 1 && py < y + height - 1;
  });
});

test("a trace goes around the cards and ends at its ports", () => {
  const walls = [box(40, 100, 200, 100), box(500, 100, 200, 100), box(340, 60, 60, 200)];
  const { lines, nets } = routeTraces({
    width: 800, height: 400, walls,
    wires: [wire("a", at(240, 150, 1), at(500, 150, -1)), wire("back", at(700, 180, 1), at(40, 150, -1))]
  });
  for (const [id, start, end] of [["a", [240, 150], [500, 150]], ["back", [700, 180], [40, 150]]]) {
    const line = lines.get(id);
    assert.deepEqual([line[0], line.at(-1)].map(({ x, y }) => [x, y]), [start, end]);
    for (const wall of walls) assert.equal(isUnder(line, wall), false, `${id} goes under a card`);
    for (const [i, { x, y }] of line.entries()) if (i) assert.ok(x === line[i - 1].x || y === line[i - 1].y, "only right angles");
  }
  assert.ok(nets.get("a").top.length);
  assert.deepEqual(routeTraces({ width: 800, height: 400, walls, wires: [] }), { lines: new Map(), nets: new Map() });
});

test("a trace that has no other way goes under a card", () => {
  const wall = box(200, 0, 100, 400); // from the top of the board to its bottom
  const { lines } = routeTraces({
    width: 500, height: 400, walls: [box(20, 100, 100, 80), wall, box(380, 100, 100, 80)],
    wires: [wire("a", at(120, 140, 1), at(380, 140, -1))]
  });
  assert.equal(isUnder(lines.get("a"), wall), true);
});

test("traces that cross use both sides of the board", () => {
  const { nets } = routeTraces({
    width: 600, height: 400, walls: [box(20, 80, 100, 200), box(480, 80, 100, 200)],
    wires: [wire("a", at(120, 100, 1), at(480, 260, -1)), wire("b", at(120, 260, 1), at(480, 100, -1))]
  });
  const all = [...nets.values()];
  assert.equal(all.flatMap(({ vias }) => vias).length, 2, "one goes below the other one");
  assert.equal(all.flatMap(({ bottom }) => bottom).length, 1);
});

test("wires of the same port are one trace that divides", () => {
  const walls = [box(20, 80, 100, 100), box(480, 40, 100, 60), box(480, 280, 100, 60)];
  const start = at(120, 130, 1);
  const { lines, nets } = routeTraces({
    width: 600, height: 400, walls, wires: [wire("a", start, at(480, 70, -1), "net"), wire("b", start, at(480, 310, -1), "net")]
  });
  assert.deepEqual([...nets.keys()], ["net"]);
  assert.deepEqual(nets.get("net").vias, [], "it does not cross itself");
  assert.deepEqual(new Set(lines.keys()), new Set(["a", "b"]));
  assert.deepEqual([...lines.values()].map((line) => line[0].y), [130, 130]);
});

test("ports that are at odd places still get a trace", () => {
  const { lines } = routeTraces({
    width: 120, height: 80, walls: [box(-50, -20, 100, 60), box(90, 20, 100, 200)],
    wires: [wire("a", at(50, -10, 1), at(90, 150, -1)), wire("same", at(50, 30, 1), at(-50, 30, -1)), wire("near", at(50, 33, 1), at(90, 30, -1))]
  });
  for (const line of lines.values()) assert.ok(line.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y)));
  assert.equal(lines.size, 3);
});

test("turns are cut off", () => {
  assert.equal(drawTrace([at(0, 0), at(100, 0), at(100, 100)]), "M0 0L86 0L100 14L100 100");
  assert.equal(drawTrace([at(0, 0), at(10, 0), at(10, 100)]), "M0 0L5 0L10 5L10 100");
  assert.equal(drawTrace([at(0, 0), at(10, 5), at(30, 5)]), "M0 0L10 5L30 5", "only right angles");
});

/** Two buttons and a lamp on a board, with the traces of a page. Cards are 230 x 100 there. */
async function createBoard() {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const view = createView(world);
  const board = world.boards.add({ position: { x: 1000, y: 1000 }, width: 1200, height: 600, wires: "traces" });
  const [first, second, lamp] = await Promise.all([
    spawn(world, "button", 1050, 1100), spawn(world, "button", 1050, 1300), spawn(world, "indicator", 1700, 1200)
  ]);
  world.connect(first.id, "Out", lamp.id, "A");
  const state = { isBusy: false, dueCount: 0, shown: new Map() };
  const traces = new BoardTraces({
    world,
    docks: view._boardDocks,
    getCardBox: (id) => view.getCardBox(id),
    getCardOwner: (id) => world.entities.get(id),
    isBusy: () => state.isBusy,
    show: (id, markup) => state.shown.set(id, markup),
    onDue: () => { state.dueCount++; state.ids = update(); }
  });
  const getEnd = (id, direction) => {
    const { x, y } = world.nodes.get(id).position;
    return { x: x + (direction > 0 ? 210 : 20), y: y + 50, direction };
  };
  const update = () => [...traces.update([...world.wires.values()].map(({ id, fromId, fromPort, toId }) => (
    { id, fromId, fromPort, toId, type: "n", start: getEnd(fromId, 1), end: getEnd(toId, -1) }
  )))];
  return { world, view, board, first, second, lamp, traces, state, update };
}

test("wires get their traces when everything stands still", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { world, board, first, second, lamp, state, update } = await createBoard();
  const [{ id }] = world.wires.values();
  assert.deepEqual(update(), [], "first it is a curve");
  t.mock.timers.tick(60);
  update();
  t.mock.timers.tick(30);
  assert.deepEqual([state.dueCount, state.ids], [1, [id]], "a page that draws often does not hold it up");
  const markup = state.shown.get(board.id);
  assert.match(markup, /class="trace trace--top wire-type--n" d="M280 150L/, "from the edge of the card, seen from the board");
  assert.ok(markup.includes(`data-wire-id="${id}"`));
  t.mock.timers.tick(1000);
  assert.deepEqual([update(), state.dueCount], [[id], 1], "nothing has changed");

  // With the board everything on it moves, and the traces stay as they are
  state.shown.clear();
  world.boards.change(board.id, { position: { x: 1300, y: 900 } });
  for (const { id: entityId } of [first, second, lamp]) {
    const { x, y } = world.nodes.get(entityId).position;
    world.updateNode(entityId, { position: { x: x + 300, y: y - 100 } });
  }
  assert.deepEqual([update(), state.shown.size], [[id], 0]);

  // A card in the hand
  state.isBusy = true;
  world.updateNode(lamp.id, { position: { x: 2050, y: 1200 } });
  assert.deepEqual(update(), [], "its wire is a curve again");
  assert.equal(state.shown.get(board.id), "");
  t.mock.timers.tick(1000);
  assert.equal(state.dueCount, 1);
  state.isBusy = false;
  update();
  t.mock.timers.tick(100);
  assert.deepEqual([state.dueCount, state.ids], [2, [id]]);

  // Another wire does not disturb those that are there
  world.connect(second.id, "Out", first.id, "Set");
  assert.deepEqual(update(), [id]);
  t.mock.timers.tick(100);
  assert.equal(state.ids.length, 2);

  world.boards.change(board.id, { wires: "curves" });
  assert.deepEqual([update(), state.shown.get(board.id)], [[], ""]);
});

test("only wires between cards that stand on the same board are traces", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { world, board, first, lamp, traces, state, update } = await createBoard();
  world.boards.add({ position: { x: 1650, y: 1150 }, width: 400, height: 200, wires: "traces" }); // below the lamp, but on the board
  world.updateNode(lamp.id, { board: "board_2" });
  update();
  t.mock.timers.tick(100);
  assert.deepEqual(state.ids, []);

  world.updateNode(lamp.id, { board: board.id });
  update();
  t.mock.timers.tick(100);
  assert.equal(state.ids.length, 1);

  // A board that was removed and came back is empty
  const props = board.getProps();
  world.boards.remove(board.id);
  traces.forget(board.id);
  world.boards.add(props, board.id);
  world.updateNode(first.id, { board: board.id });
  world.updateNode(lamp.id, { board: board.id });
  state.shown.clear();
  update();
  t.mock.timers.tick(100);
  assert.ok(state.shown.get(board.id).includes("trace-grip"));
});

test("a blueprint keeps how the wires of a board look", async () => {
  const { world } = await createBoard();
  const copy = new CircuitWorld(ENTITY_CLASSES);
  await importBlueprint(copy, exportBlueprint(world));
  assert.deepEqual(copy.boards.getAll().map(({ wires }) => wires), ["traces"]);
});
