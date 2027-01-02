import test from "node:test";
import assert from "node:assert/strict";
import { exportBlueprint, importBlueprint } from "../../js/circuit/blueprint.js";
import { ROPE_LENGTH } from "../../js/libs/alx_pc/cables.js";
import { CircuitWorld } from "../../js/circuit/circuit_world.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { createChip } from "../../js/expression2/chip/chip.js";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { CircuitHistory } from "../../js/ui/nodes/circuit_history.js";

const createWorld = () => new CircuitWorld(ENTITY_CLASSES);
const spawn = (world, kind, config = {}, x = 0) => (
  world.spawnEntity(`gmod_wire_${kind}`, { config, node: { position: { x, y: 0 } } })
);

/** Two sockets with a cable between them: socket, plug, plug, socket. */
async function createLine(world, config = {}, look = {}) {
  const ends = [];
  for (const kind of ["socket", "plug", "plug", "socket"]) ends.push(await spawn(world, kind, config, ends.length * 300));
  const [socket, plug, other, farSocket] = ends;
  assert.ok(world.cables.connect(plug.id, other.id, look));
  assert.ok(world.linkPlug(socket.id, plug.id));
  assert.ok(world.linkPlug(farSocket.id, other.id));
  return ends;
}

/** What the card of a plug says about its cable. */
const getCableText = (plug) => plug.renderCardPreview().children[2]?.text;

const getValues = (ports, names) => [...names].map((name) => ports.get(name).value);

test("a cable passes on all values of its plugs in both directions", async () => {
  const world = createWorld();
  const [socket, plug, other, farSocket] = await createLine(world);
  socket.setInput("A", 5);
  socket.setInput("H", -1);
  farSocket.setInput("A", 7);
  assert.deepEqual(getValues(farSocket.outputs, "ABH"), [5, 0, -1]);
  assert.deepEqual(getValues(socket.outputs, "ABH"), [7, 0, 0]);
  assert.deepEqual([plug, other].map(({ outputs }) => outputs.get("A").value), [5, 7]);
  assert.deepEqual([plug, other].map(getCableText), [`Cable to ${other.id}`, `Cable to ${plug.id}`]);

  // Pulled out there is nothing any more, plugged in everything is back
  world.unlinkPlugByPlugId(plug.id);
  assert.deepEqual([farSocket, socket].map(({ outputs }) => outputs.get("A").value), [0, 0]);
  socket.cooldownUntil = 0;
  world.linkPlug(socket.id, plug.id);
  assert.deepEqual([farSocket, socket].map(({ outputs }) => outputs.get("A").value), [5, 7]);

  world.cables.disconnect(other.id);
  assert.deepEqual([farSocket, socket].map(({ outputs }) => outputs.get("A").value), [0, 0]);
  assert.deepEqual([plug, other].map(({ id }) => world.cables.get(id)), [null, null]);
  assert.equal(getCableText(plug), undefined);
});

test("a cable gets the values that are already there", async () => {
  const world = createWorld();
  const [socket, plug, other] = [await spawn(world, "socket"), await spawn(world, "plug"), await spawn(world, "plug")];
  world.linkPlug(socket.id, plug.id);
  socket.setInput("C", 3);
  world.cables.connect(other.id, plug.id);
  assert.equal(other.inputs.get("C").value, 3);
  assert.equal(world.cables.getOther(plug.id), other);
  assert.equal(world.cables.getOther(other.id), plug);
});

test("a cable passes on arrays", async () => {
  const world = createWorld();
  const [socket, , , farSocket] = await createLine(world, { arrayInput: true });
  socket.triggerInput("In", [1, 2, 3]);
  farSocket.triggerInput("In", [4]);
  assert.deepEqual(farSocket.outputs.get("Out").value, [1, 2, 3]);
  assert.deepEqual(socket.outputs.get("Out").value, [4]);
});

