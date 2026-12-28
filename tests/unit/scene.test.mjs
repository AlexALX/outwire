// The scene: places in it, its scale, and what blueprints and the undo history keep of it.
import test from "node:test";
import assert from "node:assert/strict";
import { exportBlueprint, exportBlueprintCamera, importBlueprint, readBlueprint } from "../../js/circuit/blueprint.js";
import { CircuitNode } from "../../js/circuit/circuit_node.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { CircuitHistory } from "../../js/ui/nodes/circuit_history.js";
import {
  changeZoom, findLabelPlace, findScenePlace, fitScene, getPanelBox, isInRoom, keepZoom, limitMove, pullPanel, toPixels, toUnits, withoutScene,
  withPanelContent, zoomFit
} from "../../js/ui/nodes/scene/scene_layout.js";
import { createTestCircuit } from "./test_circuit.mjs";

const ROOM = { width: 1200, height: 700 };
const SCREEN = { x: 0, y: 0, width: 512, height: 512, isControl: false };
const createWorld = () => createTestCircuit({}, new Map(ENTITY_CLASSES)).world;

test("the scene is as big as the room allows and stands in its middle", () => {
  const boxes = [SCREEN, { x: 0, y: 536, width: 200, height: 80 }];
  const fit = fitScene(boxes, ROOM);
  assert.equal(fit.scale, 700 / 616);
  assert.ok(isInRoom(boxes, fit, ROOM));
  assert.equal(isInRoom([...boxes, { x: 1100, y: 0, width: 100, height: 100 }], fit, ROOM), false);
  const first = toPixels(boxes[0], fit);
  assert.equal(Math.round(first.x + first.width / 2), 600);

  const small = fitScene(boxes, ROOM, 0.8);
  assert.ok(isInRoom(boxes, small, ROOM, 60) && !isInRoom(boxes, fit, ROOM, 60));
  assert.equal(fitScene([{ x: 50, y: 50, width: 10, height: 10 }], ROOM).scale, 3, "a small thing does not fill the page");
});

test("the wheel zooms to the cursor, and never beyond the edges of the scene", () => {
  const boxes = [SCREEN, { x: 536, y: 0, width: 512, height: 512 }], fit = fitScene(boxes, ROOM);
  const getUnit = (zoom, { x, y }) => {
    const { scale, left, top } = zoomFit(fit, zoom, ROOM);
    return [(x - left) / scale, (y - top) / scale].map((value) => Math.round(value) + 0); // no -0
  };
  const place = { x: 400, y: 350 };
  const zoom = changeZoom(null, fit, ROOM, { factor: 3, place });
  assert.equal(zoom.k, 3);
  assert.deepEqual(getUnit(zoom, place), getUnit(null, place));
  const atEdge = changeZoom(null, fit, ROOM, { factor: 1.1, place: { x: 5, y: 690 } });
  assert.deepEqual(getUnit(atEdge, { x: 5, y: 690 }), getUnit(null, { x: 5, y: 690 }));
  const moved = changeZoom(zoom, fit, ROOM, { dx: 30, dy: -20 });
  assert.deepEqual(getUnit(moved, { x: 430, y: 330 }), getUnit(null, place));

  const corner = changeZoom(zoom, fit, ROOM, { dx: 1e6, dy: 1e6 });
  assert.deepEqual(getUnit(corner, { x: 0, y: 0 }), getUnit(null, { x: 0, y: 0 }));
  assert.equal(changeZoom(zoom, fit, ROOM, { factor: 100 }).k, 8);
  assert.equal(changeZoom(zoom, fit, ROOM, { factor: 0.1, place }), null, "not smaller than the whole scene");
  const small = fitScene(boxes, ROOM, 0.8), kept = keepZoom(zoom, fit, small, ROOM);
  assert.equal(Math.round(kept.k * small.scale * 1000), Math.round(zoom.k * fit.scale * 1000));
  assert.deepEqual([kept.x, kept.y].map(Math.round), [zoom.x, zoom.y].map(Math.round), "the user still sees the same");
  assert.equal(changeZoom(null, fit, ROOM, { dx: 50 }), null, "all of it can be seen, so there is nothing to move");
  assert.equal(zoomFit(fit, null, ROOM), fit);
});

