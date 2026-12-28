import test from "node:test";
import assert from "node:assert/strict";
import { importBlueprint, exportBlueprint, exportBlueprintNode } from "../../js/circuit/blueprint.js";
import { preprocess } from "../../js/expression2/base/preprocessor.js";
import { encodeValue, decodeValue } from "../../js/expression2/chip/dupe.js";
import { Angle } from "../../js/world/angle.js";
import { Entity } from "../../js/world/entities.js";
import { createE2Table } from "../../js/wire/types.js";
import { createTestCircuit } from "./test_circuit.mjs";

// JSON round trip, like saving the blueprint to a file and loading it back.
function roundTrip(world) {
  return JSON.parse(JSON.stringify(exportBlueprint(world)));
}

test("DHDD saves its memory in dupeInfo and restores it", async () => {
  const src = createTestCircuit();
  const hdd = await src.world.spawnEntity("gmod_wire_dhdd");
  hdd.writeCell(0, 42);
  hdd.writeCell(7, -3.5);
  hdd.think(0, src.world);

  const record = exportBlueprintNode(src.world.nodes.get(hdd.id));
  assert.deepEqual(record.dupeInfo.DHDD.Memory, { 0: 42, 7: -3.5 });
  assert.equal(record.dupeInfo.DHDD.AllowWrite, true);
  assert.equal(record.dupeInfo.ROM, false);

  const data = roundTrip(src.world);
  const dst = createTestCircuit();
  const { errors, idMap } = await importBlueprint(dst.world, data);
  assert.deepEqual(errors, []);

  const copy = dst.world.entities.get(idMap.get(hdd.id));
  assert.equal(copy.readCell(0), 42);
  assert.equal(copy.readCell(7), -3.5);
  assert.equal(copy.outputs.get("Size").value, 8);
});

test("the output Memory of a DHDD is an array as in the game, and chips read single cells by its wirelink", async () => {
  const { world } = createTestCircuit();
  const hdd = await world.spawnEntity("gmod_wire_dhdd");
  hdd.writeCell(0, 5);
  hdd.writeCell(3, 7);
  const { type, value } = hdd.outputs.get("Memory");
  assert.deepEqual([type, value[0], value[2], value[3]], ["r", 5, undefined, 7]);
  hdd.writeCell(3, 0);
  assert.equal(value[3], undefined, "the list changes with the memory");
  assert.equal(hdd.hasSpecialOutput("Wirelink"), false);

  const code = "@inputs Bank1:wirelink Cells:array\n@outputs Cell\nCell = Bank1[0]";
  const blueprint = {
    entities: [{ id: "hdd", className: "gmod_wire_dhdd", config: { wirelinkOutput: true }, dupeInfo: { DHDD: { Memory: { 0: 5 } } } }, { id: "chip", className: "gmod_wire_expression2", code }],
    wires: [{ fromId: "hdd", fromPort: "Wirelink", toId: "chip", toPort: "Bank1" }, { fromId: "hdd", fromPort: "Memory", toId: "chip", toPort: "Cells" }]
  };
  const { idMap } = await importBlueprint(world, blueprint), chip = world.entities.get(idMap.get("chip"));
  assert.deepEqual(["Bank1", "Cells"].map((port) => world.getInputWire(chip.id, port).fromPort), ["Wirelink", "Memory"]);
  assert.equal(chip.outputs.get("Cell").value, 5);
});

test("socket saves its plug in dupeInfo and re-links it on import", async () => {
  const src = createTestCircuit();
  const socket = await src.world.spawnEntity("gmod_wire_socket", { node: { position: { x: 10, y: 20 } } });
  const plug = await src.world.spawnEntity("gmod_wire_plug", { node: { position: { x: 500, y: 600 } } });
  src.world.linkPlug(socket.id, plug.id);

  const data = roundTrip(src.world);
  const socketRecord = data.entities.find((e) => e.id === socket.id);
  assert.deepEqual(socketRecord.dupeInfo, { Socket: { Plug: plug.id } });
  assert.equal(data.entities.find((e) => e.id === plug.id).dupeInfo, undefined);

  const dst = createTestCircuit();
  const { errors, idMap } = await importBlueprint(dst.world, data);
  assert.deepEqual(errors, []);
  const newSocket = dst.world.entities.get(idMap.get(socket.id));
  const newPlug = dst.world.entities.get(idMap.get(plug.id));
  assert.equal(newSocket.linkedPlugId, newPlug.id);
  assert.equal(newPlug.linkedSocketId, newSocket.id);
  assert.deepEqual(dst.world.nodes.get(newPlug.id).position, { x: 500, y: 600 });
});