test("both plugs of a cable have the same ports", async () => {
  const world = createWorld();
  const events = [];
  const [socket, plug, other, farSocket] = await createLine(world);
  socket.setInput("B", 2);
  world.subscribe(({ type, entityId }) => type === "entity:ports-changed" && events.push(entityId));
  plug.updateConfig({ arrayInput: true }, world);
  assert.deepEqual([...other.inputs.keys(), ...other.outputs.keys()], ["In", "Out"]);
  assert.deepEqual(events, [other.id]);
  assert.equal(farSocket.outputs.get("B").value, 2);
  other.updateConfig({ arrayInput: false }, world);
  assert.deepEqual([...plug.inputs.keys()], [..."ABCDEFGH"]);
  assert.equal(farSocket.outputs.get("B").value, 2);
});

test("cells go through a cable from one socket to the other", async () => {
  const world = createWorld();
  const [socket, plug, other, farSocket] = await createLine(world);
  assert.equal(socket.writeCell(5, 42), true);
  assert.equal(farSocket.writeCell(6, 43), true);
  assert.deepEqual([farSocket.readCell(5), socket.readCell(6)], [42, 43]);
  assert.deepEqual([plug.readCell(5), other.readCell(6)], [42, 43]);

  world.unlinkPlugByPlugId(plug.id);
  assert.deepEqual([farSocket.readCell(5), socket.readCell(6), other.readCell(6)], [0, 0, 43]);
  assert.equal(socket.writeCell(5, 1), false);
});

test("a wire of the user counts more than a cable", async () => {
  const world = createWorld();
  const [socket, plug, other, farSocket] = await createLine(world);
  const value = await world.spawnEntity("gmod_wire_button", { config: { on: 9, off: 8 } });
  socket.setInput("A", 5);
  const wire = world.connect(value.id, "Out", other.id, "A");
  const wired = farSocket.outputs.get("A").value;
  assert.notEqual(wired, 5);
  socket.setInput("A", 6);
  world.propagateWires();
  assert.equal(farSocket.outputs.get("A").value, wired);
  assert.equal(plug.outputs.get("A").value, 6);
  world.disconnect(wire.id);
  assert.equal(farSocket.outputs.get("A").value, 6);
});

test("wires in a circle through cables come to an end", async () => {
  const world = createWorld();
  const [socket, , , farSocket] = await createLine(world);
  const [first, second] = [await spawn(world, "gate", { action: "increment" }), await spawn(world, "gate", { action: "+" })];
  world.connect(farSocket.id, "A", second.id, "A");
  world.connect(socket.id, "B", second.id, "B");
  world.connect(second.id, "Out", socket.id, "A");
  world.connect(second.id, "Out", farSocket.id, "B");
  world.connect(second.id, "Out", first.id, "A");
  socket.setInput("A", 1);
  world.step(15);
  assert.ok(Number.isFinite(second.outputs.get("Out").value));
});

test("a cable has two free plugs of the same kind", async () => {
  const world = createWorld();
  const { cables } = world;
  const [a, b, c] = [await spawn(world, "plug"), await spawn(world, "plug"), await spawn(world, "plug")];
  const refused = [
    [a, a], [a, await spawn(world, "socket", { socketKey: "other" })], [a, await spawn(world, "button")], [a, undefined],
    [a, await spawn(world, "plug", { connector: "sata" })], [a, await spawn(world, "plug", { arrayInput: true })],
    [await spawn(world, "plug", { connector: "pci" }), await spawn(world, "plug", { connector: "pci" })]
  ];
  for (const [plug, other] of refused) {
    assert.equal(cables.canConnect(plug, other), false);
    assert.equal(cables.connect(plug.id, other?.id), null);
  }
  assert.ok(cables.connect(a.id, b.id));
  assert.equal(cables.connect(b.id, c.id), null);
  assert.equal(cables.connect(c.id, a.id), null);
  assert.equal(cables.getAll().length, 1);
});

