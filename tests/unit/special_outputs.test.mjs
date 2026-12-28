import test from "node:test";
import assert from "node:assert/strict";
import { exportBlueprint, importBlueprint } from "../../js/circuit/blueprint.js";
import { CONTRAPTION_CLASSES } from "../../js/contraptions/index.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { createTestCircuit } from "./test_circuit.mjs";

const DEFAULTS = ["prop_physics", "gmod_wire_data_satellitedish"]; // they are nothing without an "Entity" output

const createCircuit = () => createTestCircuit({}, new Map([...ENTITY_CLASSES, ...CONTRAPTION_CLASSES]));
const getNames = (entity) => [...entity.outputs.keys()];

test("every entity can get an entity output and a wirelink, in this order, and lose them", async () => {
  const { world } = createCircuit();
  for (const className of ENTITY_CLASSES.keys()) {
    const entity = await world.spawnEntity(className);
    assert.equal(entity.hasSpecialOutput("Entity"), DEFAULTS.includes(className), className);
    for (const name of ["Wirelink", "Entity"]) world.setSpecialOutput(entity.id, name, false);
    const own = getNames(entity);

    for (const name of ["Wirelink", "Entity"]) world.setSpecialOutput(entity.id, name, true);
    assert.deepEqual(getNames(entity), [...own, "Entity", "Wirelink"], className);
    for (const name of ["Entity", "Wirelink"]) assert.ok(entity.outputs.get(name).value === entity, className);
    assert.deepEqual(["Entity", "Wirelink"].map((name) => entity.outputs.get(name).type), ["e", "xwl"]);

    world.setSpecialOutput(entity.id, "Entity", false);
    assert.deepEqual(getNames(entity), [...own, "Wirelink"], className);
  }
});

test("a contraption is not an entity and gets none of them", async () => {
  const { world } = createCircuit();
  const drive = await world.spawnEntity("cd_drive");
  const own = getNames(drive);
  for (const name of ["Entity", "Wirelink"]) world.setSpecialOutput(drive.id, name, true);
  assert.deepEqual(getNames(drive), own);
});

test("the entity output goes through a wire, and its wires go with it", async () => {
  const { world, spawnChip } = createCircuit();
  const button = await world.spawnEntity("gmod_wire_button");
  const chip = await spawnChip("@inputs E:entity\n@outputs Type:string Valid\nType = E:type(), Valid = E:isValid()");
  world.setSpecialOutput(button.id, "Entity", true);
  world.connect(button.id, "Entity", chip.id, "E");
  assert.equal(chip.outputs.get("Type").value, "gmod_wire_button");

  world.setSpecialOutput(button.id, "Entity", false);
  assert.equal(world.wires.size, 0);
  assert.equal(chip.outputs.get("Valid").value, 0);
});

test("they stay when an entity gets other ports", async () => {
  const { world, spawnChip } = createCircuit();
  const add = (entity) => {
    for (const name of ["Entity", "Wirelink"]) world.setSpecialOutput(entity.id, name, true);
    return entity;
  };
  const socket = add(await world.spawnEntity("gmod_wire_socket"));
  socket.updateConfig({ arrayInput: true }, world);
  assert.deepEqual(getNames(socket), ["Out", "Entity", "Wirelink"]);

  const chip = add(await spawnChip("@outputs A B"));
  await chip.upload(world, "@outputs C");
  assert.deepEqual(getNames(chip), ["C", "Entity", "Wirelink"]);
  await chip.upload(world, "@outputs D\nD = ");
  assert.notEqual(chip.lastError, "");
  assert.deepEqual(getNames(chip), ["C", "D", "Entity", "Wirelink"]);
});

test("an output of the entity itself that is called so is something else", async () => {
  const { world, spawnChip } = createCircuit();
  const chip = await spawnChip("@outputs Entity:entity\nEntity = noentity()");
  world.setSpecialOutput(chip.id, "Entity", true);
  assert.equal(chip.hasSpecialOutput("Entity"), false);
  assert.equal("entityOutput" in chip.getDupeSpawnData().config, false);
  world.setSpecialOutput(chip.id, "Entity", false);
  assert.deepEqual(getNames(chip), ["Entity"]);

  const button = await world.spawnEntity("gmod_wire_button", { config: { entityOutput: true } });
  assert.ok(button.outputs.get("Entity").value === button);
  button.updateConfig({ entityout: true }, world);
  assert.equal(button.hasSpecialOutput("Entity"), false);
  assert.equal(button.outputs.get("Entity").value, null, "nobody has pressed it");
});

test("E2 knows them by the names that they have in the game", async () => {
  const { world, spawnChip } = createCircuit();
  const button = await world.spawnEntity("gmod_wire_button", { config: { entityOutput: true, wirelinkOutput: true } });
  const chip = await spawnChip(`@inputs Wl:wirelink
@outputs Names:string Same Type:string
Names = Wl:outputs():concat(" ")
Same = Wl["entity", entity] == Wl:entity()
Type = Wl:outputType("entity")`);
  world.connect(button.id, "Wirelink", chip.id, "Wl");
  assert.equal(chip.lastError, "");
  const read = () => ["Names", "Same", "Type"].map((name) => chip.outputs.get(name).value);
  assert.deepEqual(read(), ["Out entity wirelink", 1, "entity"]);

  button.updateConfig({ entityout: true }, world);
  world.connect(button.id, "Wirelink", chip.id, "Wl");
  assert.equal(read()[0], "Out EntID Entity wirelink");
});

test("a blueprint keeps them, also that a prop has none", async () => {
  const source = createCircuit();
  const prop = await source.world.spawnEntity("prop_physics");
  const button = await source.world.spawnEntity("gmod_wire_button");
  const reader = await source.spawnChip("@inputs E:entity");
  source.world.setSpecialOutput(prop.id, "Entity", false);
  source.world.setSpecialOutput(button.id, "Entity", true);
  source.world.connect(button.id, "Entity", reader.id, "E");

  const { world } = createCircuit();
  const { errors, idMap } = await importBlueprint(world, JSON.stringify(exportBlueprint(source.world)));
  assert.deepEqual(errors ?? [], []);
  const get = (entity) => world.entities.get(idMap.get(entity.id));
  assert.deepEqual(getNames(get(prop)), []);
  assert.deepEqual(getNames(get(button)), ["Out", "Entity"]);
  assert.ok(get(reader).inputs.get("E").value === get(button));
});
