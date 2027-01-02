// Circuits back in the game: only what has changed gets into the AdvDupe2 file, and what is new lies on a plate.
import test from "node:test";
import assert from "node:assert/strict";

import { exportBlueprint, importBlueprint, readBlueprint } from "../../js/circuit/blueprint.js";
import { CircuitWorld } from "../../js/circuit/circuit_world.js";
import { listDupeChanges } from "../../js/circuit/dupe/dupe_export.js";
import { readFileCircuit } from "../../js/circuit/dupe/dupe_file.js";
import { readGamePlace } from "../../js/circuit/dupe/dupe_fields.js";
import { layoutPlate } from "../../js/circuit/dupe/dupe_plate.js";
import { CONTRAPTION_CLASSES } from "../../js/contraptions/index.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { decodeDupe, encodeDupe, encodeDupeCode, readDupeCode, readDupeFile } from "../../js/libs/advdupe2.js";
import { decodeBase64, encodeBase64 } from "../../js/libs/base64.js";
import { readStarfallChip, writeStarfallChip } from "../../js/libs/starfall_dupe.js";
import { hashBytes } from "../../js/libs/text_hash.js";
import { angleMatrix, localToWorld } from "../../js/libs/transform.js";
import { ALX_DISC_TYPES, ALX_DRIVES } from "../../js/libs/alx_pc/drives.js";
import { drawDupeChanges } from "../../js/ui/nodes/blueprints/export_circuit_modal.js";

const CLASSES = new Map([...ENTITY_CLASSES, ...CONTRAPTION_CLASSES]);
const ALL = new Set(["codes", "settings", "wires", "added", "removed", "memory"]);
const GROUPS = { codes: 0, settings: 0, wires: 0, added: 0, removed: 0, memory: 0 };

const createWorld = () => new CircuitWorld(CLASSES, { e2: { registry: createCoreRegistry(), loadInclude: async () => { throw new Error("none"); } } });
const at = (x, y, z) => ({ PhysicsObjects: { 0: { Pos: `[${x} ${y} ${z}]`, Angle: "{0 0 0}", Frozen: true } }, BuildDupeInfo: { IsNPC: false, IsVehicle: false } });
const wired = (wires, mods = {}) => ({
  EntityMods: { ...mods, WireDupeInfo: { Wires: Object.fromEntries(Object.entries(wires).map(([input, [Src, SrcId]]) => [input, { Src, SrcId, Width: 2, Material: "cable/rope" }])) } }
});

/** A button switches a lamp that nobody knows here, over a chip. The lamp is welded to a prop. */
const createDupe = () => ({
  Entities: {
    3: { Class: "gmod_wire_button", Model: "models/a.mdl", toggle: false, value_on: 1, value_off: 0, own: "stays", ...at(0, 0, 0), ...wired({}) },
    7: { Class: "gmod_wire_expression2", Model: "models/b.mdl", _name: "chip", _original: encodeDupeCode("@inputs A\n@outputs B\nB = A"), inc_files: {}, _vars: { X: 1 }, ...at(20, 0, 0), ...wired({ A: [3, "Out"] }) },
    9: { Class: "test_lamp", Model: "models/c.mdl", glow: 5, ...at(40, 0, 10), ...wired({ on: [7, "B"] }) },
    12: { Class: "prop_physics", Model: "models/d.mdl", ...at(40, 0, 0), EntityMods: {} }
  },
  Constraints: [{ Type: "Weld", Entity: [{ Index: 9, Bone: 0 }, { Index: 12, Bone: 0 }], forcelimit: 0 }],
  HeadEnt: { Index: 3, Pos: "[0 0 0]", Z: 0 }
});

async function open(dupe = createDupe()) {
  const bytes = encodeDupe(dupe), world = createWorld();
  const { blueprint } = readFileCircuit(readDupeFile(bytes), { name: "build.txt", bytes }, CLASSES, "build");
  const { errors, idMap } = await importBlueprint(world, structuredClone(blueprint));
  assert.deepEqual(errors, []);
  return { world, bytes, get: (index) => world.entities.get(idMap.get(`dupe_${index}`)), list: () => listDupeChanges(world, world.dupeFile) };
}

const count = ({ groups }) => Object.fromEntries(Object.entries(groups).map(([id, list]) => [id, list.length]));
/** As the game gets it. */
const write = (changes, chosen = ALL) => decodeDupe(encodeDupe(changes.apply(chosen)));
const getWires = (entity) => Object.fromEntries(Object.entries(entity.EntityMods.WireDupeInfo.Wires).map(([input, { Src, SrcId }]) => [input, [Src, SrcId]]));