test("what is moved goes to the nearest place of the grid", () => {
  const fit = { scale: 0.5, left: 100, top: 20 };
  const { x, y, width: size } = toPixels({ x: 80, y: 40, width: 200, height: 80 }, fit);
  assert.deepEqual(toUnits({ x, y, size }, fit), { x: 80, y: 40, width: 200 });
  assert.deepEqual(toUnits({ x: x + 1, y: y + 3, size: size + 5 }, fit), { x: 80, y: 48, width: 208 });
  assert.equal(toUnits({ x, y, size: 0 }, fit).width, 8);
});

test("several things go as far as the room allows all of them, and one that is outside may come back", () => {
  const boxes = [{ x: 100, y: 50, width: 200, height: 100 }, { x: 900, y: 300, width: 200, height: 100 }];
  assert.deepEqual(limitMove(boxes, 40, -30, ROOM), { dx: 40, dy: -30 });
  assert.deepEqual(limitMove(boxes, 400, 900, ROOM), { dx: 100, dy: 300 });
  assert.deepEqual(limitMove(boxes, -400, -900, ROOM), { dx: -100, dy: -50 });
  const outside = [{ x: 1100, y: 0, width: 200, height: 100 }];
  assert.deepEqual(limitMove(outside, 0, 0, ROOM), { dx: 0, dy: 0 });
  assert.deepEqual(limitMove(outside, -50, 0, ROOM), { dx: -50, dy: 0 });
});

test("lists tell things with the same name apart by their numbers", async () => {
  const world = createWorld();
  const named = await world.spawnEntity("gmod_wire_button", { node: { name: "Power" } });
  const other = await world.spawnEntity("gmod_wire_button", {});
  const getName = ({ id }) => world.nodes.get(id).numberedName;
  assert.equal(getName(named), `Power [${named.entIndex}]`);
  assert.equal(getName(other), world.getDisplayName(other), "it has its number already");
  assert.ok(getName(other).endsWith(` [${other.entIndex}]`));
  assert.deepEqual(world.nodes.get(named.id).nameParts, { name: "Power", number: `[${named.entIndex}]` });
  assert.equal(world.nodes.get(other.id).nameParts.name.includes("["), false, "lists have the number in a column of its own");
});

test("new screens stand beside each other, and what the player presses below them", () => {
  const boxes = [];
  const add = (width, height, isControl) => {
    const box = { ...findScenePlace(boxes, { width, height }, isControl), width, height, isControl };
    boxes.push(box);
    return [box.x, box.y];
  };
  assert.deepEqual(add(512, 512, false), [0, 0]);
  assert.deepEqual(add(512, 512, false), [536, 0]);
  assert.deepEqual(add(200, 80, true), [0, 536]);
  assert.deepEqual(add(540, 150, true), [224, 536]);
  assert.deepEqual(add(512, 512, false), [1072, 0]);
  assert.deepEqual(add(512, 512, false), [788, 536], "the next row, where there is room");
  for (const [i, a] of boxes.entries()) {
    for (const b of boxes.slice(i + 1)) {
      assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y, "nothing covers another thing");
    }
  }
});

test("a label stands above what it is for, or on another side if there is no room", () => {
  const button = { x: 96, y: 200, width: 200, height: 80 }, size = { width: 100, height: 36 };
  assert.deepEqual(findLabelPlace([button], button, size), { x: 144, y: 160 });
  const above = { x: 0, y: 100, width: 400, height: 90 }, below = { ...above, y: 290 };
  assert.deepEqual(findLabelPlace([button, above], button, size), { x: 144, y: 280 });
  assert.deepEqual(findLabelPlace([button, above, below], button, size), { x: 304, y: 224 });
});

test("a panel takes along what lies on it, and what lies on the panels there", () => {
  const boxes = [
    { id: "big", isPanel: true, x: 0, y: 0, width: 600, height: 400 },
    { id: "small", isPanel: true, x: 300, y: 100, width: 280, height: 200 },
    { id: "button", x: 560, y: 150, width: 80, height: 40 }, // its middle is at the edge of the big one, and not on the small one
    { id: "label", x: 550, y: 120, width: 50, height: 20 },
    { id: "screen", x: -200, y: -200, width: 900, height: 900 },
    { id: "far", x: 900, y: 0, width: 40, height: 40 }
  ];
  assert.deepEqual(withPanelContent(boxes, ["big"]), ["big", "small", "button", "label"]);
  assert.deepEqual(withPanelContent(boxes, ["small", "far"]), ["small", "far", "label"]);
  assert.deepEqual(withPanelContent(boxes, ["screen"]), ["screen"], "only panels have something on them");
});

