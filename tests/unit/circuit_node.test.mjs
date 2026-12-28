import test from "node:test";
import assert from "node:assert/strict";
import { EntityWorld } from "../../js/world/entities.js";
import { CONTRAPTION_CLASSES } from "../../js/contraptions/index.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { importBlueprint, exportBlueprint } from "../../js/circuit/blueprint.js";
import { CircuitNode } from "../../js/circuit/circuit_node.js";
import { CircuitWorld } from "../../js/circuit/circuit_world.js";
import { createTestCircuit } from "./test_circuit.mjs";

const saveAndLoad = (world) => JSON.parse(JSON.stringify(exportBlueprint(world)));

test("a node has valid properties, with an entity or without", () => {
  const node = new CircuitNode({ id: "note" });
  assert.deepEqual([node.entity, node.name, node.cardView, node.displayName], [null, "", "full", "note"]);
  assert.deepEqual(node.position, { x: 120, y: 120 });
  assert.deepEqual(node.getSavedProps(), { position: { x: 120, y: 120 } });

  node.setProps({ name: "  My note ", cardView: "compact" });
  node.setProps({ cardView: "<b>", id: "other" });
  assert.deepEqual([node.id, node.name, node.cardView, node.displayName], ["note", "My note", "full", "My note"]);
  assert.deepEqual(node.getSavedProps(), { position: { x: 120, y: 120 }, name: "My note" });

  for (const props of [null, undefined, "text", [], { name: 5, cardView: {}, side: "<b>", position: { x: "<b>", y: 1 / 0 } }]) {
    const { position, ...rest } = new CircuitNode({ id: "damaged", props }).getSavedProps();
    assert.deepEqual([position, rest], [{ x: 120, y: 120 }, {}]);
  }
});

test("a node lives as long as its entity", async () => {
  const world = new CircuitWorld(ENTITY_CLASSES);
  const events = [];
  world.subscribe(({ type, node }) => events.push([type, node?.id]));
  const button = await world.spawnEntity("gmod_wire_button", { node: { name: "Start" } });
  const node = world.nodes.get(button.id);
  assert.equal(node.entity, button);
  assert.equal(world.getDisplayName(button), "Start");

  world.updateNode(button.id, { cardView: "minimal" });
  assert.deepEqual(events.at(-1), ["node:changed", button.id]);
  assert.deepEqual(node.getSavedProps(), { position: { x: 120, y: 120 }, name: "Start", cardView: "minimal" });

  world.removeEntity(button.id);
  assert.equal(world.nodes.size, 0);
  world.updateNode(button.id, { name: "Gone" }); // does nothing
  assert.equal(world.getDisplayName(button), "");
  assert.equal(world.getDisplayName(undefined), "");
});

test("the 3D world is the canvas seen from above", async () => {
  const { world } = createTestCircuit();
  const at = (x, y) => ({ node: { position: { x, y } } });
  for (const [className, { cardAnchor: { x, y } }] of ENTITY_CLASSES) {
    const entity = await world.spawnEntity(className, at(10 - x, 20 - y));
    assert.deepEqual(entity.pos, [20, -40, 64], className);
    world.updateNode(entity.id, { position: { x: 0 - x, y: -5 - y } });
    assert.deepEqual(entity.pos, [0, 10, 64], className);
  }

  // While a card is dragged its entity waits, and what E2 has moved stays moved
  const prop = await world.spawnEntity("prop_physics", at(100, 100));
  prop.pos = [205, -200, 70];
  world.updateNode(prop.id, { position: { x: 300, y: 0 } }, { isDragging: true });
  assert.deepEqual(prop.pos, [205, -200, 70]);
  world.updateNode(prop.id, { position: { x: 200, y: 100 } });
  assert.deepEqual(prop.pos, [405, -200, 70]);
  world.updateNode(prop.id, { name: "Box" });
  assert.deepEqual(prop.pos, [405, -200, 70]);

  // Nothing leaves the map
  world.updateNode(prop.id, { position: { x: 1e9, y: 1e9 } });
  assert.ok(prop.pos.every((v) => Math.abs(v) <= 16384));
});