test("the connectors at both ends of a cable change together, and slots have no cables", async () => {
  const world = createWorld();
  const ends = await createLine(world, { connector: "sata" });
  const getTypes = () => [...new Set(ends.map(({ config }) => config.connector))];
  for (const [i, type] of ["hdmi", "", "usb", "audio"].entries()) {
    ends[i].updateConfig({ connector: type }, world);
    assert.deepEqual(getTypes(), [type]);
  }
  for (const end of ends) {
    end.updateConfig({ connector: "pcie" }, world);
    assert.deepEqual(getTypes(), ["audio"]);
  }
  assert.ok(ends[0].linkedPlugId && ends[3].linkedPlugId);

  world.cables.disconnect(ends[1].id);
  ends[0].updateConfig({ connector: "pcie" }, world);
  assert.deepEqual(ends.map(({ config }) => config.connector), ["pcie", "pcie", "audio", "audio"]);
});

test("the look of a cable is always a valid one", async () => {
  const world = createWorld();
  const events = [];
  world.subscribe(({ type }) => events.push(type));
  const [, plug, other] = await createLine(world, {}, { color: "#ABCDEF", length: 512.4 });
  const getLook = () => {
    const { color, length } = world.cables.get(other.id);
    return [color, length];
  };
  assert.deepEqual(getLook(), ["#abcdef", 512]);
  world.cables.setLook(plug.id, { length: 1 });
  assert.deepEqual(getLook(), ["#abcdef", ROPE_LENGTH.min]);
  world.cables.setLook(plug.id, { color: "red\" onload=\"x", length: Infinity });
  assert.deepEqual(getLook(), ["", ROPE_LENGTH.usual]);
  world.cables.setLook(plug.id, { length: 1e9 });
  assert.deepEqual(getLook(), ["", ROPE_LENGTH.max]);
  world.cables.disconnect(plug.id);
  assert.deepEqual(events.filter((type) => type.startsWith("cable:")), [
    "cable:added", "cable:changed", "cable:changed", "cable:changed", "cable:removed"
  ]);
});

test("a removed plug takes its cable along", async () => {
  const world = createWorld();
  const [socket, plug, other, farSocket] = await createLine(world);
  socket.setInput("A", 5);
  world.removeEntity(plug.id);
  assert.deepEqual(world.cables.getAll(), []);
  assert.equal(world.cables.get(other.id), null);
  assert.equal(farSocket.outputs.get("A").value, 0);
  assert.deepEqual(world.constraintGraph.constraints, []);
});

/** A socket with a cord, whose plug is in another socket: socket, plug, socket. */
async function createCordLine(world, config = {}) {
  const [socket, plug] = [await spawn(world, "socket", config), await spawn(world, "plug", config, 300)];
  const farSocket = await spawn(world, "socket", config, 600);
  assert.ok(world.cables.connect(socket.id, plug.id));
  assert.ok(world.linkPlug(farSocket.id, plug.id));
  return [socket, plug, farSocket];
}

test("a socket with a cord has everything that the plug at its end has", async () => {
  const world = createWorld();
  const [socket, plug, farSocket] = await createCordLine(world);
  socket.setInput("A", 5);
  socket.setInput("H", -1);
  farSocket.setInput("A", 7);
  assert.deepEqual(getValues(farSocket.outputs, "ABH"), [5, 0, -1]);
  assert.deepEqual(getValues(socket.outputs, "ABH"), [7, 0, 0]);
  assert.deepEqual(world.cables.get(socket.id).ents, [plug, socket]);
  assert.equal(world.cables.get(plug.id), world.cables.get(socket.id));
  assert.deepEqual([plug, socket].map(({ id }) => world.cables.getOther(id)), [null, null], "it is no cable");
  assert.deepEqual([plug, socket].map(({ id }) => world.cables.getCordPlug(id)), [null, plug]);
  const getStatus = () => socket.renderCardPreview().children[0].text;
  assert.deepEqual([getCableText(plug), getStatus()], [`Cord of ${socket.id}`, `Cord -> ${farSocket.id}`]);

  world.unlinkPlugByPlugId(plug.id);
  assert.deepEqual([farSocket, socket].map(({ outputs }) => outputs.get("A").value), [0, 0]);
  assert.equal(getStatus(), "Cord is not plugged in");
  socket.setInput("A", 6);
  farSocket.cooldownUntil = 0;
  world.linkPlug(farSocket.id, plug.id);
  assert.deepEqual([farSocket, socket].map(({ outputs }) => outputs.get("A").value), [6, 7]);

  // Without it these are a usual plug and a usual socket
  world.cables.disconnect(socket.id);
  assert.deepEqual([farSocket, socket].map(({ outputs }) => outputs.get("A").value), [0, 0]);
  assert.deepEqual([plug, socket].map(({ id }) => world.cables.get(id)), [null, null]);
  assert.ok(world.cables.connect(plug.id, socket.id), "in any order");
  assert.deepEqual([farSocket, socket].map(({ outputs }) => outputs.get("A").value), [6, 7], "values that are there already");
});

