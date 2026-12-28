import test from "node:test";
import assert from "node:assert/strict";
import { importBlueprint, exportBlueprint } from "../../js/circuit/blueprint.js";
import {
  blueprintFileName,
  withBlueprintExtension,
  stripBlueprintExtension,
  normalizeBlueprintInfo,
  stringifyBlueprint,
  encodeBlueprintFile,
  decodeBlueprintFile,
  measureBlueprintFile
} from "../../js/circuit/blueprint_file.js";
import { createZip, isZip, readZip } from "../../js/libs/zip.js";
import { createTestCircuit } from "./test_circuit.mjs";

test("file name is built from name and version, else from the fallback", () => {
  assert.equal(blueprintFileName({ name: "ALX PC", version: "1.2" }), "ALX_PC_v1.2.json");
  assert.equal(blueprintFileName({ name: "ALX PC", version: "v2" }, { compress: true }), "ALX_PC_v2.zip");
  assert.equal(blueprintFileName({ name: 'a/b:c*"d' }), "bcd.json");
  assert.equal(blueprintFileName({}, { fallback: "bios_hdd.zip" }), "bios_hdd.json");
  assert.equal(blueprintFileName({}), "circuit_world.json");
  assert.equal(withBlueprintExtension("my world.json", { compress: true }), "my_world.zip");
  for (const name of ["x.json", "x.zip", "x.json.zip"]) assert.equal(stripBlueprintExtension(name), "x", name);
});

test("info keeps only non-empty trimmed fields", () => {
  assert.deepEqual(normalizeBlueprintInfo({ name: " PC ", author: "", version: 3, extra: "x" }), {
    name: "PC",
    version: "3"
  });
  assert.deepEqual(normalizeBlueprintInfo(null), {});
});

test("stringified blueprint parses back and keeps deep values on one line", () => {
  const data = {
    info: { name: "N" },
    entities: [{ id: "e", config: { color: { r: 1, g: 2 } }, vars: { T: { a: [1, 2, { b: 3 }] } } }],
    wires: []
  };
  const text = stringifyBlueprint(data);
  assert.deepEqual(JSON.parse(text), data);
  assert.ok(text.includes('"T": {"a":[1,2,{"b":3}]}'), text);
  assert.ok(text.includes('"color": {"r":1,"g":2}'), text);
  assert.ok(text.includes('\n  "entities": [\n    {\n      "id": "e",'), text);
});

test("compressed file round-trips and plain JSON is still read", async () => {
  const data = { info: { name: "Zip" }, entities: [], wires: [] };
  const zipped = await encodeBlueprintFile(data, { compress: true, fileName: "My PC.zip" });
  assert.deepEqual(readZip(zipped).map(({ path }) => path), ["My_PC.json"]);
  assert.deepEqual(JSON.parse(await decodeBlueprintFile(zipped)), data);
  assert.deepEqual(JSON.parse(await decodeBlueprintFile(new Blob([zipped]))), data);

  const plain = await encodeBlueprintFile(data);
  const nameSize = 2 * ("circuit_world".length - "My_PC".length); // the name of the file is twice in a zip file
  assert.deepEqual(await measureBlueprintFile(data), { json: plain.length, zip: zipped.length + nameSize });
  assert.ok(!isZip(plain));
  assert.deepEqual(JSON.parse(await decodeBlueprintFile(plain)), data);
});

test("a zip file that another program has made of a blueprint is read, one without a blueprint is not", async () => {
  const zip = await createZip([{ path: "folder/pc.json", content: "{}" }, { path: "__MACOSX/folder/._pc.json", content: "x" }, { path: "readme.txt", content: "x" }]);
  assert.equal(await decodeBlueprintFile(zip), "{}");
  await assert.rejects(decodeBlueprintFile(await createZip([{ path: "code.txt", content: "" }])), /no \.json files/);
});

test("export stores info, can skip E2 variables, import returns info", async () => {
  const src = createTestCircuit();
  await src.world.spawnEntity("gmod_wire_expression2", {
    config: { code: "@name C\n@persist N\n@outputs Out\nN = 5\nOut = 2\n" }
  });

  const withVars = exportBlueprint(src.world, { info: { name: "Board", author: " me ", version: "" } });
  assert.deepEqual(withVars.info, { name: "Board", author: "me" });
  assert.equal(Object.keys(withVars)[0], "info");
  assert.equal(withVars.entities[0].vars.N, 5);

  const noVars = exportBlueprint(src.world, { saveE2Vars: false });
  assert.equal(noVars.info, undefined);
  assert.equal(noVars.entities[0].vars, undefined);

  const dst = createTestCircuit();
  const text = await decodeBlueprintFile(await encodeBlueprintFile(withVars, { compress: true }));
  const { errors, info } = await importBlueprint(dst.world, text);
  assert.deepEqual(errors, []);
  assert.deepEqual(info, { name: "Board", author: "me" });
});
