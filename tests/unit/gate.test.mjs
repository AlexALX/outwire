import test from "node:test";
import assert from "node:assert/strict";
import { exportBlueprint, importBlueprint } from "../../js/circuit/blueprint.js";
import { findGates, GATE_GROUPS, getGate } from "../../js/wire/gates/index.js";
import { createDefaultValue } from "../../js/wire/types.js";
import { Angle } from "../../js/world/angle.js";
import { PROP_CLASS, SEAT_CLASS, spawnEntity } from "../../js/world/spawned.js";
import { makeVec } from "../../js/world/vector.js";
import { createTestCircuit } from "./test_circuit.mjs";

/** A circuit with one gate. Its inputs are wired to a chip that has an output for each of them. */
async function createGateCircuit(action) {
  const circuit = createTestCircuit();
  const { world, step } = circuit;
  const gate = await world.spawnEntity("gmod_wire_gate", { config: { action } });
  const sources = new Map();
  const TYPE_NAMES = { n: "number", s: "string", v: "vector", a: "angle", e: "entity", r: "array", xwl: "wirelink" };
  return {
    ...circuit,
    gate,
    /** Gives inputs a value through a wire, or takes the wire away (undefined). */
    async set(values) {
      for (const [name, value] of Object.entries(values)) {
        if (value === undefined) {
          for (const wire of [...world.wires.values()]) if (wire.toId === gate.id && wire.toPort === name) world.disconnect(wire.id);
          continue;
        }
        if (!sources.has(name)) {
          const type = TYPE_NAMES[gate.inputs.get(name).type];
          sources.set(name, await circuit.spawnChip(`@name ${name} source\n@outputs Out:${type}`));
        }
        const source = sources.get(name);
        source.setOutput("Out", value);
        if (!world.getInputSource(gate.id, name)) world.connect(source.id, "Out", gate.id, name);
      }
    },
    out: (name = "Out") => gate.outputs.get(name).value,
    wait(seconds) {
      for (let ms = 0; ms < seconds * 1000; ms += 15) step(15);
    }
  };
}

/** What a gate outputs for these values of its inputs. */
async function calculate(action, values, output = "Out") {
  const { set, out } = await createGateCircuit(action);
  await set(values);
  return out(output);
}