test("chips at both ends of a cord talk to each other", async () => {
  const world = createWorld();
  const [socket, , farSocket] = await createCordLine(world);
  const near = await spawn(world, "gate", { action: "+" });
  const far = await spawn(world, "gate", { action: "+" });
  const button = await spawn(world, "button", { on: 9, off: 8 });
  world.connect(button.id, "Out", socket.id, "B");
  world.connect(farSocket.id, "B", far.id, "A");
  world.connect(far.id, "Out", farSocket.id, "C");
  world.connect(socket.id, "C", near.id, "A");
  const value = button.outputs.get("Out").value;
  assert.deepEqual([far, near].map(({ outputs }) => outputs.get("Out").value), [value, value]);
  button.setOutput("Out", 21);
  assert.deepEqual([far, near].map(({ outputs }) => outputs.get("Out").value), [21, 21]);
});

test("nothing can be plugged into a socket with a cord, and it gets none while something is in it", async () => {
  const world = createWorld();
  const [socket, , farSocket] = await createCordLine(world);
  const other = await spawn(world, "plug");
  assert.equal(socket.canLink(other), false);
  assert.equal(world.linkPlug(socket.id, other.id), null);
  assert.deepEqual([socket, farSocket].map((end) => world.cables.canHaveRope(end)), [false, false]);
  assert.equal(world.cables.connect(other.id, farSocket.id), null);
  assert.equal(world.cables.connect(other.id, socket.id), null);
});

test("both ends of a cord have the same settings", async () => {
  const world = createWorld();
  const [socket, plug, farSocket] = await createCordLine(world);
  farSocket.setInput("B", 2);
  socket.setInput("A", 1);
  socket.updateConfig({ arrayInput: true, socketKey: "keyboard" }, world);
  assert.deepEqual([plug.config.arrayInput, plug.config.socketKey], [true, "keyboard"]);
  assert.deepEqual([[...plug.outputs.keys()], [...socket.outputs.keys()]], [["Out"], ["Out"]]);
  assert.equal(socket.outputs.get("Out").value[2], 2);
  socket.triggerInput("In", [undefined, 4, 5]);
  assert.deepEqual(getValues(farSocket.outputs, "AB"), [4, 5]);
  plug.updateConfig({ arrayInput: false }, world);
  assert.equal(socket.config.arrayInput, false);
  assert.equal(socket.outputs.get("B").value, 2);

  // The connectors of all three change together, and there are no cords with boards
  socket.updateConfig({ connector: "ps2" }, world);
  assert.deepEqual([socket, plug, farSocket].map(({ config }) => config.connector), ["ps2", "ps2", "ps2"]);
  farSocket.updateConfig({ connector: "usb" }, world);
  assert.deepEqual([socket, plug, farSocket].map(({ config }) => config.connector), ["usb", "usb", "usb"]);
  farSocket.updateConfig({ connector: "pci" }, world);
  assert.equal(socket.config.connector, "usb");
});

test("cells go through a cord", async () => {
  const world = createWorld();
  const [socket, plug, farSocket] = await createCordLine(world);
  assert.equal(socket.writeCell(5, 42), true);
  assert.equal(farSocket.writeCell(6, 43), true);
  assert.deepEqual([farSocket.readCell(5), socket.readCell(6), plug.readCell(6)], [42, 43, 43]);
  world.unlinkPlugByPlugId(plug.id);
  assert.deepEqual([farSocket.readCell(5), socket.readCell(6)], [0, 0]);
  assert.equal(socket.writeCell(5, 1), false);
});