test("dupeInfo links resolve only to entities of the same paste", async () => {
  const { world } = createTestCircuit();
  const existingPlug = await world.spawnEntity("gmod_wire_plug");
  const { errors, idMap } = await importBlueprint(world, {
    entities: [
      { id: "s", className: "gmod_wire_socket", config: {}, dupeInfo: { Socket: { Plug: existingPlug.id } } }
    ]
  }, { clearExisting: false });
  assert.deepEqual(errors, []);
  assert.equal(world.entities.get(idMap.get("s")).linkedPlugId, null);
  assert.equal(existingPlug.linkedSocketId, null);
});

test("E2 keeps code and include files outside config and compiles with the saved files", async () => {
  const code = '@name Dupe\n@outputs Out\n#include "lib/util"\nOut = getValue()\n';
  const getLibFile = (value) => `@name Util\n@persist Counter\nfunction number getValue() { return ${value} }\n`;
  const libFile = getLibFile(5);
  const { world } = createTestCircuit({ "lib/util.txt": getLibFile(6) });
  const { errors, idMap } = await importBlueprint(world, {
    entities: [{
      id: "chip",
      className: "gmod_wire_expression2",
      config: { wirelinkOutput: true },
      code,
      includeFiles: { "lib/util": libFile }
    }]
  });
  assert.deepEqual(errors, []);

  const chip = world.entities.get(idMap.get("chip"));
  assert.equal(chip.code, code);
  assert.equal(chip.outputs.get("Out").value, 5);
  assert.ok(chip.outputs.has("Wirelink"));

  const record = exportBlueprintNode(world.nodes.get(chip.id));
  assert.equal(record.code, code);
  assert.equal(record.config.code, undefined);
  assert.equal(record.config.wirelinkOutput, true);
  assert.deepEqual(record.includeFiles, { "lib/util.txt": libFile });
  assert.equal(record.dupeInfo, undefined);

  // A new upload from the editor reads the include files again.
  chip.markFreshUpload();
  await chip.compile(world);
  assert.equal(chip.chip.vars.Out, 6);
  assert.deepEqual([...chip.includeFiles], [["lib/util.txt", getLibFile(6)]]);
});

test("preprocessor returns the raw include files with their directives", async () => {
  const lib = "@name Lib\n@persist Counter:number\nfunction number libFn() { return 1 }\n";
  const prep = await preprocess('@name Main\n#include "lib"\n', { loadInclude: async () => lib });
  assert.equal(prep.includeFiles["lib.txt"], lib);
  assert.ok(!prep.includeSources["lib.txt"].includes("@persist"));
});

const FLAGS_CODE = [
  "@name Flags",
  "@outputs F D DF",
  "@persist Runs",
  "Runs++",
  "if (first()) { F = Runs }",
  "if (duped()) { D = Runs }",
  "if (dupefinished()) { DF = Runs }"
].join("\n");

test("pasted chip skips first(), runs with duped() and then dupefinished()", async () => {
  const { world } = createTestCircuit();
  const { errors, idMap } = await importBlueprint(world, {
    entities: [{ id: "chip", className: "gmod_wire_expression2", config: {}, code: FLAGS_CODE }]
  });
  assert.deepEqual(errors, []);

  const chip = world.entities.get(idMap.get("chip"));
  assert.equal(chip.outputs.get("F").value, 0);
  assert.equal(chip.outputs.get("D").value, 1);
  assert.equal(chip.outputs.get("DF").value, 2);
});

test("persist variables and outputs are saved and restored before the duped() pass", async () => {
  const src = createTestCircuit();
  const chip = await src.world.spawnEntity("gmod_wire_expression2", {
    config: {
      code: [
        "@name Vars",
        "@inputs In",
        "@outputs Out Name:string",
        "@persist N Ang:angle Pos:vector T:table R:array E:entity",
        "if (first()) {",
        "  N = 7  Out = 3  Name = \"chip\"",
        "  Ang = ang(1, 2, 3)  Pos = vec(4, 5, 6)",
        "  T = table(\"k\" = 9)  R = array(1, \"two\")",
        "  E = entity()",
        "}",
        "if (duped()) { Out = N + 1 }"
      ].join("\n")
    }
  });
  assert.equal(chip.lastError, "");

  const data = roundTrip(src.world);
  const vars = data.entities[0].vars;
  assert.equal(vars.N, 7);
  assert.equal(vars.Out, 3);
  assert.equal(vars.Name, "chip");
  assert.deepEqual(vars.Pos, { __type: "vector", x: 4, y: 5, z: 6 });
  assert.equal(vars.In, undefined, "inputs come from wires");
  assert.equal(vars.E, undefined, "entities are not saved");

  const dst = createTestCircuit();
  const { errors, idMap } = await importBlueprint(dst.world, data);
  assert.deepEqual(errors, []);
  const copy = dst.world.entities.get(idMap.get(chip.id));
  const env = copy.chip.vars;
  assert.equal(copy.outputs.get("Out").value, 8);
  assert.equal(copy.outputs.get("Name").value, "chip");
  assert.ok(env.Ang instanceof Angle);
  assert.deepEqual([env.Ang.p, env.Ang.y, env.Ang.r], [1, 2, 3]);
  assert.deepEqual(env.Pos, { __type: "vector", x: 4, y: 5, z: 6 });
  assert.equal(env.T.s.k, 9);
  assert.equal(env.T.size, 1);
  assert.deepEqual(env.R, src.world.entities.get(chip.id).chip.vars.R);
  assert.equal(env.R[1], 1);
  assert.equal(env.R[2], "two");
});

