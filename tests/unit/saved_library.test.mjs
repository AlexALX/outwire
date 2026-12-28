// What the user saves in the windows of discs and drives: lists, copies of discs with their data, and what was in localStorage before.
import test from "node:test";
import assert from "node:assert/strict";
import { ALX_DRIVES } from "../../js/libs/alx_pc/drives.js";
import { readDiscs, writeDisc } from "../../js/circuit/disc_files.js";
import { createAlxImage } from "../../js/libs/alx_pc/disc.js";
import { DISC_DEFAULTS, DISC_MODELS, getDiscGeometry, getReachableSectors } from "../../js/libs/cd/disc.js";
import { createZip, readZip } from "../../js/libs/zip.js";
import { packSaved, loadDiscFiles } from "../../js/ui/nodes/cd/disc_archive.js";
import { loadDriveFiles, normalizeDrive, packDrives } from "../../js/ui/nodes/cd/drive_file.js";
import { SavedLibrary } from "../../js/ui/nodes/cd/saved_library.js";
import { describeLoaded, describeSaveError, getArchiveName } from "../../js/ui/nodes/saved_lists.js";

const settle = () => new Promise((resolve) => setImmediate(resolve));

/** The database of a browser, pages that share it hear of each other. */
function createDatabase() {
  const lists = { drives: new Map(), templates: new Map(), discs: new Map() }, data = new Map(), listeners = [];
  const database = { lists, data, error: null, openPage };
  function openPage() {
    let own = null;
    const change = async (kind, action) => {
      await settle(); // the database has to be opened first
      if (database.error) throw database.error;
      action();
      for (const listener of listeners) if (listener !== own) listener(kind);
    };
    return {
      getAll: async (kind) => {
        if (database.error) throw database.error;
        return [...lists[kind].values()];
      },
      put: (kind, entry) => change(kind, () => lists[kind].set(entry.name, structuredClone(entry))),
      remove: (kind, name) => change(kind, () => lists[kind].delete(name)),
      rename: (kind, name, newName) => change(kind, () => {
        for (const table of kind === "discs" ? [lists.discs, data] : [lists[kind]]) {
          table.set(newName, table === data ? table.get(name) : { ...table.get(name), name: newName });
          table.delete(name);
        }
      }),
      getDiscData: async (name) => structuredClone(data.get(name) ?? null),
      putDisc: (entry, memory) => change("discs", () => {
        lists.discs.set(entry.name, structuredClone(entry));
        data.set(entry.name, structuredClone(memory));
      }),
      removeDisc: (name) => change("discs", () => {
        lists.discs.delete(name);
        data.delete(name);
      }),
      watch(listener) {
        own = listener;
        listeners.push(listener);
      }
    };
  }
  return database;
}

function useLocalStorage(t, entries = {}) {
  const items = new Map(Object.entries(entries));
  const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const value = { getItem: (key) => items.get(key) ?? null, removeItem: (key) => items.delete(key) };
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value });
  t.after(() => (before ? Object.defineProperty(globalThis, "localStorage", before) : Reflect.deleteProperty(globalThis, "localStorage")));
  return items;
}

async function openLibrary(database) {
  const library = new SavedLibrary(database.openPage());
  await library.load();
  return library;
}

const getNames = (library, kind) => library.get(kind).map(({ name }) => name);

test("A saved disc is a copy: neither the disc that it was made from nor one that was taken out changes it", async (t) => {
  useLocalStorage(t);
  const library = await openLibrary(createDatabase());
  const memory = new Map([["0.3.0", [1, 2, 3]]]);
  const saving = library.saveDisc({ name: "Songs", settings: { precision: 2 }, memory });
  memory.get("0.3.0")[0] = 99; // a chip writes on the disc before the database is open
  memory.set("1.3.0", [4]);
  await saving;

  const [entry] = library.get("discs");
  assert.equal(entry.sectors, 1);
  assert.deepEqual(entry.settings, { ...DISC_DEFAULTS, precision: 2 });
  assert.equal("memory" in entry, false); // the list has no data

  const taken = await library.loadDiscData("Songs");
  assert.deepEqual([...taken], [["0.3.0", [1, 2, 3]]]);
  taken.get("0.3.0")[0] = 50;
  assert.deepEqual([...await library.loadDiscData("Songs")], [["0.3.0", [1, 2, 3]]]);
});