test("a new panel goes around things, and its edges can be pulled one by one", () => {
  const boxes = [{ x: 100, y: 100, width: 200, height: 80 }, { x: 100, y: 200, width: 120, height: 120 }];
  assert.deepEqual(getPanelBox(boxes, false), { x: 84, y: 84, width: 232, height: 252 });
  assert.deepEqual(getPanelBox(boxes, true), { x: 84, y: 60, width: 232, height: 276 });

  const box = { x: 0, y: 0, width: 200, height: 160 };
  assert.deepEqual(pullPanel(box, "e", 21, 50, 40), { ...box, width: 224 });
  assert.deepEqual(pullPanel(box, "s", 21, 50, 40), { ...box, height: 208 });
  assert.deepEqual(pullPanel(box, "sw", 40, -8, 40), { x: 40, y: 0, width: 160, height: 152 });
  assert.deepEqual(pullPanel(box, "sw", 900, -900, 40), { x: 160, y: 0, width: 40, height: 40 }, "the other side stays");
});

test("labels and panels only keep what makes sense", () => {
  const { labels, panels } = createWorld();
  assert.deepEqual(labels.add({ text: " Internet \n dish ", x: "5", y: 1.234, size: 30, color: "#AABBCC", other: 1 }), {
    id: "label_1", text: "Internet\ndish", align: "center", x: 5, y: 1.23, size: 30, color: "#aabbcc"
  });
  assert.deepEqual(labels.add({ text: 5, x: NaN, y: 1e9, size: 0, color: "red" }), {
    id: "label_2", text: "Label", align: "center", x: 0, y: 100000, size: 4, color: ""
  });
  assert.deepEqual(panels.add(null), { id: "panel_1", text: "", align: "left", x: 0, y: 0, width: 400, height: 240, color: "" });
  assert.deepEqual(["right", "middle"].map((align) => panels.add({ align }).align), ["right", "left"]);
  assert.equal(labels.add({ text: "\n a  b\t\r\n\r\nc \n" }).text, "a b\n\nc");
  assert.equal(labels.add({ text: "a\n".repeat(500) }).text.length, 499);
  assert.equal(panels.add({ text: "a\nb" }).text, "a b", "a title has one line");
  assert.equal(panels.add({ text: "a".repeat(500) }, "panel_7").text.length, 80);
  assert.equal(panels.add({}, "panel_7").id, "panel_8", "that one is there already");
  assert.equal(panels.add({}, "label_9").id, "panel_9");
});

test("blueprints and undo keep labels and panels", async () => {
  const world = createWorld();
  const history = new CircuitHistory({ world, restore: (nodes) => importBlueprint(world, nodes, { clearExisting: false, keepNumbers: true }) });
  const { id } = history.track(() => world.labels.add({ text: "Dish", x: 8, y: 8 }));
  history.track(() => world.labels.change(id, { x: 40 }));
  const panel = history.track(() => world.panels.add({ text: "Case", width: 300 }));
  history.track(() => world.panels.remove(panel.id));
  assert.equal(world.panels.getAll().length, 0);
  assert.deepEqual(await history.undo(), []);
  assert.deepEqual(world.panels.getAll(), [panel]);
  await history.undo();
  await history.undo();
  assert.deepEqual([world.panels.getAll().length, world.labels.get(id).x], [0, 8]);
  await history.undo();
  assert.equal(world.labels.get(id), null);
  for (let i = 0; i < 3; i++) await history.redo();
  assert.deepEqual([world.panels.getAll(), world.labels.get(id).x], [[panel], 40]);

  const saved = JSON.parse(JSON.stringify(exportBlueprint(world)));
  assert.equal("labels" in exportBlueprint(createWorld()), false);
  const other = createWorld();
  other.labels.add({ text: "Old" });
  await importBlueprint(other, readBlueprint(saved));
  assert.deepEqual([other.labels.getAll().map(({ text }) => text), other.panels.getAll().map(({ text }) => text)], [["Dish"], ["Case"]]);
  const { marks } = await importBlueprint(other, readBlueprint(saved), { clearExisting: false });
  assert.deepEqual([marks.size, other.labels.getAll().length], [2, 2]);
  await importBlueprint(other, withoutScene(saved));
  assert.equal(other.labels.getAll().length + other.panels.getAll().length, 0);
});