test("a wire at the plug of a cord counts more than its socket", async () => {
  const world = createWorld();
  const [socket, plug, farSocket] = await createCordLine(world);
  const button = await spawn(world, "button", { on: 9, off: 8 });
  socket.setInput("A", 5);
  const wire = world.connect(button.id, "Out", plug.id, "A");
  assert.equal(farSocket.outputs.get("A").value, button.outputs.get("Out").value);
  socket.setInput("A", 6);
  assert.equal(farSocket.outputs.get("A").value, button.outputs.get("Out").value);
  world.disconnect(wire.id);
  assert.equal(farSocket.outputs.get("A").value, 6);
});

test("a removed end of a cord leaves a usual plug or socket", async () => {
  const world = createWorld();
  const [socket, plug, farSocket] = await createCordLine(world);
  socket.setInput("A", 5);
  farSocket.setInput("A", 7);
  world.removeEntity(plug.id);
  assert.equal(world.cables.get(socket.id), null);
  assert.deepEqual(getValues(socket.outputs, "A"), [0]);
  assert.deepEqual(world.constraintGraph.constraints, []);

  const other = await spawn(world, "plug");
  assert.ok(world.cables.connect(other.id, socket.id));
  assert.equal(other.inputs.get("A").value, 5);
  world.removeEntity(socket.id);
  assert.equal(world.cables.get(other.id), null);
  assert.equal(other.inputs.get("A").value, 0);
});

test("blueprints and undo keep cords", async () => {
  const world = createWorld();
  const history = new CircuitHistory({
    world, restore: (nodes) => importBlueprint(world, nodes, { clearExisting: false, keepNumbers: true })
  });
  const created = await world.cables.createCord({ x: 10, y: 20 });
  history.addCreated(created);
  const [socket, plug] = created;
  assert.deepEqual([socket, plug].map(({ className }) => className), ["gmod_wire_socket", "gmod_wire_plug"]);
  world.cables.setLook(socket.id, { color: "#123456", length: 1500 });
  socket.setInput("A", 3);

  const copy = createWorld();
  await importBlueprint(copy, JSON.parse(JSON.stringify(exportBlueprint(world))));
  const [copiedSocket] = copy.entities.values();
  const { color, length, ents } = copy.cables.get(copiedSocket.id);
  assert.deepEqual([color, length, ents[1] === copiedSocket], ["#123456", 1500, true]);

  await history.undo();
  assert.equal(world.entities.size, 0);
  await history.redo();
  const [back, backPlug] = [socket, plug].map(({ id }) => world.entities.get(id));
  assert.equal(world.cables.getCordPlug(back.id), backPlug);
});

test("the rope of a cable is a constraint of the world, which E2 can see", async () => {
  const registry = createCoreRegistry();
  const world = new CircuitWorld(ENTITY_CLASSES, { e2: { registry, loadInclude: async () => "" } });
  const [, plug, other] = await createLine(world);
  const [rope] = registry.world.constraints.getConstraintsFor(plug, { Rope: true });
  assert.equal(rope, world.cables.get(other.id));
  assert.deepEqual([rope.type, rope.ents, rope.length], ["Rope", [plug, other], ROPE_LENGTH.usual]);

  const { vars } = await createChip(`@persist Other:entity Ropes Welds
    Other = entity(${plug.entIndex}):isConstrainedTo("rope")
    Ropes = Other:hasConstraints("rope"), Welds = Other:hasConstraints("weld")`, registry);
  assert.deepEqual([vars.Other, vars.Ropes, vars.Welds], [other, 1, 0]);

  // Whoever makes or removes it: two plugs with a rope are a cable
  registry.world.constraints.removeConstraint(rope);
  assert.equal(world.cables.get(plug.id), null);
  const { constraints } = registry.world;
  const { color, length } = constraints.addConstraint("rope", plug, other, { color: "<b>" });
  assert.deepEqual([color, length], ["", ROPE_LENGTH.usual]);
  assert.equal(world.cables.getOther(plug.id), other);
  constraints.addConstraint("Weld", plug, other);
  const second = constraints.addConstraint("Rope", other, await spawn(world, "plug"));
  assert.equal(world.cables.getAll().length, 1);
  constraints.removeConstraint(second);
  assert.equal(world.cables.getOther(plug.id), other);

  registry.world.entities.remove(other);
  assert.deepEqual([constraints.constraints, world.cables.getAll()], [[], []]);
});