test("Saving replaces the disc with the same name, removing takes its data away too", async (t) => {
  useLocalStorage(t);
  const database = createDatabase();
  const library = await openLibrary(database);
  await library.saveDisc({ name: "B", settings: {}, memory: new Map([["0.3.0", [1]]]) });
  await library.saveDisc({ name: "A", settings: {}, memory: new Map([["0.3.0", [2]]]) });
  await library.saveDisc({ name: "B", settings: {}, memory: new Map([["0.3.0", [3]], ["1.3.0", [4]]]) });
  assert.deepEqual(library.get("discs").map(({ name, sectors }) => [name, sectors]), [["A", 1], ["B", 2]]);
  assert.equal(library.has("discs", "B"), true);

  await library.remove("discs", "B");
  assert.deepEqual(getNames(library, "discs"), ["A"]);
  assert.deepEqual([...database.data.keys()], ["A"]);
  await assert.rejects(library.loadDiscData("B"), /"B" is not saved any more/);
});

test("Drives and disc types from localStorage move once, newer ones in the database stay", async (t) => {
  const items = useLocalStorage(t, {
    "e2nodes.cdDrives": JSON.stringify([{ name: "Drive", preset: null, parts: [] }, null, { parts: [] }]),
    "e2nodes.cdDiscs": JSON.stringify([{ name: "Type", settings: { precision: 2 } }, { name: "Same", settings: { precision: 2 } }])
  });
  const database = createDatabase();
  database.lists.templates.set("Same", { name: "Same", settings: { precision: 8 } });
  const library = await openLibrary(database);
  assert.deepEqual(getNames(library, "drives"), ["Drive"]);
  assert.deepEqual(library.get("templates").map(({ name, settings }) => [name, settings.precision]), [["Same", 8], ["Type", 2]]);
  assert.equal(items.size, 0);

  await library.remove("drives", "Drive");
  assert.deepEqual(getNames(await openLibrary(database), "drives"), []); // it does not come back
});

test("Without a database nothing is lost, and saving fails", async (t) => {
  const items = useLocalStorage(t, { "e2nodes.cdDrives": JSON.stringify([{ name: "Drive", preset: null, parts: [] }]) });
  t.mock.method(console, "error", () => {});
  const database = createDatabase();
  database.error = Object.assign(new Error("full"), { name: "QuotaExceededError" });
  const library = await openLibrary(database);
  assert.equal(items.size, 1);
  await assert.rejects(library.saveDisc({ name: "A", settings: {}, memory: new Map() }), (err) => /no more room/.test(describeSaveError(err)));
  assert.equal(describeSaveError(new Error("broken")), "Not saved: broken");
});

test("Pages hear of what others save", async (t) => {
  useLocalStorage(t);
  const database = createDatabase();
  const [one, two] = [await openLibrary(database), await openLibrary(database)];
  let changes = 0;
  two.subscribe(() => { changes += 1; });
  await one.save("templates", { name: "Type", settings: {} });
  await settle();
  assert.deepEqual(getNames(two, "templates"), ["Type"]);
  assert.equal(changes, 1);
});

