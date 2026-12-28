// A circuit goes into an AdvDupe2 file and comes back: cables, types of connectors, and what only the canvas knows.
import test from "node:test";
import assert from "node:assert/strict";

import { importBlueprint, readBlueprint } from "../../js/circuit/blueprint.js";
import { CircuitWorld } from "../../js/circuit/circuit_world.js";
import { readDupeCircuit } from "../../js/circuit/dupe/dupe_circuit.js";
import { listDupeChanges } from "../../js/circuit/dupe/dupe_export.js";
import { readFileCircuit } from "../../js/circuit/dupe/dupe_file.js";
import { CIRCUIT_BASE } from "../../js/circuit/graph_layout.js";
import { CONTRAPTION_CLASSES } from "../../js/contraptions/index.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { encodeDupe, listEntries, readDupeFile } from "../../js/libs/advdupe2.js";

const CLASSES = new Map([...ENTITY_CLASSES, ...CONTRAPTION_CLASSES]);
const ALL = new Set(["codes", "settings", "wires", "added", "removed", "memory"]);
const PLUG = "gmod_wire_plug", SOCKET = "gmod_wire_socket";
const createWorld = () => new CircuitWorld(CLASSES, { e2: { registry: createCoreRegistry(), loadInclude: async () => { throw new Error("none"); } } });

/** Exports a circuit, lets the "player" change the file, and opens it again. */
async function reopen(world, change = () => {}) {
  const dupe = readDupeFile(encodeDupe(listDupeChanges(world, world.dupeFile).apply(ALL)));
  change(dupe);
  const bytes = encodeDupe(dupe), { blueprint, summary } = readFileCircuit(readDupeFile(bytes), { name: "back.txt", bytes }, CLASSES, "back");
  const back = createWorld(), { errors } = await importBlueprint(back, readBlueprint(blueprint));
  assert.deepEqual(errors, []);
  return { back, blueprint, summary, find: (name) => [...back.nodes.values()].find((node) => node.name === name) };
}
const findEntity = (dupe, id) => listEntries(dupe.Entities).find(([, { EntityMods }]) => EntityMods?.E2Nodes?.id === id);
const isEmpty = (world) => Object.values(listDupeChanges(world, world.dupeFile).groups).every((list) => !list.length);

/** Two sockets with a SATA cable between them, a third one is free. */
async function createCable() {
  const world = createWorld(), config = { connector: "sata" };
  const spawn = (className, name, x, y) => world.spawnEntity(className, { config: { ...config }, node: { name, position: { x, y }, cardView: "minimal" } });
  const sockets = [await spawn(SOCKET, "Left", 0, 0), await spawn(SOCKET, "Right", 900, 40), await spawn(SOCKET, "Free", 0, 700)];
  const plugs = [await spawn(PLUG, "First", 200, 0), await spawn(PLUG, "Second", 700, 40)];
  world.cables.connect(plugs[0].id, plugs[1].id, { color: "#123456", length: 3000 });
  world.linkPlug(sockets[0].id, plugs[0].id);
  world.linkPlug(sockets[1].id, plugs[1].id);
  return { world, sockets, plugs };
}

test("a cable comes back as a cable, and everything stands where it was", async () => {
  const { world } = await createCable();
  const board = world.boards.add({ name: "Case", position: { x: -50, y: -50 }, width: 1500, height: 1200 });
  world.updateNode([...world.nodes.keys()][0], { board: board.id });
  world.labels.add({ text: "Hello", x: 5, y: 6 });
  const { back, blueprint, summary, find } = await reopen(world);
  assert.deepEqual([back.cables.getAll().length, back.wires.size, summary.cables, blueprint.arrange], [1, 0, 1, undefined]);
  const [{ color, length }] = back.cables.getAll();
  assert.deepEqual([color, length], ["#123456", 3000]);
  const describe = ({ nodes }) => [...nodes.values()].map(({ name, position, cardView, entity }) => [name, position, cardView, entity.config.connector, entity.config.socketKey]);
  assert.deepEqual(describe(back), describe(world));
  assert.equal(find("Left").board, back.boards.getAll()[0].id);
  assert.deepEqual([back.boards.getAll()[0].name, back.labels.getAll()[0].text], ["Case", "Hello"]);
  assert.ok(isEmpty(back));
});

test("a cord comes back, and its socket has the wires of the plug again", async () => {
  const world = createWorld(), [socket, plug] = await world.cables.createCord({ x: 100, y: 100 });
  world.updateNode(socket.id, { name: "Speaker" });
  const button = await world.spawnEntity("gmod_wire_button", { config: { text: "GO" } });
  world.connect(button.id, "Out", socket.id, "D");
  const { back, find } = await reopen(world), { entity } = find("Speaker");
  assert.equal(back.cables.getCordPlug(entity.id).className, PLUG);
  assert.equal(back.getInputSource(entity.id, "D").config.text, "GO");
  assert.equal(back.nodes.size, world.nodes.size);
  assert.equal(world.entities.get(plug.id), plug);
  assert.ok(isEmpty(back));
});

test("what the player has changed in the game counts more than the notes", async () => {
  const { world, sockets, plugs } = await createCable();
  // The first plug goes into the free socket, the third one of the sockets is copied
  const { back, blueprint, find } = await reopen(world, (dupe) => {
    const [plugIndex] = findEntity(dupe, plugs[0].id), [, left] = findEntity(dupe, sockets[0].id), [, free] = findEntity(dupe, sockets[2].id);
    left.EntityMods.WireDupeInfo.Socket.Plug = -1;
    const copy = structuredClone(free);
    free.EntityMods.WireDupeInfo.Socket.Plug = Number(plugIndex);
    dupe.Entities[900] = copy;
  });
  assert.equal(back.entities.get(find("Free").entity.linkedPlugId), find("First").entity);
  assert.equal(find("Left").entity.linkedPlugId, null);
  const [moved] = blueprint.entities.filter(({ node }) => node.name === "First");
  assert.deepEqual([...blueprint.arrange].sort(), [moved.id, "dupe_900"].sort());
  assert.deepEqual(find("Right").position, { x: 900, y: 40 });
  assert.ok(isEmpty(back));
});

