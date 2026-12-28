// Colors of cards: chosen by the user, or given by setColor() of E2, as with the Color tool of the game.
import test from "node:test";
import assert from "node:assert/strict";

import { exportBlueprint, importBlueprint } from "../../js/circuit/blueprint.js";
import { CONTRAPTION_CLASSES } from "../../js/contraptions/index.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { CircuitHistory } from "../../js/ui/nodes/circuit_history.js";
import { getCardColor } from "../../js/ui/nodes/component_kinds.js";
import { createTestCircuit } from "./test_circuit.mjs";

const CLASSES = new Map([...ENTITY_CLASSES, ...CONTRAPTION_CLASSES]);
const createCircuit = () => {
  const circuit = createTestCircuit({}, CLASSES);
  return { ...circuit, getCard: ({ id }) => getCardColor(circuit.world.nodes.get(id)) };
};
/** The circuit once more, as from a file. */
async function reopen(world) {
  const copy = createCircuit();
  const { errors, idMap } = await importBlueprint(copy.world, JSON.parse(JSON.stringify(exportBlueprint(world))));
  assert.deepEqual(errors, []);
  return { ...copy, get: ({ id }) => copy.world.entities.get(idMap.get(id)) };
}
const paintCode = (color) => `@name painter
@inputs Target:entity
if (~Target & Target:isValid()) { Target:setColor(${color}) }`;

test("a chip paints other entities, and blueprints keep that", async () => {
  const { world, spawnChip, getCard } = createCircuit();
  const chip = await spawnChip(paintCode("10, 200, 30, 100"));
  for (const className of ["prop_physics", "gmod_wire_button", "gmod_wire_plug", "gmod_wire_gate"]) {
    const target = await world.spawnEntity(className, { config: { entityOutput: true, ...(className === "gmod_wire_gate" ? { action: "and" } : {}) } });
    const output = [...target.outputs.keys()].find((name) => target.hasSpecialOutput(name));
    world.connect(target.id, output, chip.id, "Target");
    assert.equal(getCard(target), "rgb(10 200 30)", className);
    world.updateNode(chip.id, { name: className });
  }
  const props = [...world.entities.values()].filter(({ className }) => className === "gmod_wire_button");
  const copy = await reopen(world);
  assert.equal(copy.getCard(copy.get(props[0])), "rgb(10 200 30)");
  assert.deepEqual(copy.get(props[0]).color, { r: 10, g: 200, b: 30, a: 100 });
});

test("the user paints a card, E2 sees it and can paint it again", async () => {
  const { world, spawnChip, getCard } = createCircuit();
  const prop = await world.spawnEntity("prop_physics", { node: { color: "#0A64C8" } });
  assert.deepEqual(prop.color, { r: 10, g: 100, b: 200, a: 255 });
  assert.equal(getCard(prop), "rgb(10 100 200)");
  const reader = await spawnChip("@inputs P:entity\n@outputs Color:vector\nColor = P:getColor()");
  world.connect(prop.id, "Entity", reader.id, "P");
  const { x, y, z } = reader.outputs.get("Color").value;
  assert.deepEqual([x, y, z], [10, 100, 200]);

  const chip = await spawnChip(paintCode("255, 0, 0"));
  world.connect(prop.id, "Entity", chip.id, "Target");
  assert.equal(getCard(prop), "rgb(255 0 0)");
  world.updateNode(prop.id, { color: "#00ff00" });
  assert.equal(getCard(prop), "rgb(0 255 0)");
  world.updateNode(prop.id, { color: "" });
  assert.equal(getCard(prop), "");
});

test("the chosen color stays when a chip gets another code", async () => {
  const { world, spawnChip, getCard } = createCircuit();
  const chip = await spawnChip("entity():setColor(1, 2, 200)");
  assert.equal(getCard(chip), "rgb(1 2 200)");
  world.updateNode(chip.id, { color: "#00ff00" });
  await chip.upload(world, "@name other", {});
  assert.equal(getCard(chip), "rgb(0 255 0)");
  await chip.upload(world, "entity():setColor(1, 2, 200)", {});
  assert.equal(getCard(chip), "rgb(1 2 200)");
});

