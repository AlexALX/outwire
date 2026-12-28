import test from "node:test";
import assert from "node:assert/strict";
import { exportBlueprint, importBlueprint } from "../../js/circuit/blueprint.js";
import { createDefaultValue } from "../../js/wire/types.js";
import { parseWireValue } from "../../js/entities/gmod_wire_value.js";
import { Angle } from "../../js/world/angle.js";
import { makeVec, makeVec2, makeVec4 } from "../../js/world/vector.js";
import { createTestCircuit } from "./test_circuit.mjs";

const VALUES = [
  { name: "V", type: "v", value: "1, 2, 3" },
  { name: "A", type: "a", value: "10,20,30" },
  { name: "V2", type: "xv2", value: "4,5" },
  { name: "V4", type: "xv4", value: "6,7,8,9" }
];

test("inputs without a wire have empty values of their types", async () => {
  const { spawnChip } = createTestCircuit();
  const chip = await spawnChip(`@inputs R:array T:table A:angle V:vector V2:vector2 V4:vector4 C:complex M:matrix E:entity
@outputs Text:string
R[1, number] = 5
T["a", number] = 6
A = A + ang(1, 2, 3)
C = C + 1
Text = R:count() + " " + T:count() + " " + A:toString() + " " + V:toString() + " " + V2:toString() + " " + V4:toString()
Text += " " + C:toString() + " " + trace(M + identity()) + " " + E:isValid()`);
  assert.equal(chip.lastError, "");
  assert.equal(chip.outputs.get("Text").value, "1 1 ang(1,2,3) vec(0,0,0) [0,0] [0,0,0,0] 1 3 0");
  assert.deepEqual(chip.inputs.get("R").value, []); // the chip has a copy
});

test("an input gets an empty value when its wire is removed", async () => {
  const { world, spawnChip } = createTestCircuit();
  const source = await spawnChip("@outputs R:array A:angle\nR = array(1, 2, 3)\nA = ang(1, 2, 3)");
  const chip = await spawnChip('@inputs R:array A:angle\n@outputs Text:string\nText = R:count() + " " + A:toString()');
  const wires = ["R", "A"].map((name) => world.connect(source.id, name, chip.id, name));
  assert.equal(chip.outputs.get("Text").value, "3 ang(1,2,3)");
  for (const { id } of wires) world.disconnect(id);
  assert.equal(chip.outputs.get("Text").value, "0 ang(0,0,0)");
});

test("values of a Constant Value can be kept in arrays and tables", async () => {
  const { world, spawnChip } = createTestCircuit();
  const source = await world.spawnEntity("gmod_wire_value", { config: { values: VALUES } });
  const chip = await spawnChip(`@inputs V:vector A:angle V2:vector2 V4:vector4
@outputs Text:string
local R = array(V, A, V2, V4)
local T = table("v" = V, "a" = A, "v2" = V2, "v4" = V4)
Text = R[1, vector]:toString() + R[2, angle]:toString() + R[3, vector2]:toString() + R[4, vector4]:toString()
Text += T["v", vector]:toString() + T["a", angle]:toString() + T["v2", vector2]:toString() + T["v4", vector4]:toString()`);
  for (const { name } of VALUES) world.connect(source.id, name, chip.id, name);
  assert.equal(chip.lastError, "");
  const text = "vec(1,2,3)ang(10,20,30)[4,5][6,7,8,9]";
  assert.equal(chip.outputs.get("Text").value, text + text);
});

test("ports of components have the types of E2", async () => {
  const { registry, world, spawnChip } = createTestCircuit();
  const source = await world.spawnEntity("gmod_wire_value", { config: { values: VALUES } });
  const plug = await world.spawnEntity("gmod_wire_plug", { config: { arrayInput: true } });
  const socket = await world.spawnEntity("gmod_wire_socket", { config: { arrayInput: true } });
  const sender = await spawnChip("@outputs R:array\nR = array(7, 8)");
  const chip = await spawnChip("@inputs R:array A:angle\n@outputs Sum Yaw\nSum = R:sum()\nYaw = A:yaw()");
  world.linkPlug(socket.id, plug.id);

  // The circuit refuses wires between different types here
  const { circuit } = registry.world.entities;
  assert.equal(circuit.createWire(chip, "A", source, "A"), true);
  assert.equal(circuit.createWire(plug, "In", sender, "R"), true);
  assert.equal(circuit.createWire(chip, "R", socket, "Out"), true);
  assert.equal(circuit.createWire(chip, "R", source, "V"), false);
  assert.deepEqual([chip.outputs.get("Yaw").value, chip.outputs.get("Sum").value], [20, 15]);
});

test("texts become values of their types", () => {
  const cases = [
    ["n", " 12.5 ", 12.5], ["n", "", null], ["n", "1,2", null],
    ["s", "a\\nb", "a\nb"],
    ["v", "1, 2,3", makeVec(1, 2, 3)], ["v", "1,2", null], ["v", "1,,3", null], ["v", "1,2,x", null],
    ["xv2", "1,2", makeVec2(1, 2)], ["xv4", "1,2,3,4", makeVec4(1, 2, 3, 4)],
    ["a", "1,2,3", new Angle(1, 2, 3)], ["angle", "1,2,3", new Angle(1, 2, 3)]
  ];
  for (const [type, text, value] of cases) {
    const expected = value === null ? { ok: false, value: createDefaultValue(type) } : { ok: true, value };
    assert.deepEqual(parseWireValue(text, type), expected, `${type} "${text}"`);
  }
});