test("All saved discs go into one zip file as dupes, and come back from it with their names, settings and data", async (t) => {
  useLocalStorage(t);
  const library = await openLibrary(createDatabase());
  const settings = { precision: 2, iradius: 12, skin: 3, color: "#123456" };
  const names = ["My songs", "my: songs", "MY SONGS", "???"]; // the first three would be one file in Windows
  for (const [i, name] of names.entries()) await library.saveDisc({ name, settings, memory: new Map([["0.6.0", [i + 1, 0, 1.5]]]) });

  const steps = [];
  const zip = await packSaved(library, "discs", { write: writeDisc, format: "txt", onProgress: (...step) => steps.push(step) });
  assert.deepEqual(steps, [[1, 4], [2, 4], [3, 4], [4, 4]]);
  const files = readZip(zip), paths = files.map(({ path }) => path);
  assert.equal(new Set(paths.map((path) => path.toLowerCase())).size, 4);
  assert.ok(paths.includes("disc.txt"));
  const discs = [];
  for (const { path, read } of files) discs.push(...readDiscs(await read(), path));
  for (const [i, name] of names.entries()) {
    const disc = discs.find((other) => other.name === name);
    assert.deepEqual(disc.settings, { ...DISC_DEFAULTS, ...settings });
    assert.deepEqual([...disc.memory], [["0.6.0", [i + 1, 0, 1.5]]]);
  }
  for (const format of ["json", "img"]) {
    const others = readZip(await packSaved(library, "discs", { write: writeDisc, format }));
    assert.ok(others.every(({ path }) => path.endsWith(`.${format}`)));
    assert.deepEqual(await others[0].read(), writeDisc({ ...library.get("discs")[0], memory: await library.loadDiscData(library.get("discs")[0].name) }, format));
  }
  assert.equal(getArchiveName("discs", new Date(2026, 0, 5)), "my_discs_2026-01-05.zip");
});

test("A .zip with discs comes back without replacing anything, and a second time nothing is added", async (t) => {
  useLocalStorage(t);
  const blanks = [{ name: "BDXL", settings: { precision: 2, iradius: 10 } }];
  const load = (library, zip) => loadDiscFiles(library, [new File([zip], "discs.zip")], { readDiscs, blanks });
  const [settings] = blanks.map((blank) => blank.settings);
  const from = await openLibrary(createDatabase());
  await from.saveDisc({ name: "Songs", settings, memory: new Map([["0.6.0", [1, 2]], ["1.6.0", [0, 0]]]) });
  await from.saveDisc({ name: "Photos", settings, memory: new Map([["2.6.0", [3, -5]]]) }); // an image has -5 without its sign

  for (const format of ["txt", "json", "img"]) {
    const zip = await packSaved(from, "discs", { write: writeDisc, format });
    assert.deepEqual(await load(from, zip), { discs: 0, templates: 0, renamed: [], same: 2, problems: [] }, format);

    const empty = await openLibrary(createDatabase());
    assert.equal((await load(empty, zip)).discs, 2, format);
    assert.deepEqual(getNames(empty, "discs"), ["Photos", "Songs"]);
    assert.deepEqual((await empty.loadDiscData("Songs")).get("0.6.0"), [1, 2]);

    const other = await openLibrary(createDatabase());
    await other.saveDisc({ name: "Songs", settings, memory: new Map([["0.6.0", [9]]]) });
    assert.deepEqual(await load(other, zip), { discs: 2, templates: 0, renamed: ["Songs 2"], same: 0, problems: [] }, format);
    assert.deepEqual([...await other.loadDiscData("Songs")], [["0.6.0", [9]]]);
    assert.equal((await load(other, zip)).same, 2); // also the one with the new name
  }
});

test("Files in a .zip that are no discs are named, and the others are loaded", async (t) => {
  useLocalStorage(t);
  const library = await openLibrary(createDatabase());
  const disc = writeDisc({ name: "Good", settings: {}, memory: new Map([["0.3.0", [1]]]) }, "txt");
  const files = [{ path: "a/bad.txt", content: "x" }, { path: "a/good.txt", content: disc }, { path: "__MACOSX/a/._good.txt", content: "x" }, { path: "readme.md", content: "x" }];
  const result = await loadDiscFiles(library, [new File([await createZip(files)], "discs.zip")], { readDiscs, blanks: [] });
  assert.equal(result.discs, 1);
  assert.equal(result.problems.length, 1);
  assert.match(describeLoaded(result), /^1 disc loaded\. bad\.txt: /);

  const others = [["empty.zip", await createZip([{ path: "readme.md", content: "x" }])], ["broken.zip", disc], ["good.txt", disc], ["more.txt", writeDisc({ name: "More", settings: {}, memory: new Map() }, "txt")]];
  const mixed = await loadDiscFiles(library, others.map(([name, bytes]) => new File([bytes], name)), { readDiscs, blanks: [] });
  assert.deepEqual([mixed.templates, mixed.same, mixed.problems.length], [1, 1, 2]);
  assert.match(mixed.problems[0], /^empty\.zip: There are no discs/);
  assert.match(mixed.problems[1], /^broken\.zip: /);
});