test("a chip knows its place from its first run on", async () => {
  const { world } = createTestCircuit();
  const code = "@outputs First:string\nif (first()) { First = entity():pos():toString() }";
  const node = { position: { x: 50, y: 60 } };
  const chip = await world.spawnEntity("gmod_wire_expression2", { node, config: { code } });
  assert.equal(chip.chip.vars.First, "vec(100,-120,64)");
  world.updateNode(chip.id, { position: { x: 60, y: 60 } });
  await chip.compile(world);
  assert.equal(chip.chip.vars.First, "vec(120,-120,64)");

  // One that fails in its first run follows its card as well
  const failing = "@strict\nerror(\"no\")";
  await world.spawnEntity("gmod_wire_expression2", { id: "bad", config: { code: failing } }).catch(() => {});
  const bad = world.entities.get("bad");
  assert.match(bad.lastError, /no/);
  world.updateNode("bad", { position: { x: 1, y: 1 } });
  bad.code = code;
  await bad.compile(world);
  assert.equal(bad.chip.vars.First, "vec(2,-2,64)");
});

test("another name of a node changes neither the entity nor what E2 sees", async () => {
  const { world } = createTestCircuit();
  const getCode = (name) => `@name ${name}\n@inputs Wl:wirelink\n@outputs Own:string Screen:string
interval(50)
Own = entity():getName()
Screen = Wl:entity():getName()`;
  const chip = await world.spawnEntity("gmod_wire_expression2", { config: { code: getCode("Clock") } });
  const screen = await world.spawnEntity("gmod_wire_consolescreen", { wireName: "Monitor" });
  world.setSpecialOutput(screen.id, "Wirelink", true);
  world.connect(screen.id, "Wirelink", chip.id, "Wl");
  const getSeen = () => [chip.chip.vars.Own, chip.chip.vars.Screen];
  const upload = async (name) => {
    chip.code = getCode(name);
    await chip.compile(world);
    world.propagateWires();
  };
  assert.equal(world.getDisplayName(chip), "Clock");
  await upload("Watch");
  assert.equal(world.getDisplayName(chip), "Watch"); // follows @name

  world.updateNode(chip.id, { name: "Left chip" });
  world.updateNode(screen.id, { name: "Left screen" });
  await upload("Timer");
  assert.deepEqual([chip.getName(), screen.getName()], ["Timer", "Monitor"]);
  assert.deepEqual(getSeen(), ["Timer", "Monitor"]);
  assert.deepEqual([world.getDisplayName(chip), world.getDisplayName(screen)], ["Left chip", "Left screen"]);

  world.updateNode(chip.id, { name: " " });
  assert.equal(world.getDisplayName(chip), "Timer");
});

test("a blueprint keeps the properties of nodes", async () => {
  const src = new CircuitWorld(ENTITY_CLASSES);
  const plain = await src.spawnEntity("gmod_wire_button", { node: { position: { x: -5.5, y: 7 } } });
  const changed = await src.spawnEntity("gmod_wire_consolescreen", { wireName: "Monitor" });
  src.updateNode(changed.id, { name: "Left screen", cardView: "minimal" });
  const socket = await src.spawnEntity("gmod_wire_socket");
  src.setConnectorSide(socket.id, "left");

  const data = saveAndLoad(src);
  assert.deepEqual(data.entities[0].node, { position: { x: -5.5, y: 7 } });
  const props = { position: { x: 120, y: 120 }, name: "Left screen", cardView: "minimal" };
  assert.deepEqual(data.entities[1].node, props);
  assert.deepEqual(data.entities[2].node, { position: { x: 120, y: 120 }, side: "left" });
  assert.deepEqual(data.entities.map(({ wireName }) => wireName), [undefined, "Monitor", undefined]);

  const dst = new CircuitWorld(ENTITY_CLASSES);
  const { errors, idMap } = await importBlueprint(dst, data);
  assert.deepEqual(errors, []);
  assert.deepEqual(dst.nodes.get(idMap.get(plain.id)).getSavedProps(), { position: { x: -5.5, y: 7 } });
  const copy = dst.nodes.get(idMap.get(changed.id));
  assert.deepEqual(copy.getSavedProps(), props);
  assert.equal(copy.entity.wireName, "Monitor");
  assert.equal(dst.nodes.get(idMap.get(socket.id)).connectorSide, "left");
});