test("a circuit without changes gives the same dupe", async () => {
  const { world, bytes, list } = await open();
  assert.deepEqual([world.dupeFile.name, [...world.dupeFile.bytes]], ["build.txt", [...bytes]]);
  const changes = list();
  assert.deepEqual([count(changes), changes.skipped, changes.isNew], [GROUPS, [], false]);
  assert.deepEqual(write(changes), decodeDupe(bytes));
  assert.match(drawDupeChanges(list()), /Nothing has changed/);
});

test("changes get into the dupe, and everything else in it stays", async () => {
  const { world, bytes, get, list } = await open();
  await get(7).upload(world, "@inputs A C\n@outputs B\nB = A + C");
  get(3).config.toggle = true;
  world.connect(get(3).id, "Out", get(7).id, "C");
  world.disconnect(world.getInputWire(get(9).id, "On").id);
  const changes = list();
  assert.deepEqual(count(changes), { ...GROUPS, codes: 1, settings: 1, wires: 2 });
  assert.deepEqual(changes.groups.wires.map(({ note }) => note), ["New", "Removed"]);

  const { Entities: entities, Constraints } = write(changes), old = decodeDupe(bytes);
  assert.equal(readDupeCode(entities[7]._original), "@inputs A C\n@outputs B\nB = A + C");
  assert.deepEqual([entities[7]._vars, entities[3].toggle, entities[3].own], [{}, true, "stays"]);
  assert.deepEqual([getWires(entities[7]), getWires(entities[9])], [{ A: [3, "Out"], C: [3, "Out"] }, {}]);
  assert.deepEqual([entities[7].EntityMods.WireDupeInfo.Wires.C.Width, entities[7].EntityMods.WireDupeInfo.Wires.C.Material], [2, "cable/rope"], "as the others look");
  assert.deepEqual([entities[12], entities[9].PhysicsObjects, Constraints], [old.Entities[12], old.Entities[9].PhysicsObjects, old.Constraints]);

  const onlyCodes = write(list(), new Set(["codes"])).Entities;
  assert.deepEqual([onlyCodes[3].toggle, getWires(onlyCodes[9])], [false, { on: [7, "B"] }], "what is not chosen stays as it was");
});

test("the name of an input stays as the game has it", async () => {
  const { world, get, list } = await open();
  world.disconnect(world.getInputWire(get(9).id, "On").id);
  world.connect(get(3).id, "Out", get(9).id, "On");
  const changes = list();
  assert.match(changes.groups.wires[0].note, /^Was .*: B$/);
  assert.deepEqual(getWires(write(changes).Entities[9]), { on: [3, "Out"] });
});