test("dupe var codec keeps special numbers, angles and tables; drops entities", () => {
  const table = createE2Table();
  table.n[1] = Infinity;
  table.ntypes[1] = "n";
  table.s.ent = new Entity({ entIndex: 5 });
  table.stypes.ent = "e";
  table.s.context = table;
  table.stypes.context = "t";
  table.size = 3;

  const encoded = JSON.parse(JSON.stringify(encodeValue(table)));
  const decoded = decodeValue(encoded);
  assert.equal(decoded.n[1], Infinity);
  assert.equal(decoded.s.ent, undefined);
  assert.equal(decoded.s.context, undefined, "cycles are dropped");
  assert.equal(decoded.size, 1);
  assert.ok(decodeValue(encodeValue(new Angle(1, 2, 3))) instanceof Angle);
  assert.ok(Number.isNaN(decodeValue(JSON.parse(JSON.stringify(encodeValue(NaN))))));
});

test("E2 compile errors are reported per entity", async () => {
  const { world } = createTestCircuit();
  const { errors, idMap } = await importBlueprint(world, {
    entities: [{ id: "chip", className: "gmod_wire_expression2", config: {}, code: "@name X\nnothing()\n" }]
  });
  const chip = world.entities.get(idMap.get("chip"));
  assert.match(chip.lastError, /nothing/);
  assert.deepEqual(errors, [{ entityId: chip.id, error: chip.lastError }]);
});

test("a pasted chip gets ~Input for its wires and empty containers without saved variables", async () => {
  const { world } = createTestCircuit();
  const code = [
    "@name Pasted",
    "@inputs Text:string Free",
    "@outputs Count Inputs",
    "@persist List:table Log:array",
    "if (~Text) { List[Text,number] = 1, Log:pushString(Text), Count = List:count() + Log:count() }",
    "if (~Free) { Count = -1 }",
    "Inputs += inputClk()"
  ].join("\n");
  const { errors, idMap } = await importBlueprint(world, {
    entities: [
      { id: "chip", className: "gmod_wire_expression2", config: {}, code },
      {
        id: "value",
        className: "gmod_wire_value",
        config: { values: [{ name: "Name", type: "s", value: "BDXL" }] }
      }
    ],
    wires: [{ fromId: "value", fromPort: "Name", toId: "chip", toPort: "Text" }]
  });
  assert.deepEqual(errors, []);
  const chip = world.entities.get(idMap.get("chip"));
  assert.equal(chip.chip.vars.List.s.BDXL, 1);
  assert.equal(chip.outputs.get("Count").value, 2);
  assert.equal(chip.outputs.get("Inputs").value, 1, "only wired inputs are triggered");
});

test("a saved camera stays in the limits of the zoom", async () => {
  for (const [saved, shown] of [[0.001, 0.05], [0.5, 0.5], [50, 4], [-1, 1]]) {
    const { world } = createTestCircuit();
    const { camera } = await importBlueprint(world, { camera: { x: 1, y: 2, k: saved }, entities: [] });
    assert.deepEqual(camera, { x: 1, y: 2, k: shown });
  }
  const seen = { x: -5, y: 0, width: 800, height: 600 };
  for (const [saved, shown] of [[seen, { seen }], [{ ...seen, width: 0 }, {}], [{ x: 1 }, {}], ["all", {}], [null, {}]]) {
    const { world } = createTestCircuit();
    const { camera } = await importBlueprint(world, { camera: { x: 1, y: 2, k: 1, seen: saved }, entities: [] });
    assert.deepEqual(camera, { x: 1, y: 2, k: 1, ...shown });
  }
});