test("every gate works without wires and has the parts that it needs", async () => {
  const { world, step } = createTestCircuit();
  const gate = await world.spawnEntity("gmod_wire_gate");
  const all = findGates();
  assert.equal(all.length, Object.values(GATE_GROUPS).reduce((sum, gates) => sum + Object.keys(gates).length, 0));
  for (const { id, name, group, inputs, outputs, out = "n" } of all) {
    gate.setAction(id);
    step(15);
    step(15);
    assert.equal(gate.config.action, id);
    assert.ok(name && group, id);
    assert.deepEqual([...gate.inputs].map(([port, { type }]) => [port, type]), Object.entries(inputs), id);
    assert.deepEqual([...gate.outputs].map(([port, { type }]) => [port, type]), Object.entries(outputs ?? { Out: out }), id);
    for (const [port, { type, value }] of gate.outputs) {
      assert.equal(typeof value, typeof createDefaultValue(type), `${id}: ${port}`);
      assert.notEqual(value, undefined, `${id}: ${port}`);
    }
    assert.doesNotMatch(gate.getLabel(), /undefined|\[object/, id);
  }
});

test("gates that cannot do here what they do in the game say so", () => {
  const limited = findGates().filter(({ limit }) => limit);
  for (const id of ["entity_isnpc", "entity_weapons", "entity_getattachment", "entity_applyf", "rd_hitworld"]) assert.ok(limited.some((gate) => gate.id === id), id);
  assert.equal(getGate("entity_vel").limit, undefined);
});

test("an input counts only while it has a wire", async () => {
  const { gate, set, out } = await createGateCircuit("*");
  assert.equal(out(), 0); // two inputs at least, and they are 0
  await set({ C: 5 });
  assert.equal(out(), 0);
  await set({ F: 3 });
  assert.equal(out(), 15);
  assert.equal(gate.getLabel(), "C source * F source = 15");
  await set({ C: undefined });
  assert.equal(out(), 0);
  assert.equal(gate.getLabel(), "F source * B = 0");

  // What a wirelink writes into an input without a wire does not count, as in the game
  gate.triggerInput("A", 7);
  assert.equal(out(), 0);
});

test("the label has the names that the user gives", async () => {
  const { world, gate, set } = await createGateCircuit("-");
  await set({ A: 5, B: 2 });
  assert.equal(gate.getLabel(), "A source - B source = 3");
  world.updateNode(world.getInputSource(gate.id, "A").id, { name: "Speed" });
  const other = await world.spawnEntity("gmod_wire_gate", { config: { action: "negate" } });
  world.connect(gate.id, "Out", other.id, "A");
  assert.equal(gate.getLabel(), "Speed - B source = 3");
  assert.equal(other.getLabel(), "-Subtract = -3");
  world.setWireName(gate.id, "Diff");
  assert.equal(other.getLabel(), "-Diff = -3");
});

test("arithmetic, comparison, logic and bits", async () => {
  assert.equal(await calculate("+", { A: 1, B: 2, H: 3 }), 6);
  assert.equal(await calculate("/", { A: 1, B: 0 }), 0);
  assert.equal(await calculate("%", { A: -7, B: 3 }), -1); // math.fmod()
  assert.equal(await calculate("round", { A: 2.345, B: 2 }), 2.35);
  assert.equal(await calculate("Average", { A: 1, D: 2, H: 6 }), 3);
  assert.equal(await calculate("=", { A: 1, B: 1.0005 }), 1);
  assert.equal(await calculate("inrangei", { Min: 5, Max: 1, Value: 5 }), 1);
  assert.equal(await calculate("inrangee", { Min: 5, Max: 1, Value: 5 }), 0);
  assert.equal(await calculate("and", { A: 1, C: 1 }), 1);
  assert.equal(await calculate("and", { A: 1 }), 0);
  assert.equal(await calculate("xor", { A: 1, B: 1, C: 1 }), 1);
  assert.equal(await calculate("nand", { A: 1, B: 1 }), 0);
  assert.equal(await calculate("bnot", { A: 5 }), -6);
  assert.equal(await calculate("bshl", { A: 1, B: 31 }), -(2 ** 31));
  assert.equal(await calculate("bor", { A: 2 ** 32 + 1.5, B: 4 }), 6); // Lua rounds
  assert.equal(await calculate("select", { Choice: 2.9, A: 10, B: 20 }), 20);
  assert.equal(await calculate("router", { Path: 3, Data: 7 }, "C"), 7);
  assert.equal(await calculate("7seg", { A: 12 }, "A"), 1); // 2
  assert.equal(await calculate("timedec", { Time: 3725 }, "Minutes"), 2);
  assert.ok(Math.abs(await calculate("sin_d", { A: 30 }) - 0.5) < 1e-9);
  assert.equal(await calculate("angdiff_d", { A: 350, B: 10 }), -20);
  assert.equal(await calculate("unit_convertunit", { From: "m", To: "cm" }), 100);
});

test("gates that remember", async () => {
  const inc = await createGateCircuit("increment");
  await inc.set({ A: 5 });
  assert.equal(inc.out(), 0);
  await inc.set({ Clk: 1 });
  await inc.set({ A: 2 }); // the clock is still on
  assert.equal(inc.out(), 5);
  await inc.set({ Clk: 0 });
  await inc.set({ Clk: 1 });
  assert.equal(inc.out(), 7);
  await inc.set({ Reset: 1 });
  assert.equal(inc.out(), 0);

  const toggle = await createGateCircuit("toggle");
  await toggle.set({ OnValue: 3, OffValue: -3 });
  assert.equal(toggle.out(), -3);
  await toggle.set({ Clk: 1 });
  assert.equal(toggle.out(), 3);
  await toggle.set({ Clk: 0 });
  assert.equal(toggle.out(), 3);
  await toggle.set({ Clk: 1 });
  assert.equal(toggle.out(), -3);

  const latch = await createGateCircuit("srlatch");
  await latch.set({ S: 1 });
  await latch.set({ S: 0 });
  assert.equal(latch.out(), 1);
  await latch.set({ R: 1 });
  assert.equal(latch.out(), 0);
});

test("a RAM has cells for wirelinks and for the highspeed gates", async () => {
  const { world, gate, set, out } = await createGateCircuit("ram64");
  await set({ Clk: 1, AddrWrite: 5, Data: 42, AddrRead: 5 });
  assert.equal(out(), 42);
  assert.deepEqual([gate.readCell(5), gate.readCell(6), gate.readCell(64)], [42, 0, 0]);
  assert.deepEqual([gate.writeCell(7, 9), gate.writeCell(64, 1), gate.writeCell(-1, 1)], [true, false, false]);

  world.setSpecialOutput(gate.id, "Wirelink", true);
  const reader = await world.spawnEntity("gmod_wire_gate", { config: { action: "highspeed_read" } });
  world.connect(gate.id, "Wirelink", reader.id, "Memory");
  world.connect(gate.id, "Out", reader.id, "Clk"); // 42 is on
  assert.equal(reader.outputs.get("Out").value, 0);
  gate.writeCell(0, 11);
  reader.calcOutput();
  assert.equal(reader.outputs.get("Out").value, 11);

  gate.setAction("+");
  assert.equal(gate.readCell, undefined);
  assert.ok(gate.hasSpecialOutput("Wirelink"));
});

test("strings go through a memory", async () => {
  const { world, gate, set } = await createGateCircuit("string_to_memory");
  await set({ A: "Hi" });
  assert.deepEqual([0, 1, 2, 3, 4].map((cell) => gate.readCell(cell)), [1, 2, 72, 105, 0]);
  await set({ A: "Next" }); // waits until the first one is read
  assert.equal(gate.readCell(1), 2);
  assert.equal(gate.writeCell(0, 0), true);
  assert.deepEqual([gate.readCell(0), gate.readCell(1)], [1, 4]);
  gate.writeCell(0, 0);
  assert.equal(gate.readCell(0), 0);

  const reader = await world.spawnEntity("gmod_wire_gate", { config: { action: "string_from_memory" } });
  for (const [cell, value] of [[1, 2], [2, 79], [3, 75], [0, 1]]) assert.equal(reader.writeCell(cell, value), true);
  assert.equal(reader.outputs.get("Out").value, "OK");
});

test("strings, vectors, angles and arrays", async () => {
  assert.equal(await calculate("string_concat", { A: "a", D: "b" }), "ab");
  assert.equal(await calculate("string_sub", { A: "Expression", Start: 2, End: -3 }), "xpressi");
  assert.equal(await calculate("string_find", { A: "a.b.c", B: ".", StartIndex: 3 }), 4);
  assert.equal(await calculate("string_replace", { String: "a1b22", ToBeReplaced: "(%d+)", Replacer: "<%1$>" }), "a<1$>b<22$>");
  assert.equal(await calculate("string_replace", { String: "a", ToBeReplaced: "(", Replacer: "" }), "");
  assert.equal(await calculate("string_tonum", { A: "x" }), 0);
  assert.equal(await calculate("string_tochar", { A: 65 }), "A");
  assert.deepEqual(await calculate("string_explode", { A: "a,b", Separator: "," }), [, "a", "b"]);

  assert.deepEqual(await calculate("vector_add", { A: makeVec(1, 2, 3), B: makeVec(1, 1, 1) }), makeVec(2, 3, 4));
  assert.equal(await calculate("vector_tostr", { A: makeVec(1, 2.5, 3) }), "[1,2.5,3]");
  const both = { Sel: 1, B: makeVec(1, 0, 0), F: makeVec(0, 1, 0) };
  assert.deepEqual(await calculate("vector_mux", both), makeVec(1, 0, 0)); // the first one with a wire
  assert.deepEqual(await calculate("vector_mux", { B: makeVec(1, 0, 0) }), makeVec());
  assert.deepEqual(await calculate("angle_norm", { A: new Angle(190, 0, -190) }), new Angle(-170, 0, 170));

  const list = [, 5, "text", makeVec(1, 2, 3), 7];
  assert.equal(await calculate("array_read_NUMBER", { R: list, Index: 4 }), 7);
  assert.equal(await calculate("array_read_NUMBER", { R: list, Index: 2 }), 0);
  assert.equal(await calculate("array_find_VECTOR", { R: list, Value: makeVec(1, 2, 3) }), 3);
  assert.equal(await calculate("array_gettype", { R: list, Index: 3 }), "Vector");
  assert.equal(await calculate("array_count", { R: list }), 4);
});

test("gates with a time", async () => {
  const timer = await createGateCircuit("timer");
  timer.wait(0.3);
  assert.equal(timer.out(), 0);
  await timer.set({ Run: 1 });
  timer.wait(0.6);
  assert.ok(Math.abs(timer.out() - 0.6) < 0.05, `${timer.out()}`);
  await timer.set({ Run: 0 });
  timer.wait(0.3);
  assert.ok(Math.abs(timer.out() - 0.6) < 0.05, `${timer.out()}`);

  const delay = await createGateCircuit("delay");
  await delay.set({ Clk: 1, Delay: 0.3, Hold: 0.3 });
  delay.wait(0.15);
  await delay.set({ Clk: 0 });
  assert.equal(delay.out(), 0);
  delay.wait(0.3);
  assert.equal(delay.out(), 1);
  delay.wait(0.4);
  assert.equal(delay.out(), 0);

  const pulser = await createGateCircuit("pulser");
  await pulser.set({ Run: 1, TickTime: 0.15 });
  const count = await pulser.world.spawnEntity("gmod_wire_gate", { config: { action: "increment" } });
  pulser.world.connect(pulser.gate.id, "Out", count.id, "A"); // comes before the clock
  pulser.world.connect(pulser.gate.id, "Out", count.id, "Clk");
  pulser.wait(1.55);
  const pulses = count.outputs.get("Out").value;
  assert.ok(pulses >= 9 && pulses <= 10, `${pulses}`);
});

test("entities, rangers and searches", async () => {
  const { world, registry, gate, set, out, wait } = await createGateCircuit("entity_pos");
  const button = await world.spawnEntity("gmod_wire_button", { node: { position: { x: 500, y: 100 } } });
  await set({ Ent: button });
  wait(0.1);
  assert.deepEqual(out(), makeVec(1000, -200, 64));

  const player = registry.world.localPlayer;
  const read = async (action, values, output) => {
    const circuit = await createGateCircuit(action);
    await circuit.set(values);
    circuit.wait(0.1);
    return circuit.out(output);
  };
  assert.equal(await read("entity_entid", { A: button }), button.entIndex);
  assert.equal(await read("entity_class", { Ent: button }), "gmod_wire_button");
  assert.equal(await read("entity_name", { Ent: player }), player.name);
  assert.equal(await read("entity_name", { Ent: button }), "");
  assert.equal(await read("player_team", { Ent: button }, "TeamName"), "(none)");
  assert.equal(await read("entity_getmovetype", { Ent: player }), "WALK");
  assert.equal(await read("entity_bearing", { Entity: button, Position: makeVec(1000, 0, 64) }), 90);

  gate.setAction("entity_setcol");
  await set({ Ent: button });
  await set({ Col: makeVec(10, 20, 30) });
  assert.deepEqual(button.color, { r: 10, g: 20, b: 30, a: 255 });

  const screen = await world.spawnEntity("prop_physics", { node: { position: { x: 1000, y: 100 } } });
  gate.setAction("find_inbox");
  await set({ Clk: 1, Min: makeVec(1900, -300, 0), Max: makeVec(2100, -100, 100) });
  wait(1.1);
  assert.equal(out("Count"), 1);
  assert.ok(out("Entities")[1] === screen);
  await set({ Filter: "^gmod_" });
  wait(1.1);
  assert.equal(out("Count"), 0);
});

test("speed, seats and children", async () => {
  const { world, registry, gate, set, out, wait } = await createGateCircuit("entity_setvelocity");
  const prop = spawnEntity(registry.world, { className: PROP_CLASS, model: "models/hunter/plates/plate1x1.mdl" });
  const seat = spawnEntity(registry.world, { className: SEAT_CLASS }), player = registry.world.localPlayer;
  prop.mass = 10;
  prop.angles = [0, 90, 0];
  const spawnReader = async (action) => {
    const reader = await world.spawnEntity("gmod_wire_gate", { config: { action } });
    const source = world.getInputSource(gate.id, "Ent");
    world.connect(source.id, "Out", reader.id, "Ent");
    return (name = "Out") => reader.outputs.get(name).value;
  };
  await set({ Ent: prop, Vec: makeVec(0, 30, 0) });
  const [speed, localSpeed, inertia, children] = await Promise.all(["entity_vel", "entity_vell", "entity_inertia", "entity_getchildren"].map(spawnReader));
  wait(0.1);
  assert.deepEqual([out(), speed()], [0, makeVec(0, 30, 0)]);
  assert.ok(Math.abs(localSpeed().x - 30) < 1e-9);
  assert.ok(inertia().z > inertia().x && inertia().x > 0);
  gate.setAction("entity_applyf");
  await set({ Vec: makeVec(0, 0, 50) });
  wait(0.1);
  assert.ok(speed().z > 0 && speed().z % 5 === 0);
  prop.ownerId = "STEAM_0:1:5";
  gate.ownerId = "STEAM_0:1:6"; // it belongs to somebody else
  const before = speed().z;
  wait(0.1);
  assert.equal(speed().z, before);

  const [isVehicle, driver, isSitting, vehicle] = await Promise.all(["entity_isvehicle", "entity_driver", "player_invehicle", "entity_vehicle"].map(spawnReader));
  registry.world.players.enterVehicle(player, seat);
  registry.world.constraints.setParent(prop, seat);
  await set({ Ent: seat });
  wait(0.1);
  assert.ok(isVehicle() === 1 && driver() === player && isSitting() === 0 && vehicle() === null);
  assert.deepEqual([children("Count"), children("Children")[1] === prop], [1, true]);
  await set({ Ent: player });
  wait(0.1);
  assert.ok(isVehicle() === 0 && driver() === null && isSitting() === 1 && vehicle() === seat);
});

test("a ranger gate hits an entity", async () => {
  const { world, gate, set, out, wait } = await createGateCircuit("rd_trace");
  // Chips are solid, most of the other components are not
  const wall = await world.spawnEntity("gmod_wire_expression2", { node: { position: { x: 1000, y: 100 } } });
  const from = makeVec(1500, -200, 64);
  await set({ Startpos: from, Endpos: makeVec(2500, -200, 64) });
  const spawnReader = async (action) => {
    const reader = await world.spawnEntity("gmod_wire_gate", { config: { action } });
    world.connect(gate.id, "Out", reader.id, "A");
    return () => reader.outputs.get("Out").value;
  };
  const [hit, entity, distance, normal] =
    [await spawnReader("rd_hit"), await spawnReader("rd_entity"), await spawnReader("rd_distance"), await spawnReader("rd_hitnorm")];
  wait(0.2);
  assert.ok(out().Entity === wall && entity() === wall);
  assert.equal(hit(), 1);
  assert.deepEqual(normal(), makeVec(-1, 0, 0));
  assert.ok(distance() > 300 && distance() < 500, `${distance()}`);
});

test("another gate keeps the wires that still fit", async () => {
  const { world, gate, set, out } = await createGateCircuit("+");
  await set({ A: 6, B: 3, C: 1 });
  const target = await world.spawnEntity("gmod_wire_gate", { config: { action: "negate" } });
  world.connect(gate.id, "Out", target.id, "A");
  assert.equal(out(), 10);

  gate.setAction("/");
  assert.equal(out(), 2);
  assert.equal(target.outputs.get("Out").value, -2);
  const getPorts = () => [...world.wires.values()].map(({ fromId, toPort }) => (fromId === gate.id ? "Out" : toPort)).sort();
  assert.deepEqual(getPorts(), ["A", "B", "Out"]);

  gate.setAction("vector_divide"); // A is a vector now, and so is Out
  assert.deepEqual(getPorts(), ["B"]);
  assert.ok(target.outputs.get("Out").value === 0);

  gate.setAction("no_such_gate");
  assert.equal(gate.config.action, "vector_divide");
});

test("a blueprint keeps the gate, and one that is not known here says so", async () => {
  const { world, set } = await createGateCircuit("max");
  await set({ A: 6, B: 3 });
  const blueprint = JSON.parse(JSON.stringify(exportBlueprint(world)));
  blueprint.entities.push({ id: "gmod_wire_gate_99", className: "gmod_wire_gate", config: { action: "entity_nothing" } });

  const { world: copy } = createTestCircuit();
  await importBlueprint(copy, blueprint);
  const [gate, unknown] = [...copy.entities.values()].filter(({ className }) => className === "gmod_wire_gate");
  assert.equal(gate.config.action, "max");
  assert.equal(copy.wires.size, 2);
  assert.equal(unknown.gate, null);
  assert.deepEqual([unknown.inputs.size, unknown.outputs.size], [0, 0]);
  assert.equal(unknown.renderCardPreview().children[0].text, "Invalid gate!");
  assert.equal(unknown.getDupeSpawnData().config.action, "entity_nothing");
});

test("the search finds the best gates first", () => {
  const find = (text) => findGates(text).map(({ group, name }) => `${group}: ${name}`);
  assert.equal(findGates("add")[0], getGate("+"));
  assert.equal(findGates("!=")[0], getGate("!="));
  assert.deepEqual(find("or").slice(0, 2), ["Logic: Or (Any)", "Bitwise: Or"]);
  assert.equal(find("vector add")[0], "Vector: Addition");
  assert.deepEqual(find("no such gate"), []);
});

test("gates for units know that a unit of the game is 0.75 of an inch", async () => {
  const near = (value, expected) => assert.ok(Math.abs(value - expected) < 1e-9, `${value} instead of ${expected}`);
  near(await calculate("unit_tounit", { Value: 100, Unit: "m" }), 1.905);
  near(await calculate("unit_tounit", { Value: 2, Unit: "g" }), 2000);
  near(await calculate("unit_fromunit", { Value: 1.905, Unit: "m" }), 100);
  near(await calculate("unit_convertunit", { From: "ft", To: "in" }), 12);
  assert.equal(await calculate("unit_tounit", { Value: 1, Unit: "apples" }), 0);
});
