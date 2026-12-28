// Saved circuits and parts: their lists, files with them, chips that are saved without their code, and a part that goes into a circuit.
import test from "node:test";
import assert from "node:assert/strict";
import { exportBlueprint, importBlueprint, readBlueprint } from "../../js/circuit/blueprint.js";
import { countChips, linkCodes, loadLinkedCodes } from "../../js/circuit/code_links.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { createZip, readZip } from "../../js/libs/zip.js";
import { listBlueprints, loadBlueprints, packBlueprints, readBlueprintFile } from "../../js/ui/nodes/blueprints/blueprint_archive.js";
import { SavedBlueprints } from "../../js/ui/nodes/blueprints/saved_blueprints.js";
import { copyNodes, moveCopy, toCopy } from "../../js/ui/nodes/node_clipboard.js";
import { describeLoaded } from "../../js/ui/nodes/saved_lists.js";
import { createTestCircuit } from "./test_circuit.mjs";

/** The database of a browser. */
function createStore() {
  const tables = { circuits: new Map(), parts: new Map() };
  return {
    error: null,
    getAll: async (kind) => [...tables[kind].values()].map(({ entry }) => entry),
    getData: async (kind, name) => tables[kind].get(name)?.bytes ?? null,
    async put(kind, entry, bytes) {
      if (this.error) throw this.error;
      tables[kind].set(entry.name, structuredClone({ entry, bytes }));
    },
    remove: async (kind, name) => { tables[kind].delete(name); },
    async rename(kind, name, newName) {
      const { entry, bytes } = tables[kind].get(name);
      tables[kind].set(newName, { entry: { ...entry, name: newName }, bytes });
      tables[kind].delete(name);
    },
    watch() {}
  };
}

async function createLibrary() {
  const store = createStore(), library = new SavedBlueprints(store);
  await library.load();
  return { store, library };
}

const LAMP = { entities: [{ id: "gmod_wire_button_1", className: "gmod_wire_button", node: { position: { x: 10, y: 20 } } }], wires: [] };
const getNames = (library, kind) => library.get(kind).map(({ name }) => name);
const toFile = (name, content) => new File([typeof content === "string" || content instanceof Uint8Array ? content : JSON.stringify(content)], name);
const OPTIONS = { kind: "circuits", entityClasses: ENTITY_CLASSES };

test("a saved blueprint comes back with the name that it has in its list", async () => {
  const { library } = await createLibrary();
  await library.save("parts", "Lamp", { info: { author: "Me" }, ...LAMP });
  const [entry] = library.get("parts");
  assert.equal(entry.nodes, 1);
  assert.equal(entry.links, 0);
  assert.deepEqual(library.get("circuits"), []);
  assert.deepEqual(await library.open("parts", "Lamp"), { info: { author: "Me", name: "Lamp" }, ...LAMP });

  await library.rename("parts", "Lamp", "Switch");
  assert.deepEqual((await library.open("parts", "Switch")).info, { author: "Me", name: "Switch" });
  await assert.rejects(library.open("parts", "Lamp"), /not saved any more/);
  await library.remove("parts", "Switch");
  assert.deepEqual(library.get("parts"), []);
});

test("what is no blueprint is not taken", () => {
  for (const text of ["", "[]", "null", "{}", '{"type":"e2_js CD drives","drives":[]}', '{"entities":[null]}']) {
    assert.throws(() => readBlueprint(text), /not a blueprint|no circuit/, text);
  }
});

test("all circuits and parts go into files and come back into the same lists", async () => {
  const { library } = await createLibrary();
  await library.save("circuits", "My PC", LAMP);
  await library.save("circuits", "my pc", { ...LAMP, boards: [{ id: "board_1", name: "Case" }] });
  await library.save("parts", "GPU", LAMP);
  const [circuits, parts] = [await packBlueprints(library, "circuits"), await packBlueprints(library, "parts")];
  assert.deepEqual(readZip(circuits).map(({ path }) => path).sort(), ["circuits/My_PC_2.json", "circuits/my_pc.json"]);

  const { library: other } = await createLibrary();
  const files = [...await listBlueprints(toFile("a.zip", circuits)), ...await listBlueprints(toFile("b.zip", parts))];
  const result = await loadBlueprints(other, files, OPTIONS);
  assert.equal(describeLoaded(result), "2 circuits and 1 part loaded.");
  assert.deepEqual(getNames(other, "circuits").sort(), ["My PC", "my pc"]);
  assert.deepEqual(getNames(other, "parts"), ["GPU"]);
  // The same ones again
  assert.equal((await loadBlueprints(other, files, OPTIONS)).same, 3);
});

test("folders in the names are folders in the .zip too, and come back", async () => {
  const { library } = await createLibrary();
  const names = ["Boost", "Power/Boost", "Power/circuits/What?/???"];
  for (const name of names) await library.save("parts", name, LAMP);
  const packed = await packBlueprints(library, "parts");
  assert.deepEqual(readZip(packed).map(({ path }) => path).sort(),
    ["parts/Boost.json", "parts/Power/Boost.json", "parts/Power/circuits/What/blueprint.json"]);

  await library.save("parts", "Power 2/Boost", LAMP);
  const folder = await packBlueprints(library, "parts", "Power/");
  assert.deepEqual(readZip(folder).map(({ path }) => path).sort(), ["parts/Power/Boost.json", "parts/Power/circuits/What/blueprint.json"]);
  const { library: another } = await createLibrary();
  await loadBlueprints(another, await listBlueprints(toFile("b.zip", await packBlueprints(library, "parts", "Power/circuits/"))), OPTIONS);
  assert.deepEqual(getNames(another, "parts"), names.slice(2), "the only one of a folder comes back into it too");

  const { library: other } = await createLibrary();
  await loadBlueprints(other, await listBlueprints(toFile("a.zip", packed)), OPTIONS);
  assert.deepEqual(getNames(other, "parts").sort(), names);
  assert.deepEqual(getNames(other, "circuits"), []);

  const odd = await listBlueprints(toFile("x.json", { ...LAMP, info: { name: " ../Power // Lamp " } }));
  assert.equal((await readBlueprintFile(odd[0], ENTITY_CLASSES)).name, "Power/Lamp");
});