test("a blueprint keeps cables", async () => {
  const src = createWorld();
  const [socket, plug, other, farSocket] = await createLine(src, { connector: "hdmi" }, { color: "#112233", length: 700 });
  const blueprint = JSON.parse(JSON.stringify(exportBlueprint(src)));
  assert.deepEqual(blueprint.constraints, [{ type: "Rope", entities: [plug.id, other.id], color: "#112233", length: 700 }]);
  assert.equal("constraints" in exportBlueprint(createWorld()), false);

  const dst = createWorld();
  const { errors, idMap } = await importBlueprint(dst, blueprint);
  assert.deepEqual(errors, []);
  const pasted = [socket, plug, other, farSocket].map(({ id }) => dst.entities.get(idMap.get(id)));
  const [{ ents, color, length }] = dst.cables.getAll();
  assert.deepEqual([ents, color, length], [[pasted[1], pasted[2]], "#112233", 700]);
  pasted[3].setInput("D", 4);
  assert.equal(pasted[0].outputs.get("D").value, 4);

  // The other plug is not there: only the plug is pasted
  const alone = createWorld();
  await importBlueprint(alone, { ...blueprint, entities: blueprint.entities.filter(({ id }) => id === plug.id) });
  assert.deepEqual([alone.entities.size, alone.cables.getAll().length], [1, 0]);
});

test("undo brings cables back", async () => {
  const world = createWorld();
  const history = new CircuitHistory({
    world, restore: (nodes) => importBlueprint(world, nodes, { clearExisting: false, keepNumbers: true })
  });
  const [socket, plug, other, farSocket] = await createLine(world, {}, { color: "#010203", length: 900 });
  socket.setInput("A", 5);
  const getRopes = () => exportBlueprint(world).constraints ?? [];
  const [rope] = getRopes();
  const getState = () => [getRopes(), farSocket.outputs.get("A").value];

  history.track(() => world.cables.setLook(plug.id, { color: "", length: 200 }));
  const changed = getRopes();
  assert.deepEqual([changed[0].color, changed[0].length], ["", 200]);
  assert.deepEqual(await history.undo(), [plug, other]);
  assert.deepEqual(getState(), [[rope], 5]);
  await history.redo();
  assert.deepEqual(getState(), [changed, 5]);
  await history.undo();

  history.track(() => world.cables.disconnect(plug.id));
  assert.deepEqual(getState(), [[], 0]);
  await history.undo();
  assert.deepEqual(getState(), [[rope], 5]);
  await history.redo();
  assert.deepEqual(getState(), [[], 0]);
  await history.undo();

  history.track(() => [plug, other].forEach(({ id }) => world.removeEntity(id)), [plug, other]);
  assert.deepEqual([world.entities.size, ...getState()], [2, [], 0]);
  await history.undo();
  assert.deepEqual([world.entities.size, ...getState()], [4, [rope], 5]);
  await history.redo();
  assert.deepEqual([world.entities.size, ...getState()], [2, [], 0]);
  await history.undo();
  assert.deepEqual([world.entities.size, ...getState()], [4, [rope], 5]);

  // Only one of the plugs is removed, and the other one is still at its end of the rope
  for (const id of rope.entities) {
    history.track(() => world.removeEntity(id), [world.entities.get(id)]);
    assert.deepEqual(getRopes(), []);
    await history.undo();
    assert.deepEqual([world.entities.size, ...getState()], [4, [rope], 5]);
  }
});