test("a pasted chip keeps the color of its first run, but not the red one of an error", async () => {
  const { world, spawnChip } = createCircuit();
  const painted = await spawnChip("if (first()) { entity():setColor(1, 2, 200) }");
  const usual = await spawnChip("@name usual");
  const failed = await spawnChip("@strict\nif (first()) { error(\"stop\") }").catch(() => null);
  const { getCard, get } = await reopen(world);
  assert.equal(getCard(get(painted)), "rgb(1 2 200)");
  assert.equal(getCard(get(usual)), "");
  if (failed) assert.equal(getCard(get(failed)), "");
  const records = exportBlueprint(world).entities;
  assert.deepEqual(records.map(({ color }) => Boolean(color)), [true, false, false].slice(0, records.length));
});

test("lamps and lasers keep the colors that say something", async () => {
  const { world, step } = createCircuit();
  const lamp = await world.spawnEntity("gmod_wire_indicator", { node: { color: "#0000ff" } });
  const laser = await world.spawnEntity("gmod_wire_data_transferer", { node: { color: "#0000ff" } });
  step();
  assert.deepEqual([lamp.color, laser.color], [{ r: 255, g: 0, b: 0, a: 255 }, { r: 255, g: 255, b: 255, a: 255 }]);
  const { getCard, get } = await reopen(world);
  assert.deepEqual([getCard(get(lamp)), getCard(get(laser))], ["rgb(0 0 255)", "rgb(0 0 255)"]);
  assert.ok(exportBlueprint(world).entities.every(({ color }) => !color));
});

test("a color goes back and forth, and so does the one that a chip has given meanwhile", async () => {
  const { world, getCard } = createCircuit();
  const history = new CircuitHistory({ world, restore: async () => {} });
  const [a, b] = [await world.spawnEntity("prop_physics"), await world.spawnEntity("gmod_wire_button")];
  history.track(() => { for (const { id } of [a, b]) world.updateNode(id, { color: "#ff0000" }); });
  const end = history.begin([a.id]); // a card is held, but nothing happens to it
  a.color = { r: 1, g: 200, b: 3, a: 255 };
  end();
  assert.deepEqual(await history.undo(), [a, b]);
  assert.deepEqual([getCard(a), getCard(b)], ["", ""]);
  await history.redo();
  assert.deepEqual([getCard(a), getCard(b)], ["rgb(1 200 3)", "rgb(255 0 0)"]);
});

test("undo gives back the color of a chip that the user has painted over", async () => {
  const { world, spawnChip, getCard } = createCircuit();
  const history = new CircuitHistory({ world, restore: async () => {} });
  const chip = await spawnChip("entity():setColor(1, 2, 200, 90)");
  history.track(() => world.updateNode(chip.id, { color: "#ff0000" }));
  assert.equal(getCard(chip), "rgb(255 0 0)");
  await history.undo();
  assert.deepEqual([getCard(chip), chip.color.a], ["rgb(1 2 200)", 90]);
  await history.redo();
  assert.equal(getCard(chip), "rgb(255 0 0)");
});

test("damaged colors in a blueprint do no harm", async () => {
  const { world } = createCircuit();
  const entities = [{ id: "a", className: "prop_physics", node: { color: "red;background:url(x)" }, color: { r: "x", g: 900, b: null } }];
  const { errors, idMap } = await importBlueprint(world, { entities });
  assert.deepEqual(errors, []);
  assert.equal(world.nodes.get(idMap.get("a")).color, "");
  assert.deepEqual(world.entities.get(idMap.get("a")).color, { r: 0, g: 255, b: 0, a: 255 });
});