test("Loading a .zip stops when there is no more room", async (t) => {
  useLocalStorage(t);
  const from = await openLibrary(createDatabase()), database = createDatabase(), library = await openLibrary(database);
  for (const name of ["A", "B"]) await from.saveDisc({ name, settings: {}, memory: new Map([["0.3.0", [1]]]) });
  const zip = await packSaved(from, "discs", { write: writeDisc, format: "txt" });
  database.error = Object.assign(new Error("full"), { name: "QuotaExceededError" });
  const { discs, problems } = await loadDiscFiles(library, [new File([zip], "discs.zip")], { readDiscs, blanks: [] });
  assert.deepEqual([discs, problems.length], [0, 1]);
  assert.match(problems[0], /no more room/);
});

test("Templates have a .zip of their own, and one with both is sorted by what has data", async (t) => {
  useLocalStorage(t);
  const from = await openLibrary(createDatabase()), settings = { precision: 2, iradius: 12, skin: 3, color: "#123456" };
  await from.save("templates", { name: "Mine", settings });
  await from.saveDisc({ name: "Mine", settings, memory: new Map([["0.6.0", [1]]]) });
  assert.equal(getArchiveName("templates", new Date(2026, 0, 5)), "my_templates_2026-01-05.zip");

  for (const format of ["txt", "json"]) {
    const zips = await Promise.all(["templates", "discs"].map((kind) => packSaved(from, kind, { write: writeDisc, format })));
    const both = await createZip(await Promise.all(zips.map(async (zip, i) => ({ path: `${i}/a.${format}`, content: await readZip(zip)[0].read() }))));
    const library = await openLibrary(createDatabase()), files = [new File([both], "both.zip")];
    const result = await loadDiscFiles(library, files, { readDiscs, blanks: [] });
    assert.equal(describeLoaded(result), "1 disc and 1 template loaded.");
    assert.deepEqual(library.get("templates"), [{ name: "Mine", settings: { ...DISC_DEFAULTS, ...settings } }]);
    assert.deepEqual(getNames(library, "discs"), ["Mine"]);
    assert.equal((await loadDiscFiles(library, files, { readDiscs, blanks: [] })).same, 2);
  }
});

test("The largest disc can be loaded again, and nothing is saved as a dupe that the game cannot read", async (t) => {
  useLocalStorage(t);
  const settings = { model: DISC_MODELS.at(-1).model, precision: 1, iradius: 0 }, geometry = getDiscGeometry(settings);
  const library = await openLibrary(createDatabase());
  const [stack] = getReachableSectors(geometry).stacks;
  const image = createAlxImage(geometry, null, new Map([[`0.7.${stack}`, [5]]]));
  const { discs, problems } = await loadDiscFiles(library, [new File([image], "huge.img")], { readDiscs, blanks: [{ name: "Huge", settings }] });
  assert.deepEqual([discs, problems], [1, []]);

  const block = new Array(512).fill(1.5), memory = new Map(Array.from({ length: 7000 }, (_, i) => [`${i}.100.0`, block]));
  await library.saveDisc({ name: "Too much", settings, memory });
  await assert.rejects(packSaved(library, "discs", { write: writeDisc, format: "txt" }), /^Error: "Too much": There is too much data for AdvDupe2/);
});

const jsonFile = (data, name = "drives.json") => new File([typeof data === "string" ? data : JSON.stringify(data)], name);