test("a node only keeps a place in the scene that makes sense", () => {
  const getPlace = (scene) => new CircuitNode({ id: "a", props: { scene } }).scene;
  assert.deepEqual(getPlace({ x: "5", y: -3, width: 200, other: 1 }), { x: 5, y: -3, width: 200 });
  for (const damaged of [undefined, null, 5, {}, { x: 1, y: 2 }, { x: 1, y: 2, width: 0 }, { x: 1e9, y: 0, width: 20 }, { x: NaN, y: 0, width: 20 }]) {
    assert.equal(getPlace(damaged), null);
  }
});

test("blueprints keep the scene and whether it was shown, and copies can do without it", async () => {
  const world = createWorld();
  const button = await world.spawnEntity("gmod_wire_button", { node: { scene: { x: 8, y: 16, width: 200 } } });
  await world.spawnEntity("gmod_wire_button", {});
  const saved = JSON.parse(JSON.stringify(exportBlueprint(world, { view: { isSceneShown: true } })));
  assert.equal(readBlueprint(saved).camera.scene, true);
  assert.equal("scene" in exportBlueprintCamera({ isSceneShown: false }), false);
  assert.equal("scene" in readBlueprint({ ...saved, camera: { x: 0, y: 0, k: 1, scene: "yes" } }).camera, false);

  const getScenes = async (blueprint) => {
    const other = createWorld();
    await importBlueprint(other, blueprint);
    return [...other.nodes.values()].map(({ scene }) => scene);
  };
  assert.deepEqual(await getScenes(saved), [world.nodes.get(button.id).scene, null]);
  assert.deepEqual(await getScenes(withoutScene(saved)), [null, null]);
  assert.ok(saved.entities[0].node.scene, "it is a copy");
});

test("blueprints keep the windows that are open, and only those that make sense", async () => {
  const world = createWorld();
  const { id } = await world.spawnEntity("gmod_wire_button", {});
  const getSaved = (windows) => {
    const saved = JSON.parse(JSON.stringify(exportBlueprint(world, { view: { getShownWindows: () => windows } })));
    return readBlueprint(saved).camera.windows;
  };
  const page = { width: 1500, height: 900 }, box = { id, x: 10.4, y: 20, size: 300 };
  assert.deepEqual(getSaved({ ...page, items: [box, { ...box, big: true }] }), {
    ...page, items: [{ id, x: 10, y: 20, size: 300 }, { id, x: 10, y: 20, size: 300, big: true }]
  });
  assert.equal(getSaved({ ...page, items: [] }), undefined);
  assert.equal(getSaved({ ...page, items: [{ ...box, size: 0 }, { ...box, id: 5 }, null, { id }] }), undefined);
  assert.equal(getSaved({ width: 0, height: 900, items: [box] }), undefined);
  const { camera } = readBlueprint({ ...exportBlueprint(world), camera: { x: 0, y: 0, k: 1, windows: "all" } });
  assert.equal("windows" in camera, false);
});

test("undo puts things where they were in the scene, or takes them out of it", async () => {
  const world = createWorld();
  const history = new CircuitHistory({ world, restore: (nodes) => importBlueprint(world, nodes, { clearExisting: false, keepNumbers: true }) });
  const { id } = await world.spawnEntity("gmod_wire_button", {});
  const getPlace = () => world.nodes.get(id).scene;
  const put = (scene) => history.track(() => world.updateNode(id, { scene }), []);
  put({ x: 0, y: 0, width: 200 });
  put({ x: 40, y: 0, width: 200 });
  put({ x: 40, y: 0, width: 200 }); // that is no step
  await history.undo();
  assert.deepEqual(getPlace(), { x: 0, y: 0, width: 200 });
  await history.undo();
  assert.equal(getPlace(), null);
  await history.redo();
  await history.redo();
  assert.deepEqual(getPlace(), { x: 40, y: 0, width: 200 });

  const button = world.entities.get(id);
  history.track(() => world.removeEntity(id), [button]);
  await history.undo();
  assert.deepEqual(getPlace(), { x: 40, y: 0, width: 200 });
});