test("a file does not replace what is saved, and a bad one does not stop the others", async () => {
  const { library, store } = await createLibrary();
  await library.save("circuits", "Lamp", LAMP);
  const second = { ...LAMP, info: { name: "Lamp", version: "2" } };
  const files = [toFile("bad.json", "{"), toFile("lamp.json", second), toFile("no name.json", LAMP)];
  const listed = (await Promise.all(files.map(listBlueprints))).flat();
  const result = await loadBlueprints(library, listed, OPTIONS);
  assert.deepEqual(result.renamed, ["Lamp 2"]);
  assert.deepEqual(result.problems, ["bad.json: This is not a blueprint"]);
  assert.deepEqual(getNames(library, "circuits"), ["Lamp", "Lamp 2", "no name"]);
  // "Lamp 2" is known as that one
  assert.equal((await loadBlueprints(library, listed.slice(1), OPTIONS)).same, 2);

  store.error = Object.assign(new Error("full"), { name: "QuotaExceededError" });
  const full = await loadBlueprints(library, await listBlueprints(toFile("x.json", { ...LAMP, info: { name: "X" } })), OPTIONS);
  assert.match(full.problems[0], /no more room/);
});

test("the only blueprint in a .zip is called like the file", async () => {
  const [file, ...others] = await listBlueprints(toFile("nice name.zip", await createZip([{ path: "old.json", content: JSON.stringify(LAMP) }])));
  assert.equal(others.length, 0);
  assert.equal((await readBlueprintFile(file, ENTITY_CLASSES)).name, "nice name");
  await assert.rejects(listBlueprints(toFile("x.zip", await createZip([{ path: "a.txt", content: "" }]))), /no blueprints/);
});

test("chips with a known file can be saved without their code and get the newest one of it", async () => {
  const { world } = createTestCircuit();
  const spawn = (name, codeFile) => world.spawnEntity("gmod_wire_expression2", {
    config: { code: `@name ${name}\n@outputs Out\n@persist Seen\nSeen = 5\nOut = 1`, ...(codeFile ? { codeFile } : {}) }
  });
  await spawn("Known", { path: "a.txt", isEdited: false });
  await spawn("Edited", { path: "a.txt", isEdited: true });
  await spawn("Gone", { path: "gone.txt", isEdited: false });
  await spawn("Without a file");
  const full = exportBlueprint(world);
  const linked = linkCodes(full, (path) => path === "a.txt");
  assert.deepEqual(countChips(linked), { chips: 4, links: 1 });
  assert.deepEqual(Object.keys(linked.entities[0]).filter((key) => ["code", "vars", "includeFiles"].includes(key)), []);
  assert.equal(countChips(full).links, 0); // it is not changed

  const { blueprint, missing } = await loadLinkedCodes(readBlueprint(JSON.stringify(linked)), async () => "@name Known\n@outputs Out\nOut = 2");
  assert.deepEqual(missing, []);
  const other = createTestCircuit().world;
  assert.deepEqual((await importBlueprint(other, blueprint)).errors, []);
  assert.deepEqual([...other.entities.values()].map(({ outputs }) => outputs.get("Out").value), [2, 1, 1, 1]);

  const lost = await loadLinkedCodes(readBlueprint(linked), async () => null);
  assert.deepEqual(lost.missing, ["a.txt"]);
  assert.deepEqual((await importBlueprint(createTestCircuit().world, lost.blueprint)).errors, []);
});

test("a part goes into a circuit without touching what is there", async () => {
  const { world } = createTestCircuit();
  const spawn = (className, x) => world.spawnEntity(className, { node: { position: { x, y: 0 } } });
  const [button, plug, socket] = [await spawn("gmod_wire_button", 0), await spawn("gmod_wire_plug", 300), await spawn("gmod_wire_socket", 600)];
  world.connect(button.id, "Out", plug.id, "A");
  world.linkPlug(socket.id, plug.id);
  const part = copyNodes(world, [plug], (id) => ({ ...world.nodes.get(id).position, width: 200, height: 100 }));
  // A file can also have wires that lead nowhere, and here is something with these ids
  const file = { ...part, camera: { x: 1, y: 2, k: 3 }, wires: [{ fromId: button.id, fromPort: "Out", toId: plug.id, toPort: "B" }],
    plugLinks: [{ socketId: socket.id, plugId: plug.id }] };

  const copy = toCopy(readBlueprint(file));
  assert.equal("camera" in copy, false); // the user stays where they are
  assert.deepEqual([copy.box.x, copy.box.y], [300, 0]);
  const { errors, idMap } = await importBlueprint(world, moveCopy(copy, { x: 1000, y: 500 }), { clearExisting: false });
  assert.deepEqual(errors, []);
  const added = world.nodes.get(idMap.get(plug.id));
  assert.deepEqual(added.position, { x: 1000, y: 500 });
  assert.equal(world.wires.size, 1);
  assert.equal(world.plugLinks.size, 1);
  assert.equal(socket.linkedPlugId, plug.id);
});