test("new nodes lie on a plate beside the build, and copies of unknown entities work too", async () => {
  const { world, get, list } = await open();
  const lamp = world.nodes.get(get(9).id), record = { id: "copy", ...get(9).getDupeSpawnData(), node: lamp.getSavedProps() };
  const { idMap } = await importBlueprint(world, { entities: [record], wires: [] }, { clearExisting: false });
  const gate = await world.spawnEntity("gmod_wire_gate", { config: { action: "+" }, node: { position: { x: 0, y: 0 } } });
  const screen = await world.spawnEntity("gmod_wire_screen", { node: { position: { x: 600, y: 0 } } });
  const prop = await world.spawnEntity("prop_physics", { node: { position: { x: 0, y: 400 } } });
  world.connect(get(7).id, "B", gate.id, "A");
  world.connect(gate.id, "Out", screen.id, "A");
  world.connect(gate.id, "Out", idMap.get("copy"), "On");
  const changes = list();
  assert.deepEqual([count(changes), changes.skipped], [{ ...GROUPS, added: 4 }, []]);

  const dupe = write(changes), entities = Object.entries(dupe.Entities);
  const find = (className, isOld = false) => entities.find(([index, entity]) => entity.Class === className && Number(index) <= 12 === isOld);
  const [gateIndex, newGate] = find("gmod_wire_gate"), [, newScreen] = find("gmod_wire_screen"), [copyIndex, copy] = find("test_lamp"), [plateIndex, plate] = entities.find(([, { Class, Model }]) => Class === "prop_physics" && Model.includes("/plate"));
  assert.deepEqual([newGate.action, copy.glow, copy.Model], ["+", 5, "models/c.mdl"]);
  assert.deepEqual([getWires(newGate), getWires(newScreen), getWires(copy)], [{ A: [7, "B"] }, { A: [Number(gateIndex), "Out"] }, { on: [Number(gateIndex), "Out"] }]);
  assert.ok(prop && entities.every(([, { Model }]) => Model), "everything has a model");
  assert.match(plate.Model, /^models\/hunter\/plates\/plate\dx\d\.mdl$/);
  const [, plateX] = /^\[(\S+)/.exec(plate.PhysicsObjects[0].Pos);
  assert.ok(Number(plateX) > 40, "beside everything else");
  const getY = (entity) => Number(entity.PhysicsObjects[0].Pos.split(" ")[1]);
  assert.ok(getY(newScreen) > getY(newGate), "what is on the right on the canvas is there too");
  const welds = Object.values(dupe.Constraints).map(({ Entity }) => Object.values(Entity).map(({ Index }) => Index));
  assert.ok(welds.some((pair) => pair.includes(Number(copyIndex)) && pair.includes(Number(plateIndex))));

  assert.equal(Object.keys(write(list(), new Set())["Entities"]).length, 4, "nothing of that without its group");
});

test("a removed node takes its welds and wires along", async () => {
  const { world, get, list } = await open();
  world.removeEntity(get(3).id);
  world.removeEntity(get(9).id);
  const changes = list();
  assert.deepEqual(count(changes), { ...GROUPS, removed: 2 });
  const { Entities: entities, Constraints, HeadEnt } = write(changes);
  assert.deepEqual([Object.keys(entities), getWires(entities[7]), Object.keys(Constraints).length], [["7", "12"], {}, 0]);
  assert.ok(entities[HeadEnt.Index], "the dupe begins with something that is there");
});

test("a circuit that never was a dupe becomes one, with plugs in their sockets", async () => {
  const world = createWorld();
  const [socket, plug, value, chip] = [
    await world.spawnEntity("gmod_wire_socket", {}), await world.spawnEntity("gmod_wire_plug", {}),
    await world.spawnEntity("gmod_wire_value", { config: { values: [{ name: "five", type: "NORMAL", value: "5" }] } }), await world.spawnEntity("gmod_wire_expression2", { config: { code: "@name New\n@inputs A:wirelink\n@outputs S:string\nS = \"a\"" } })
  ];
  world.linkPlug(socket.id, plug.id);
  world.connect(value.id, [...value.outputs.keys()][0], plug.id, "A");
  value.setSpecialOutput("Wirelink", true);
  world.connect(value.id, "Wirelink", chip.id, "A");
  const changes = listDupeChanges(world, null);
  assert.deepEqual([changes.isNew, count(changes)], [true, { ...GROUPS, added: 4 }]);
  const bytes = encodeDupe(changes.apply(ALL)), dupe = readDupeFile(bytes);
  assert.ok(Object.values(dupe.Entities).every(({ Model, PhysicsObjects }) => Model && PhysicsObjects[0].Pos));
  const newChip = Object.values(dupe.Entities).find(({ Class }) => Class === "gmod_wire_expression2");
  assert.deepEqual([newChip._name, getWires(newChip).A[1]], ["New", "wirelink"]);

  const [newSocket, newPlug] = ["gmod_wire_socket", "gmod_wire_plug"].map((name) => Object.entries(dupe.Entities).find(([, { Class }]) => Class === name));
  assert.equal(newSocket[1].EntityMods.WireDupeInfo.Socket.Plug, Number(newPlug[0]));

  assert.deepEqual(getWires(newPlug[1]).A[1], "1", "the game numbers the outputs of a constant value");
  const { value: [five] } = Object.values(dupe.Entities).find(({ Class }) => Class === "gmod_wire_value");
  assert.deepEqual(five, { DataType: "NORMAL", Value: "5" });

  // The way back gives the same circuit
  const other = createWorld(), { blueprint } = readFileCircuit(dupe, { name: "new.txt", bytes }, CLASSES, "new");
  assert.deepEqual((await importBlueprint(other, structuredClone(blueprint))).errors, []);
  assert.deepEqual([other.entities.size, other.wires.size], [4, 2]);
  assert.ok([...other.entities.values()].some(({ linkedPlugId }) => linkedPlugId));
  assert.deepEqual(count(listDupeChanges(other, other.dupeFile)), GROUPS);
});

test("cables become wires, a socket with a cord becomes its plug, and outputs that only exist here are left out", async () => {
  const world = createWorld(), spawn = (kind, config = {}) => world.spawnEntity(`gmod_wire_${kind}`, { config });
  const [plug, other, socket, cord, chip, hydraulic] = [
    await spawn("plug"), await spawn("plug"), await spawn("socket"), await spawn("plug"),
    await spawn("expression2", { code: "@inputs W:wirelink A Home\n@outputs B\nB = A" }), await spawn("hydraulic", { homeLengthOutput: true })
  ];
  assert.ok(world.cables.connect(plug.id, other.id) && world.cables.connect(socket.id, cord.id));
  socket.setSpecialOutput("Wirelink", true);
  world.connect(socket.id, "Wirelink", chip.id, "W");
  world.connect(socket.id, "A", chip.id, "A");
  world.connect(hydraulic.id, "HomeLength", chip.id, "Home");
  const changes = listDupeChanges(world, null);
  assert.deepEqual(changes.skipped.map(({ note }) => note), ["The game has no such output"]);

  const dupe = write(changes), list = Object.entries(dupe.Entities);
  const newChip = list.find(([, { Class }]) => Class === "gmod_wire_expression2")[1], plugs = list.filter(([, { Class }]) => Class === "gmod_wire_plug");
  assert.deepEqual([plugs.length, list.some(([, { Class }]) => Class === "gmod_wire_socket")], [3, false]);
  const { W: [cordIndex, output], ...others } = getWires(newChip);
  assert.deepEqual([output, others], ["wirelink", { A: [cordIndex, "A"] }]);
  assert.ok(plugs.find(([index]) => Number(index) === cordIndex)[1].EntityMods.CreateWirelinkOutput);
  const [first, second] = plugs.filter(([index]) => Number(index) !== cordIndex);
  assert.deepEqual([getWires(first[1]).A, getWires(second[1]).H], [[Number(second[0]), "A"], [Number(first[0]), "H"]]);
  assert.equal(Object.values(dupe.Constraints).filter(({ Type }) => Type === "Rope").length, 1);
});

/** A CD drive with a chip that gets what only the outputs here say. */
async function createDrive(change = (records) => records) {
  const world = createWorld(), drive = await world.spawnEntity("cd_drive", {});
  await drive.setParts(change(ALX_DRIVES[0].createParts()), world);
  const chip = await world.spawnEntity("gmod_wire_expression2", { config: { code: "@inputs Max Home Pos:vector\n@outputs Length\nLength = Home" } });
  const { layout: { rays: [ray], hydraulics: [hydraulic] } } = drive;
  world.connect(drive.id, "MaxPos", chip.id, "Max");
  world.connect(hydraulic.id, "HomeLength", chip.id, "Home");
  world.connect(ray.id, "LocalPos", chip.id, "Pos");
  world.connect(chip.id, "Length", hydraulic.id, "Length");
  return { drive, world, changes: listDupeChanges(world, null) };
}

test("a CD drive is built as in the game: the gear on an axis with the holder on it, and hydraulics that pull the rays", async () => {
  const { drive, changes } = await createDrive();
  assert.deepEqual([changes.skipped, changes.drives], [[], 1]);
  const dupe = write(changes), { Entities: entities } = dupe, constraints = Object.values(dupe.Constraints);
  const find = (test) => Object.keys(entities).find((index) => test(entities[index]));
  const byClass = (name) => find(({ Class }) => Class === `gmod_wire_${name}`);
  const [gear, lock, ray, hydraulic, chip, plate] = [find(({ Model }) => /spur9/.test(Model)), byClass("cd_lock"), byClass("cd_ray"), byClass("hydraulic"), byClass("expression2"), find(({ Model }) => /plates/.test(Model))];
  const linked = (type) => constraints.filter(({ Type }) => Type === type).map(({ Entity, ...rest }) => ({ ...rest, ends: Object.values(Entity).map(({ Index }) => String(Index)) }));
  assert.ok(linked("Weld").some(({ ends }) => ends.includes(gear) && ends.includes(lock)));
  assert.equal(linked("Weld").filter(({ ends }) => ends.includes(gear) || ends.includes(lock)).length, 1, "nothing else holds them");
  const [axis] = linked("Axis"), springs = linked("WireHydraulic");
  assert.deepEqual([axis.ends[0], entities[axis.ends[1]].Class], [gear, "prop_physics"]);
  // It turns around the middle of its model, which is exactly below the holder: everything else makes the disc wobble
  const [gearPlace, lockPlace] = [gear, lock].map((index) => readGamePlace(entities[index])), toNumbers = (text) => text.slice(1, -1).split(" ").map(Number);
  const [shaft, end] = [axis.LPos1, axis.LocalAxis].map((point) => localToWorld(gearPlace.pos, angleMatrix(gearPlace.angles), toNumbers(point)));
  assert.equal(toNumbers(axis.LPos1)[0], 0.157);
  for (const point of [shaft, end]) assert.ok([0, 1].every((i) => Math.abs(point[i] - lockPlace.pos[i]) < 0.002));
  assert.equal(springs.length, drive.layout.hydraulics.length);
  assert.ok(springs.every(({ MyCrtl, ends }) => entities[MyCrtl].MyId === MyCrtl && entities[ends[0]].Class === "gmod_wire_cd_ray"));
  assert.deepEqual([gear, lock, ray, hydraulic, plate].map((index) => Boolean(entities[index].PhysicsObjects[0].Frozen)), [true, true, false, false, false], "only what turns gets loose");

  // All props are one piece with the plate
  const build = new Set([plate]);
  for (const one of build) for (const { ends } of linked("Weld")) if (ends.includes(one)) ends.forEach((index) => build.add(index));
  assert.ok(drive.layout.props.length > 1 && Object.keys(entities).filter((index) => entities[index].Class === "prop_physics" && index !== gear).every((index) => build.has(index)));

  // Outputs that the game does not have come from the Constant Value
  const wires = getWires(entities[chip]), valueOf = ([from, output]) => entities[from].value[Number(output) - 1];
  const [spring] = drive.layout.hydraulics, pos = drive.layout.getLocalPos(drive.layout.rays[0]);
  assert.deepEqual([valueOf(wires.Max), valueOf(wires.Pos)], [{ DataType: "NORMAL", Value: String(drive.layout.getMaxPos()) }, { DataType: "VECTOR", Value: pos.join(",") }]);
  assert.equal(Number(valueOf(wires.Home).Value), drive.layout.getHomeLength(spring));
  const [to, output] = getWires(entities[hydraulic]).Length;
  if (spring.config.negate) assert.deepEqual([entities[to].action, output, getWires(entities[to]).A], ["negate", "Out", [Number(chip), "Length"]]);
  else assert.deepEqual([String(to), output], [chip, "Length"]);
});

test("a disc in a new drive begins above the holder, which takes it by itself: in its place already they would throw each other away", async () => {
  const world = createWorld(), drive = await world.spawnEntity("cd_drive", {});
  await drive.setParts(ALX_DRIVES[0].createParts(), world);
  const disc = await world.spawnEntity("gmod_wire_cd_disk", { config: ALX_DISC_TYPES.find(({ name }) => name === ALX_DRIVES[0].disc).settings });
  assert.equal(drive.insertDisc(disc, world), "");
  const { Entities, Constraints } = write(listDupeChanges(world, null));
  const [[lockIndex, lock], [discIndex, other]] = ["lock", "disk"].map((name) => Object.entries(Entities).find(([, { Class }]) => Class === `gmod_wire_cd_${name}`));
  const [from, to] = [lock, other].map(({ PhysicsObjects }) => PhysicsObjects[0].Pos.slice(1, -1).split(" ").map(Number));
  assert.deepEqual(to.slice(0, 2), from.slice(0, 2));
  assert.ok(to[2] - from[2] > 6 && to[2] - from[2] < 16, "it does not touch the holder, but is near enough");
  assert.ok(other.PhysicsObjects[0].Frozen);
  drive.ejectDisc(world);
  const { PhysicsObjects: { 0: onPlate } } = Object.values(write(listDupeChanges(world, null)).Entities).find(({ Class }) => Class === "gmod_wire_cd_disk");
  assert.ok(onPlate.Frozen, "one beside the drive can be taken too");
  // With a constraint of the file between them the CD Lock could not make its own
  assert.ok(!Object.values(Constraints).some(({ Entity }) => [lockIndex, discIndex].every((index) => Object.values(Entity).some(({ Index }) => String(Index) === index))));
});

test("a prop of a custom size does not get into the game, and the user can read that", async () => {
  const { drive, changes } = await createDrive((records) => {
    const prop = records.findLast(({ className, config }) => className === "prop_physics" && /cube/.test(config.model));
    prop.config.collider = { type: "box", min: [0, 0, 0], max: [5, 5, 5] };
    return records;
  });
  assert.equal(changes.skipped.length, 1);
  assert.match(changes.skipped[0].note, /custom size/);
  assert.match(drawDupeChanges(changes), /Not in the file.*Not saved at all/s);
  const props = Object.values(write(changes).Entities).filter(({ Class, Model }) => Class === "prop_physics" && /cube/.test(Model));
  assert.equal(props.length, drive.layout.props.length - 1);
});

test("new wires have the colors of the canvas, the others keep theirs", async () => {
  const { world, get, list } = await open();
  world.disconnect(world.getInputWire(get(9).id, "On").id);
  world.connect(get(3).id, "Out", get(9).id, "On");
  const { Entities: entities } = write(list()), getColor = (index, input) => entities[index].EntityMods.WireDupeInfo.Wires[input].Color;
  assert.deepEqual([getColor(9, "on"), getColor(7, "A")], [{ r: 240, g: 240, b: 160, a: 255 }, undefined]);

  const other = createWorld(), plugs = await other.cables.create({ x: 0, y: 0 });
  other.cables.setLook(plugs[0].id, { color: "#102030" });
  const dupe = write(listDupeChanges(other, null)), color = { r: 16, g: 32, b: 48, a: 255 };
  assert.deepEqual(Object.values(dupe.Constraints).find(({ Type }) => Type === "Rope").color, color);
  assert.ok(Object.values(dupe.Entities).flatMap(({ EntityMods }) => Object.values(EntityMods.WireDupeInfo?.Wires ?? {})).every(({ Color, Width }) => Color.r === 16 && Color.b === 48 && Width === 0), "only the rope can be seen");
});

test("the outputs of a constant value have numbers, also after one of them is gone", async () => {
  const dupe = createDupe();
  dupe.Entities[15] = { Class: "gmod_wire_value", Model: "models/e.mdl", value: [{ DataType: "NORMAL", Value: "1" }, { DataType: "NORMAL", Value: "2" }], ...at(0, 20, 0), ...wired({}) };
  dupe.Entities[9].EntityMods.WireDupeInfo.Wires.on = { Src: 15, SrcId: "2" };
  const { get, list } = await open(dupe);
  const value = get(15);
  assert.deepEqual(count(list()), GROUPS);
  value.setup([{ name: "2", type: "n", value: "2" }]);
  const { Entities: entities } = write(list());
  assert.deepEqual([Object.values(entities[15].value), getWires(entities[9])], [[{ DataType: "NORMAL", Value: "2" }], { on: [15, "1"] }]);
});

test("screens and keyboards are only frozen, lamps shine, dishes are no lamps, and ropes hang at the back of plugs", async () => {
  const world = createWorld(), spawn = (name) => world.spawnEntity(`gmod_wire_${name}`, {});
  for (const name of ["egp", "keyboard", "indicator", "data_satellitedish"]) await spawn(name);
  await world.cables.create({ x: 600, y: 0 }, { connector: "hdmi" });
  const dupe = write(listDupeChanges(world, null)), constraints = Object.values(dupe.Constraints);
  const find = (name) => Object.entries(dupe.Entities).find(([, { Class }]) => Class === `gmod_wire_${name}`);
  const isWelded = (name) => constraints.some(({ Type, Entity }) => Type === "Weld" && Object.values(Entity).some(({ Index }) => String(Index) === find(name)[0]));
  assert.deepEqual(["egp", "keyboard", "indicator", "data_satellitedish"].map(isWelded), [false, false, true, true]);
  assert.ok(["egp", "keyboard"].every((name) => !find(name)[1].PhysicsObjects[0].Frozen), "they do not fall down after the paste");
  assert.equal(find("indicator")[1].EntityMods.material.MaterialOverride, "models/debug/debugwhite");
  assert.match(find("data_satellitedish")[1].Model, /satellitedish/);
  const { LPos1, LPos2, Entity: ends } = constraints.find(({ Type }) => Type === "Rope");
  assert.deepEqual([LPos1, LPos2, ...Object.values(ends).map(({ LPos }) => LPos)], Array(4).fill("[-9.43 0 1.6]"));
});

test("wires can be hidden, also those that the file has had before", async () => {
  const getWidths = ({ Entities }) => Object.values(Entities).flatMap(({ EntityMods }) => Object.values(EntityMods?.WireDupeInfo?.Wires ?? {})).map(({ Width }) => Width);
  const { world, get, list } = await open();
  const gate = await world.spawnEntity("gmod_wire_gate", { config: { action: "+" } });
  world.connect(get(7).id, "B", gate.id, "A");
  const shown = write(list()), hidden = decodeDupe(encodeDupe(list().apply(ALL, { isWireHidden: true })));
  assert.ok(getWidths(shown).length > 1 && getWidths(shown).some(Boolean));
  assert.deepEqual(getWidths(hidden), getWidths(shown).map(() => 0));
});

test("the scene gets a plate of its own that stands above the one of the circuit", async () => {
  const world = createWorld(), spawn = (name) => world.spawnEntity(`gmod_wire_${name}`, {});
  const [left, right, button, chip] = [await spawn("egp"), await spawn("digitalscreen"), await spawn("button"), await spawn("expression2")];
  world.updateNode(left.id, { scene: { x: 0, y: 0, width: 512 } });
  world.updateNode(right.id, { scene: { x: 520, y: 0, width: 512 } });
  world.updateNode(button.id, { scene: { x: 0, y: 520, width: 200 } });
  world.labels.add({ text: "Screens" });
  // The page knows how high things are there, and says of which node a box is
  const changes = listDupeChanges(world, null, { getSceneBox: (id) => ({ id, ...world.nodes.get(id).scene, height: 512 }) });
  assert.deepEqual([changes.scene, changes.skipped.map(({ title }) => title)], [3, ["Screens"]]);

  const dupe = readDupeFile(encodeDupe(changes.apply(ALL, { withScene: true }))), entities = Object.entries(dupe.Entities);
  const find = (name) => entities.find(([, { Class }]) => Class === `gmod_wire_${name}`), toPlace = ([, entity]) => readGamePlace(entity);
  const [ground, wall] = entities.filter(([, { Class }]) => Class === "prop_physics"), [egp, screen, go, e2] = ["egp", "digitalscreen", "button", "expression2"].map(find);
  assert.equal(entities.length, 6, "nothing is there twice");
  assert.ok(entities.every(([, { PhysicsObjects }]) => PhysicsObjects?.[0]?.Pos), "the game does not open a file with something that has no place");
  assert.deepEqual([ground, wall, egp, screen, go, e2].map((one) => toPlace(one).angles[0]), [0, 90, 90, 90, 90, 0]);
  // Somebody who looks at them from the plate of the circuit sees the scene as on the page
  const [[xEgp, yEgp, zEgp], [, yScreen, zScreen], [, , zGo], [xChip, , zChip]] = [egp, screen, go, e2].map((one) => toPlace(one).pos);
  assert.ok(yEgp < yScreen && Math.abs(zEgp - zScreen) < 1 && zGo < zEgp && zGo > zChip && xEgp < xChip);
  assert.deepEqual(Object.values(dupe.Constraints).map(({ Entity }) => Object.values(Entity).map(({ Index }) => String(Index))).toSorted(), [[go[0], wall[0]], [e2[0], ground[0]]].toSorted());

  const flat = Object.values(write(listDupeChanges(world, null)).Entities);
  assert.equal(flat.filter(({ Class }) => Class === "prop_physics").length, 1, "without the scene all of it lies on one plate");
});

test("a CD drive in the scene stands in front of its plate, and does not hang there turned", async () => {
  const { drive, world } = await createDrive();
  world.updateNode(drive.id, { scene: { x: 0, y: 0, width: 456 } });
  const place = (withScene) => {
    const entities = Object.values(readDupeFile(encodeDupe(listDupeChanges(world, null).apply(ALL, { withScene }))).Entities);
    const lock = readGamePlace(entities.find(({ Class }) => Class === "gmod_wire_cd_lock")), ray = readGamePlace(entities.find(({ Class }) => Class === "gmod_wire_cd_ray"));
    return { angles: lock.angles, offset: ray.pos.map((value, axis) => Math.round(value - lock.pos[axis])), wall: entities.filter(({ Model }) => /plates/.test(Model)).map((one) => readGamePlace(one)).find(({ angles }) => angles[0] === 90), lock };
  };
  const flat = place(false), standing = place(true);
  assert.deepEqual([standing.angles, standing.offset], [flat.angles, flat.offset]);
  assert.ok(standing.lock.pos[0] > standing.wall.pos[0] && standing.lock.pos[2] > flat.lock.pos[2] && !flat.wall);
});

test("a chip gets the wirelink of an HDD, here and in the game", async () => {
  const world = createWorld(), hdd = await world.spawnEntity("gmod_wire_dhdd", {});
  const chip = await world.spawnEntity("gmod_wire_expression2", { config: { code: "@inputs HDD:wirelink" } });
  world.setSpecialOutput(hdd.id, "Wirelink", true);
  world.connect(hdd.id, "Wirelink", chip.id, "HDD");
  const entities = Object.values(write(listDupeChanges(world, null)).Entities), find = (name) => entities.find(({ Class }) => Class === name);
  assert.equal(getWires(find("gmod_wire_expression2")).HDD[1], "wirelink");
  assert.ok(find("gmod_wire_dhdd").EntityMods.CreateWirelinkOutput);
});

test("Starfall chips go back with their codes, wires and links", async () => {
  const starfall = writeStarfallChip({ mainFile: "main.lua", files: { "main.lua": "print(1)", "lib.lua": "return 1" }, userdata: "kept" });
  const dupe = {
    Entities: {
      1: { Class: "gmod_wire_button", ...at(0, 0, 0), ...wired({}) },
      2: { Class: "starfall_processor", ...at(20, 0, 0), _inputs: [["A"], ["NORMAL"]], own: "stays", EntityMods: { SFDupeInfo: { Wires: {}, starfall } } },
      3: { Class: "starfall_processor", ...at(40, 0, 0), EntityMods: { SFDupeInfo: { Wires: {}, starfall } } },
      4: { Class: "starfall_screen", ...at(60, 0, 0), EntityMods: { SFLink: { link: 2 } } },
      5: { Class: "starfall_hud", ...at(80, 0, 0), EntityMods: { SFLink: { link: 2, linkedvehicles: { 1: 99 } } } }
    },
    Constraints: []
  };
  const bytes = encodeDupe(dupe), world = createWorld(), { blueprint } = readFileCircuit(readDupeFile(bytes), { name: "a.txt", bytes }, CLASSES, "a");
  const { idMap } = await importBlueprint(world, blueprint); // without Starfall no chip runs, and nothing gets lost
  const get = (index) => world.entities.get(idMap.get(`dupe_${index}`)), list = () => listDupeChanges(world, world.dupeFile);
  assert.deepEqual(count(list()), GROUPS);
  await get(2).upload(world, { "main.lua": "print(2)" }, "main.lua").catch(() => {});
  world.connect(get(1).id, "Out", get(2).id, "A");
  get(4).linkTo(get(3));
  get(5).linkTo(get(3));
  const changes = list();
  assert.deepEqual(count(changes), { ...GROUPS, codes: 1, wires: 3 });
  assert.match(changes.groups.codes[0].note, /^main\.lua, lib\.lua\. /);
  const { Entities: entities } = write(changes), { SFDupeInfo: info } = entities[2].EntityMods;
  assert.deepEqual(readStarfallChip(entities[2]), { mainFile: "main.lua", files: { "main.lua": "print(2)" }, userdata: "kept" });
  assert.deepEqual([info.Wires.A.Src, info.Wires.A.SrcId, entities[2].own, entities[2].EntityMods.WireDupeInfo, entities[4].EntityMods.SFLink.link], [1, "Out", "stays", undefined, 3]);
  assert.deepEqual(entities[5].EntityMods.SFLink, { link: 3, linkedvehicles: { 1: 99 } }, "seats of a HUD are only known to the game");
  assert.deepEqual(entities[3].EntityMods.SFDupeInfo, decodeDupe(bytes).Entities[3].EntityMods.SFDupeInfo);

  world.removeEntity(get(3).id);
  assert.equal(write(list()).Entities[4].EntityMods.SFLink.link, undefined);
  get(4).linkTo(get(2));
  const fresh = Object.values(write(listDupeChanges(world, null)).Entities), find = (name) => fresh.find(({ Class }) => Class === name);
  assert.deepEqual(readStarfallChip(find("starfall_processor")).files, { "main.lua": "print(2)" });
  assert.equal(fresh.indexOf(find("starfall_processor")) >= 0 && typeof find("starfall_screen").EntityMods.SFLink.link, "number");
  assert.ok(find("starfall_processor").EntityMods.SFDupeInfo.Wires.A);
});

test("the window warns first, and is short", () => {
  const groups = { codes: [], settings: [], wires: [], removed: [], memory: [], added: Array.from({ length: 40 }, (_, i) => ({ title: `Plug ${i}`, note: "", kind: "Plug" })) };
  const html = drawDupeChanges({ isNew: true, groups, drives: 1, skipped: [] });
  assert.match(html, /^\s*<section class="dupe-warning">\s*<h3>Experimental/);
  assert.match(html, /flat \(2D\)/);
  assert.match(html, /<li>Plug <b>×40<\/b><\/li>/);
  assert.doesNotMatch(html, /Plug 1|name="scene"/);
  for (const isNew of [true, false]) assert.match(drawDupeChanges({ isNew, groups, drives: 0, scene: 2, skipped: [] }), /name="scene" checked[^]*name="hideWires"/);
  assert.doesNotMatch(drawDupeChanges({ isNew: false, groups: { ...groups, added: [] }, drives: 0, skipped: [] }), /2D/);
});

test("an unknown entity cannot get into a dupe without the file that it comes from", async () => {
  const { world, get } = await open();
  world.setDupeFile(null);
  const changes = listDupeChanges(world, null);
  assert.deepEqual(changes.skipped.map(({ title }) => title), [world.nodes.get(get(9).id).displayName]);
  assert.equal(count(changes).added, 2);
});

test("a saved circuit keeps the file, if the user wants that", async () => {
  const { world, bytes } = await open();
  const json = JSON.stringify(exportBlueprint(world));
  assert.equal(exportBlueprint(world, { withDupe: false }).dupe, undefined);
  const other = createWorld(), seen = [];
  other.subscribe(({ type }) => seen.push(type));
  await importBlueprint(other, readBlueprint(json));
  assert.deepEqual([...other.dupeFile.bytes], [...bytes]);
  assert.ok(seen.includes("dupe:changed"));
  assert.deepEqual(count(listDupeChanges(other, other.dupeFile)), GROUPS);
  await importBlueprint(other, { entities: [], wires: [] }, { clearExisting: false });
  assert.ok(other.dupeFile, "what is inserted does not take it away");
  await importBlueprint(other, { entities: [], wires: [] });
  assert.equal(other.dupeFile, null, "another circuit does");
});

test("what is on a plate does not touch, and is not further away than it has to be", () => {
  const box = [-5, -5, 0, 5, 5, 10], card = { width: 200, height: 100, box };
  const { places, width: size, model } = layoutPlate([{ id: "a", x: 0, y: 0, ...card }, { id: "b", x: 210, y: 0, ...card }, { id: "c", x: 9000, y: 9000, ...card }]);
  const [a, b, c] = ["a", "b", "c"].map((id) => places.get(id));
  assert.ok(b[1] - a[1] >= 10 && c[0] > a[0] && c[1] > b[1]);
  assert.ok([a, b, c].flat().every((value) => Math.abs(value) < size / 2));
  assert.match(model, /plate[1-4]x[1-4]\.mdl$/);
});

test("bytes survive as text, and have a hash", () => {
  const bytes = Uint8Array.from({ length: 70000 }, (_, i) => (i * 7) % 256);
  assert.deepEqual([...decodeBase64(encodeBase64(bytes))], [...bytes]);
  assert.notEqual(hashBytes(bytes), hashBytes(bytes.subarray(1)));
});