test("a cable that is taken away here loses its wires and its rope in the file", async () => {
  const { back } = await reopen((await createCable()).world);
  const [{ ents: [plug] }] = back.cables.getAll();
  back.cables.disconnect(plug.id);
  const changes = listDupeChanges(back, back.dupeFile);
  assert.ok(changes.groups.wires.some(({ note }) => note === "Cable removed"));
  const dupe = changes.apply(ALL);
  assert.ok(!listEntries(dupe.Constraints).some(([, { Type }]) => Type === "Rope"));
  assert.ok(!Object.values(dupe.Entities).some(({ Class, EntityMods }) => Class === PLUG && listEntries(EntityMods.WireDupeInfo.Wires).length));
});

test("without a change nothing is written into the file", async () => {
  const dupe = { Entities: { 3: { Class: "gmod_wire_button", PhysicsObjects: { 0: { Pos: "[1 2 3]", Angle: "{0 0 0}" } }, EntityMods: { WireDupeInfo: { Wires: {} } } } }, Constraints: [] };
  const bytes = encodeDupe(dupe), world = createWorld();
  await importBlueprint(world, readBlueprint(readFileCircuit(readDupeFile(bytes), { name: "a.txt", bytes }, CLASSES, "a").blueprint));
  assert.equal(listDupeChanges(world, world.dupeFile).apply(ALL).Entities[3].EntityMods.E2Nodes, undefined);
});

// --- Files of the game, without notes

const HDMI = "models/wingf0x/hdmiplug.mdl", RED = { r: 255, g: 0, b: 0, a: 255 };
const createPlug = (wires, { model = HDMI, color } = {}) => ({
  Class: PLUG, Model: model,
  EntityMods: { ...(color ? { colour: { Color: color } } : {}), WireDupeInfo: { Wires: Object.fromEntries(wires.map(([input, Src, SrcId]) => [input, { Src, SrcId }])) } }
});
const rope = (...ends) => ({ Type: "Rope", Entity: ends.map((Index) => ({ Index, Bone: 0 })) });
const read = (Entities, Constraints) => readDupeCircuit({ Entities, Constraints }, CLASSES);
const getTypes = ({ blueprint }) => blueprint.entities.map(({ config }) => config.connector ?? "");

test("a rope between two plugs that are wired to each other is a cable", () => {
  const plugs = { 1: createPlug([["A", 2, "A"], ["B", 2, "B"]]), 2: createPlug([["A", 1, "A"]]) };
  const { blueprint, wires, cables } = read(plugs, [rope(1, 2)]);
  assert.deepEqual([blueprint.constraints.length, blueprint.wires.length, wires.length, cables], [1, 0, 3, [["dupe_1", "dupe_2"]]]);
  assert.deepEqual(blueprint.entities.map(({ node }) => node.cardView), ["minimal", "minimal"]);
  assert.equal(read(plugs, []).blueprint.constraints, undefined, "no rope");
  assert.equal(read({ 1: createPlug([]), 2: createPlug([]) }, [rope(1, 2)]).blueprint.constraints, undefined, "no wires");
  const crossed = { 1: createPlug([["A", 2, "B"]]), 2: createPlug([["B", 1, "A"]]) };
  assert.equal(read(crossed, [rope(1, 2)]).blueprint.wires.length, 2, "other names");
});

test("the model and the color say the type of a connector, and one that is painted speaks for what is connected to it", () => {
  const wires = [[["A", 2, "A"]], [["A", 1, "A"]]];
  assert.deepEqual(getTypes(read({ 1: createPlug(wires[0], { color: RED }), 2: createPlug(wires[1]) }, [rope(1, 2)])), ["sata", "sata"]);
  assert.deepEqual(getTypes(read({ 1: createPlug([], { color: RED }), 2: createPlug([]) }, [])), ["sata", "hdmi"]);
  const other = { model: "models/wingf0x/ethernetplug.mdl" };
  assert.deepEqual(getTypes(read({ 1: createPlug(wires[0]), 2: createPlug(wires[1], other) }, [rope(1, 2)])), ["", ""], "they do not fit");
  assert.deepEqual(getTypes(read({ 1: createPlug([], { model: "models/props_lab/tpplug.mdl" }) }, [])), [""]);
});

test("on the plate of an export a circuit is what is wired together, and a cable goes to the next one", async () => {
  const { world, sockets: [left, right] } = await createCable();
  for (const [i, socket] of [left, right].entries()) {
    const button = await world.spawnEntity("gmod_wire_button", { node: { name: `Button ${i}` } });
    world.connect(button.id, "Out", socket.id, "A");
  }
  const { blueprint } = await reopen(world, (dupe) => { for (const { EntityMods } of Object.values(dupe.Entities)) delete EntityMods.E2Nodes; });
  const baseOf = (className) => blueprint.entities.filter((record) => record.className === className).map(({ node }) => node.gamePlace.base);
  const [first, second] = baseOf("gmod_wire_button");
  assert.ok(first !== second && [first, second].every((base) => base.startsWith(CIRCUIT_BASE)));
  assert.equal(blueprint.arrange, true);
  assert.deepEqual(baseOf(PLUG).toSorted(), [first, second].toSorted());
});