test("All drives go into one .json and come back with the same parts, a second time nothing is added", async (t) => {
  useLocalStorage(t);
  const from = await openLibrary(createDatabase()), library = await openLibrary(createDatabase());
  for (const { name, createParts } of ALX_DRIVES) await from.save("drives", { name: `My ${name}`, preset: name, parts: createParts() });
  const file = jsonFile(packDrives(from.get("drives")));
  assert.equal(describeLoaded(await loadDriveFiles(library, [file])), "3 drives loaded.");
  assert.deepEqual(getNames(library, "drives"), getNames(from, "drives"));
  for (const { name, createParts } of ALX_DRIVES) {
    const saved = library.get("drives").find((drive) => drive.preset === name), ids = new Map(saved.parts.map(({ id, label }) => [id, label]));
    // In the ready-made drives the id of a part is its label
    const parts = saved.parts.map(({ id, config, ...part }) => ({
      ...part, id: ids.get(id), config: config.ent1 ? { ...config, ent1: ids.get(config.ent1), ent2: ids.get(config.ent2) } : config
    }));
    assert.deepEqual(parts, createParts().map((part) => JSON.parse(JSON.stringify(part))));
  }
  assert.deepEqual(await loadDriveFiles(library, [file]), { drives: 0, renamed: [], same: 3, problems: [] });

  await from.save("drives", { name: "My BDXL-RE", preset: null, parts: [] });
  assert.deepEqual(await loadDriveFiles(library, [jsonFile(packDrives(from.get("drives")))]), { drives: 1, renamed: ["My BDXL-RE 2"], same: 2, problems: [] });
});

test("Only known parts and settings of a drive are taken from a file", async (t) => {
  useLocalStorage(t);
  const prop = (config) => ({ id: "a", className: "prop_physics", label: "A", config });
  const { preset, parts: [part, hydraulic] } = normalizeDrive({ name: "x", preset: "none", parts: [
    { ...prop({ model: "m", pos: [1, 2, 1e9], ownerId: 5, showAllPorts: true }), wireName: "W" },
    { id: "h", className: "gmod_wire_hydraulic", label: "H", config: { ent1: "a", ent2: "a", speed: 4 } }
  ] });
  assert.equal(preset, null);
  assert.deepEqual(part, { id: "1", className: "prop_physics", label: "A", config: { model: "m", pos: [1, 2, 32768], angles: [0, 0, 0] } });
  assert.deepEqual(hydraulic.config, { lpos1: [0, 0, 0], lpos2: [0, 0, 0], speed: 4, ent1: null, ent2: "1" }); // a prop is no CD Ray

  const library = await openLibrary(createDatabase());
  const bad = [
    { name: "chip", parts: [{ id: 1, className: "gmod_wire_expression2", config: { code: "" } }] }, { name: "proto", parts: [{ id: 1, className: "constructor", config: {} }] },
    { name: "text", parts: [prop({ pos: ["1", 2, 3] })] }, { name: "flat", parts: [prop({ collider: { min: [0, 0, 0], max: [1, 0, 1] } })] },
    { name: "many", parts: Array.from({ length: 201 }, () => prop({})) }, { name: "none" }, null
  ];
  const result = await loadDriveFiles(library, [jsonFile({ drives: [...bad, { name: "good", parts: [] }] })]);
  assert.deepEqual([result.drives, result.problems.length], [1, bad.length]);
  const files = [jsonFile("x", "text.json"), jsonFile({ entities: [] }, "blueprint.json"), jsonFile("null", "null.json")];
  assert.equal(describeLoaded(await loadDriveFiles(library, files)),
    "Nothing loaded. text.json: This is not a .json file. blueprint.json: There are no CD drives in it. null.json: There are no CD drives in it.");
});

test("A saved disc gets another name with its data, but not one that is taken", async (t) => {
  useLocalStorage(t);
  const library = await openLibrary(createDatabase());
  for (const [i, name] of ["A", "B"].entries()) await library.saveDisc({ name, settings: {}, memory: new Map([["0.3.0", [i + 1]]]) });
  await assert.rejects(library.rename("discs", "A", "B"), /there is another "B"/);
  await library.rename("discs", "A", "C");
  assert.deepEqual(getNames(library, "discs"), ["B", "C"]);
  assert.deepEqual([...await library.loadDiscData("C")], [["0.3.0", [1]]]);
  await assert.rejects(library.loadDiscData("A"), /not saved any more/);
});
