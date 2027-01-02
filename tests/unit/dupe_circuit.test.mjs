// Dupes of the game as circuits: what works here, cards for everything else, and their places.
import test from "node:test";
import assert from "node:assert/strict";

import { exportBlueprint, importBlueprint, readBlueprint } from "../../js/circuit/blueprint.js";
import { CircuitWorld } from "../../js/circuit/circuit_world.js";
import { isDupe, readDupeCircuit } from "../../js/circuit/dupe/dupe_circuit.js";
import { listFields } from "../../js/circuit/dupe/dupe_fields.js";
import { layoutGraph } from "../../js/circuit/graph_layout.js";
import { findNearGroups, placeGroups } from "../../js/circuit/place_groups.js";
import { CONTRAPTION_CLASSES } from "../../js/contraptions/index.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { decodeDupe, encodeDupe, encodeDupeCode } from "../../js/libs/advdupe2.js";
import { ALX_DRIVES } from "../../js/libs/alx_pc/drives.js";
import { decodeByteText } from "../../js/libs/lua/byte_text.js";
import { compressLzma } from "../../js/libs/lzma.js";
import { writeStarfallChip } from "../../js/libs/starfall_dupe.js";
import { angleMatrix, dot, localToWorld, matrixAngles } from "../../js/libs/transform.js";
import { getSocketKey } from "../../js/wire/plug_models.js";
import { listBlueprints, readBlueprintFile } from "../../js/ui/nodes/blueprints/blueprint_archive.js";
import { drawDupeSummary } from "../../js/ui/nodes/blueprints/dupe_modal.js";

const CLASSES = new Map([...ENTITY_CLASSES, ...CONTRAPTION_CLASSES]);

/** @param {Record<string, [number, string]>} wires input -> entity and output */
const wired = (wires, info = {}) => ({
  EntityMods: { WireDupeInfo: { ...info, Wires: Object.fromEntries(Object.entries(wires).map(([input, [Src, SrcId]]) => [input, { Src, SrcId }])) } }
});
const chip = (code, wires = {}) => ({ Class: "gmod_wire_expression2", _name: "chip", _original: encodeDupeCode(code), inc_files: [], ...wired(wires) });

async function paste(entities, options, Constraints = []) {
  const { blueprint, summary } = readDupeCircuit({ Entities: entities, Constraints }, CLASSES, options);
  const world = new CircuitWorld(CLASSES, { e2: { registry: createCoreRegistry(), loadInclude: async () => { throw new Error("none"); } } });
  const { errors, idMap } = await importBlueprint(world, structuredClone(blueprint));
  assert.deepEqual(errors, []);
  return { world, summary, blueprint, get: (index) => world.entities.get(idMap.get(`dupe_${index}`)) };
}

test("a circuit of a dupe works, and what is not known here keeps its wires", async () => {
  const { get, summary, world } = await paste({
    1: chip("@inputs W Gps:vector Seat:wirelink\n@outputs Up Text:string Class:string\nUp = W + 2\nText = Gps:toString()\nClass = Seat:entity():type()", {
      W: [2, "W"], Gps: [3, "Vector"], Seat: [2, "wirelink"]
    }),
    2: { Class: "gmod_wire_pod", Model: "models/siren.mdl" },
    3: { Class: "gmod_wire_gps", EntityMods: { WireName: { name: "Place" } } },
    4: { Class: "gmod_wire_thruster", ...wired({ A: [1, "Up"] }) },
    5: { Class: "gmod_wire_textscreen", ...wired({ String: [1, "Text"] }) }
  });
  assert.equal(world.wires.size, 5);
  const pod = get(2), thruster = get(4);
  assert.equal(thruster.inputs.get("A").value, 2);
  assert.equal(get(5).inputs.get("String").value, "vec(0,0,0)");
  assert.equal(get(1).outputs.get("Class").value, "gmod_wire_pod", "E2 sees the class of the game");
  assert.deepEqual([pod.model, get(3).wireName], ["models/siren.mdl", "Place"]);
  assert.deepEqual([...pod.outputs].map(([name, { type }]) => [name, type]), [["W", "n"], ["Wirelink", "xwl"]]);
  assert.equal(get(3).outputs.get("Vector").type, "v", "the type of the input that it goes to");
  assert.deepEqual(summary.known.map(({ title }) => title), ["Expression 2", "Text Screen"]);
  assert.deepEqual(summary.foreign.map(({ title, count }) => [title, count]), [["gmod_wire_gps", 1], ["gmod_wire_pod", 1], ["gmod_wire_thruster", 1]]);
});

test("cards of unknown entities stay in blueprints", async () => {
  const { world } = await paste({ 1: { Class: "gmod_wire_gps", Model: "a.mdl" }, 2: { Class: "gmod_wire_thruster", ...wired({ A: [1, "X"] }) } });
  const saved = JSON.parse(JSON.stringify(exportBlueprint(world)));
  assert.deepEqual(saved.entities.map(({ className }) => className), ["foreign_entity", "foreign_entity"]);
  const other = new CircuitWorld(CLASSES);
  await importBlueprint(other, saved);
  assert.deepEqual([...other.entities.values()].map(({ className }) => className), ["gmod_wire_gps", "gmod_wire_thruster"]);
  assert.equal(other.wires.size, 1);
});

test("chips start as after an upload", async () => {
  const { get } = await paste({ 1: chip("@outputs First Duped\n@persist F D\nF += first()\nD += duped() + dupefinished()\nFirst = F\nDuped = D") });
  assert.deepEqual(["First", "Duped"].map((name) => get(1).outputs.get(name).value), [1, 0]);
});

test("entities get their settings", async () => {
  const { get } = await paste({
    1: { Class: "gmod_wire_button", toggle: true, value_on: 5, value_off: -1 },
    2: { Class: "gmod_wire_indicator", a: 0, ar: 255, ag: 128, ab: 0, aa: 255, b: 2, br: 0, bg: 0, bb: 255, ba: 100 },
    3: { Class: "gmod_wire_value", value: [{ DataType: "VECTOR", Value: "1, 2, 3" }, { DataType: "STRING", Value: "a:b" }] },
    4: { Class: "gmod_wire_value", value: ["7", "string:a:b"] },
    5: { Class: "gmod_wire_screen", DT: { SingleValue: true, TextA: "Speed" } },
    6: { Class: "gmod_wire_digitalscreen", ScreenWidth: 64, ScreenHeight: 48 },
    7: { Class: "gmod_wire_dhdd", EntityMods: { WireDupeInfo: { ROM: true, DHDD: { Memory: [10, 20], AllowWrite: false } } } },
    8: { Class: "gmod_wire_gate", action: "+" },
    9: { Class: "gmod_wire_egp_hud", DT: {} },
    10: { Class: "gmod_wire_dynamic_button", value_on: 3 }
  });
  assert.deepEqual([get(1).config.toggle, get(1).config.onValue, get(1).outputs.get("Out").value], [true, 5, -1]);
  assert.deepEqual([get(2).config.aColor, get(2).config.bColor, get(2).config.bAlpha], ["#ff8000", "#0000ff", 100]);
  assert.deepEqual([...get(3).outputs].map(([name, { type }]) => [name, type]), [["1", "v"], ["2", "s"]]);
  assert.deepEqual([...get(4).outputs].map(([name, { value }]) => [name, value]), [["Value1", 7], ["Value2", "a:b"]], "an old dupe");
  assert.deepEqual([[...get(5).inputs.keys()], get(5).config.textA], [["A"], "Speed"]);
  assert.deepEqual([get(6).screenWidth, get(6).screenHeight], [64, 48]);
  assert.deepEqual([0, 1, 2].map((cell) => get(7).readCell(cell)), [0, 10, 20], "a table of Lua begins with 1");
  assert.deepEqual([get(7).rom, get(7).allowWrite], [true, false]);
  assert.deepEqual([8, 9, 10].map((index) => get(index).className), ["gmod_wire_gate", "gmod_wire_egp_hud", "gmod_wire_button"]);
});

test("what cannot work here becomes a card: gates without a world, chips without a code", async () => {
  const { summary, get } = await paste({
    1: { Class: "gmod_wire_gate", action: "entity_nothing", ...wired({ Vec: [2, "1"] }) },
    2: { Class: "gmod_wire_value", value: [{ DataType: "VECTOR", Value: "1,2,3" }] },
    3: { Class: "gmod_wire_expression2", _name: "broken" },
    4: { Class: "bad class <b>", Model: "x" }
  });
  assert.deepEqual(summary.foreign.map(({ title }) => title).sort(), ["bad class <b>", "gmod_wire_expression2", "gmod_wire_gate"]);
  assert.equal(get(1).inputs.get("Vec").type, "v");
  assert.equal(get(1).config.note, 'Gate "entity_nothing"');
  assert.equal(get(4).className, "foreign_entity", "no other text can be a class");
});

test("plugs stand in their sockets, also in dupes that only have a weld", async () => {
  const slot = { Class: "gmod_wire_socket", Model: "models/hammy/pci_slot.mdl" }, card = { Class: "gmod_wire_plug", Model: "models/hammy/pci_card.mdl" };
  const { world, blueprint } = await paste({
    1: { ...slot, ...wired({}, { Socket: { Plug: 2 } }) }, 2: card,
    3: { ...slot, ...wired({}, { Socket: { Plug: -1 } }) }, 4: card,
    5: { ...slot, ...wired({}, { Socket: { Plug: 2 } }) } // taken already
  });
  assert.equal(world.plugLinks.size, 1);
  const [socket, plug] = blueprint.entities.map(({ node }) => node.position);
  assert.deepEqual([plug.y, plug.x > socket.x], [socket.y, true]);

  const old = readDupeCircuit({ Entities: { 1: slot, 2: card }, Constraints: [{ Type: "Weld", Entity: [{ Index: 2 }, { Index: 1 }] }] }, CLASSES);
  assert.deepEqual(old.blueprint.entities[0].dupeInfo, { Socket: { Plug: "dupe_2" } });
  assert.equal(getSocketKey("models/hammy/pci_slot.mdl"), getSocketKey("models/hammy/pci_card.mdl"));
  assert.equal(getSocketKey("models/props_lab/tpplugholder_single.mdl"), "default");
  assert.notEqual(getSocketKey("models/wingf0x/hdmisocket.mdl"), getSocketKey("models/hammy/pci_card.mdl"));
});

test("props without wires stay out if nobody wants them, and lost wires are listed", () => {
  const Entities = {
    1: { Class: "prop_physics", Model: "a.mdl" },
    2: { Class: "prop_physics", Model: "b.mdl", EntityMods: { CreateEntityOutput: [true] } },
    3: chip("@inputs E:entity Old", { E: [2, "entity"] }),
    4: { Class: "gmod_wire_button", ...wired({ Nothing: [3, "Gone"], Set: [99, "Out"] }) }
  };
  const read = (withProps) => readDupeCircuit({ Entities }, CLASSES, { withProps });
  assert.deepEqual([read(false), read(true)].map(({ blueprint, summary }) => [blueprint.entities.length, summary.props]), [[3, 1], [4, 1]]);
  const { summary, blueprint } = read(false);
  assert.deepEqual([summary.wires, summary.lostWires], [1, ["Expression 2: Gone → Button: Nothing"]], "the source of the other one is not in the dupe");
  assert.match(drawDupeSummary(summary, blueprint.entities), /get lost: Expression 2: Gone/);
  assert.match(drawDupeSummary(readDupeCircuit({ Entities: { 1: Entities[1] } }, CLASSES).summary, []), /only props/);
  assert.doesNotMatch(drawDupeSummary({ known: [], foreign: [{ title: "<b>", count: 1 }], wires: 0, lostWires: [] }, []), /<b><\/li>/);
});

test("an unknown entity shows what the dupe has of it, and its outputs can be set by hand", async () => {
  const { get, world } = await paste({
    1: {
      Class: "gmod_wire_gps", Model: "a.mdl", range: 5, empty: "", DT: { On: false }, long: "x".repeat(1000), PhysicsObjects: { 0: { Pos: "[1.23456 2 -3]", Angle: "{0 90 0}" } },
      EntityMods: { WireDupeInfo: { Wires: {}, Mode: [1, 2] }, colour: { Color: { r: 255 } } }
    },
    2: chip("@inputs V:vector N\n@outputs X\nX = V:x() + N", { V: [1, "Vector"], N: [1, "N"] })
  });
  const gps = get(1);
  const fields = Object.fromEntries(gps.config.fields);
  assert.deepEqual([fields.range, fields["DT.On"], fields["Mode.2"], fields["colour.Color.r"], fields.long.length], ["5", "false", "2", "255", 1000]);
  assert.ok(!["Class", "Model", "empty"].some((name) => name in fields) && !Object.keys(fields).some((name) => /Wires|Physics/.test(name)), "the card has these");
  assert.deepEqual(world.nodes.get(gps.id).gamePlace, { pos: [1.235, 2, -3], angles: [0, 90, 0], id: "dupe_1", base: "", file: "" });

  assert.deepEqual(gps.getOutputTexts().map(({ name, type, value }) => [name, type, value]), [["N", "n", ""], ["Vector", "v", ""]]);
  assert.deepEqual([gps.setOutputText("Vector", "7, 8"), gps.setOutputText("Vector", "7, 8, 9"), gps.setOutputText("N", "2")], [false, true, true]);
  world.propagateWires();
  assert.equal(get(2).outputs.get("X").value, 9);
  const other = new CircuitWorld(CLASSES);
  await importBlueprint(other, JSON.parse(JSON.stringify(exportBlueprint(world))));
  const copy = [...other.entities.values()].find(({ className }) => className === "gmod_wire_gps");
  assert.deepEqual([copy.outputs.get("N").value, copy.config.fields, other.nodes.get(copy.id).gamePlace.pos], [2, gps.config.fields, [1.235, 2, -3]]);
  assert.equal(gps.setOutputText("N", ""), true);
  assert.equal(gps.outputs.get("N").value, 0, "the empty value");
});

test("codes of Starfall can be read, other data that is no text only says its size", () => {
  const number = (value) => [...new Uint8Array(new Uint32Array([value]).buffer)];
  const files = [["main.lua", "print(\"я\")\n"], ["lib/a.lua", "return 1"]].map((pair) => pair.map((text) => [...Buffer.from(text)]));
  const packed = Uint8Array.from([
    ...number(0), ...number(files.length), ...files.flatMap(([name, code]) => [...number(name.length), ...name, ...number(code.length)]), ...files.flatMap(([, code]) => code)
  ]);
  const read = (starfall, more) => Object.fromEntries(listFields({ Class: "starfall_processor", ...more, EntityMods: { SFDupeInfo: { starfall } } }));
  assert.deepEqual(read({ mainfile: "main.lua", files: decodeByteText(compressLzma(packed)) }), {
    "starfall.files.main.lua": "print(\"я\")\n", "starfall.files.lib/a.lua": "return 1", "starfall.mainfile": "main.lua"
  });
  assert.deepEqual(read({ source: { "old.txt": "a(\x04b\x04)\x05c()" } }), { "starfall.files.old.txt": 'a("b")\nc()' }, "as older ones were saved");
  const { "starfall.files": damaged, bytes } = read({ files: decodeByteText(Uint8Array.from({ length: 90 }, (_, i) => 160 + i)) }, { bytes: "a\0\udca3" });
  assert.deepEqual([damaged, bytes], ["Binary data, 90 bytes", "a\\x00\\xa3"]);
  const huge = listFields({ a: "x".repeat(900000), b: "y".repeat(900000), c: "z" });
  assert.deepEqual(huge.map(([, text]) => text.length < 100), [false, true, true], "it is saved with the circuit");
});

test("chips of Starfall come with their codes, ports and wires, and with what is linked to them", () => {
  const info = { Wires: { A: { Src: 1, SrcId: "Out" } }, starfall: writeStarfallChip({ mainFile: "my/main.lua", files: { "my/main.lua": "--@name Я\n", "b.txt": "" }, userdata: "x\0\udcff" }) };
  const ports = { _inputs: [["A"], ["NORMAL"]], _outputs: [["B", "wirelink"], ["STRING", "WIRELINK"]] };
  const entities = {
    1: { Class: "gmod_wire_button" },
    2: { Class: "starfall_processor", Model: "models/a.mdl", ...ports, EntityMods: { SFDupeInfo: info, CreateWirelinkOutput: [true] } },
    3: { Class: "starfall_screen", Model: "models/b.mdl", EntityMods: { SFLink: { link: 2 } } },
    4: { Class: "starfall_hud", EntityMods: { SFLink: { link: 99 } } },
    5: { Class: "starfall_processor", EntityMods: { SFDupeInfo: { starfall: { mainfile: "old", source: { old: "a(\x04b\x04)\x05c()" } }, starfalluserdata: "saved" } } },
    6: { Class: "starfall_processor", ...ports }
  };
  const { blueprint, summary } = readDupeCircuit(decodeDupe(encodeDupe({ Entities: entities })), CLASSES), get = (index) => blueprint.entities.find(({ id }) => id === `dupe_${index}`);
  const { config, ports: chipPorts, dupeInfo } = get(2);
  assert.deepEqual([config.files, config.mainFile, config.model, config.codeFile, config.wirelinkOutput], [
    { "my/main.lua": "--@name Я\n", "b.txt": "" }, "my/main.lua", "models/a.mdl", { path: "my/main.lua", isEdited: true }, true
  ]);
  assert.deepEqual([chipPorts, dupeInfo], [{ inputs: [["A", "n"]], outputs: [["B", "s"]] }, { userdata: "x\0\udcff" }]);
  assert.deepEqual([get(3).dupeInfo, get(3).config.model, get(4).dupeInfo], [{ SFLink: { link: "dupe_2" } }, "models/b.mdl", undefined]);
  assert.deepEqual([get(5).config.files, get(5).dupeInfo], [{ old: 'a("b")\nc()' }, { userdata: "saved" }]);
  assert.deepEqual([get(6).className, get(6).config.note], ["foreign_entity", "Without a code"]);
  assert.deepEqual(blueprint.wires.map(({ fromId, fromPort, toId, toPort }) => [fromId, fromPort, toId, toPort]), [["dupe_1", "Out", "dupe_2", "A"]]);
  assert.deepEqual(summary.known.map(({ title }) => title), ["Starfall", "Button", "Starfall HUD", "Starfall Screen"]);
});

test("chips without a code keep all ports that the dupe knows", async () => {
  const { get } = await paste({ 1: { Class: "gmod_wire_expression2", _inputs: [["A", "Wl"], ["NORMAL", "WIRELINK"]], _outputs: [["Text"], ["STRING"]] } });
  assert.deepEqual([...get(1).inputs].map(([name, { type }]) => [name, type]), [["A", "n"], ["Wl", "xwl"]]);
  assert.equal(get(1).outputs.get("Text").type, "s");
});

/** A ready-made drive as it would be in a dupe: turned, somewhere in the world, with its parts welded together. */
function makeDrive(parts, first, origin, turned) {
  const matrix = angleMatrix(turned), write = (list, [open, close]) => `${open}${list.join(" ")}${close}`;
  const indexOf = new Map(parts.map(({ id }, i) => [id, first + i]));
  const Entities = {}, Constraints = [];
  parts.forEach(({ className, config }, i) => {
    const axes = angleMatrix(config.angles ?? [0, 0, 0]).map((axis) => [0, 1, 2].map((k) => dot(axis, matrix.map((own) => own[k]))));
    Entities[first + i] = {
      Class: className, Model: config.model, DT: { BeamLength: 0 }, // as a firmware that sleeps leaves it
      PhysicsObjects: { 0: { Pos: write(localToWorld(origin, matrix, config.pos ?? [0, 0, 0]), "[]"), Angle: write(matrixAngles(axes), "{}") } }
    };
    if (i) Constraints.push({ Type: "Weld", Entity: [{ Index: first }, { Index: first + i }] });
    if (className !== "gmod_wire_hydraulic") return;
    const ends = [[config.ent2, config.lpos2], [config.ent1, config.lpos1]]; // in the game nobody says which end is the ray
    Constraints.push({
      Type: "WireHydraulic", MyCrtl: first + i, speed: 4, Entity: ends.map(([id]) => ({ Index: indexOf.get(id) })),
      LPos1: write(ends[0][1], "[]"), LPos2: write(ends[1][1], "[]")
    });
  });
  return { Entities, Constraints };
}

test("parts of a CD drive become a drive that takes discs, several ones of a build too", async () => {
  const { createParts } = ALX_DRIVES.find(({ name }) => name === "BDXL-RE");
  const parts = createParts();
  const one = makeDrive(parts, 100, [500, 20, 70], [0, 35, 0]), two = makeDrive(parts, 200, [900, 20, 70], [20, -80, 10]);
  const lock = 100 + parts.findIndex(({ className }) => className === "gmod_wire_cd_lock"), ray = 100 + parts.findIndex(({ className }) => className === "gmod_wire_cd_ray");
  const { world, summary, blueprint, get } = await paste({
    ...one.Entities, ...two.Entities,
    50: { ...one.Entities[lock], Class: "gmod_wire_cd_disk", Model: "models/venompapa/wirecd_small.mdl", Precision: 2, IRadius: 10 },
    51: { Class: "prop_physics", Model: "models/jaanus/wiretool/logic.mdl", PhysicsObjects: one.Entities[lock].PhysicsObjects },
    52: { Class: "gmod_wire_value", value: [{ DataType: "NORMAL", Value: "1" }], PhysicsObjects: one.Entities[100].PhysicsObjects },
    53: chip("@inputs Holder:wirelink Reader:wirelink A", { Holder: [lock, "wirelink"], Reader: [ray, "wirelink"], A: [52, "1"] })
  }, {}, [...one.Constraints, ...two.Constraints, { Type: "Weld", Entity: [{ Index: 100 }, { Index: 200 }] },
    { Type: "Weld", Entity: [{ Index: 100 }, { Index: 51 }] }, { Type: "Weld", Entity: [{ Index: 100 }, { Index: 52 }] }]);

  assert.deepEqual(summary.known, [{ title: "CD Drive", count: 2 }, { title: "Expression 2", count: 1 }]);
  assert.equal(summary.props, 1, "what only looks good is no part");
  const drives = [...world.entities.values()].filter(({ className }) => className === "cd_drive");
  assert.deepEqual(drives.map(({ parts: list }) => list.length), [parts.length + 1, parts.length], "the Constant Value too");
  for (const { layout } of drives) {
    assert.equal(layout.findProblem(), "");
    assert.deepEqual(layout.rays.map((item) => layout.getLocalPos(item).map(Math.round)), [[-6, -38, 12], [-6, -43, 12]], "the lower one first");
    assert.ok(layout.hydraulics.every((item) => item.isLinked()) && layout.rays.every((item) => layout.getHydraulic(item)));
  }
  assert.equal(drives[0].disc, get(50));
  assert.equal(get(50).lock, get(lock));
  assert.equal(world.wires.size, 3);
  assert.match(drawDupeSummary(summary, blueprint.entities), /CD Drive/);
  assert.doesNotMatch(drawDupeSummary(summary, blueprint.entities), /parts of a CD drive/);
});

test("parts that make no drive stay cards", async () => {
  const { createParts } = ALX_DRIVES[0];
  const { Entities, Constraints } = makeDrive(createParts().filter(({ id }) => id !== "Gear"), 1, [0, 0, 0], [0, 0, 0]);
  const { summary, blueprint } = await paste(Entities, {}, Constraints);
  assert.ok(summary.known.some(({ title }) => title === "CD Lock") && !summary.known.some(({ title }) => title === "CD Drive"));
  assert.match(drawDupeSummary(summary, blueprint.entities), /parts of a CD drive/);
});

test("the window Blueprints takes dupes as .txt and as JSON", async () => {
  const dupe = { Entities: { 5: { Class: "gmod_wire_button" } }, Constraints: [], HeadEnt: { Index: 5, Pos: "[0 0 0]", Z: 1 }, Description: "" };
  for (const [name, content] of [["my car.txt", encodeDupe(dupe)], ["my car.json", JSON.stringify(dupe)]]) {
    const [file] = await listBlueprints(new File([content], name));
    const read = await readBlueprintFile(file, CLASSES);
    assert.equal(read.name, "my car");
    assert.ok(isDupe(read.dupe));
    const blueprint = readBlueprint(JSON.stringify(read.blueprint));
    assert.deepEqual([blueprint.info.name, blueprint.arrange, blueprint.entities.length], ["my car", true, 1]);
  }
  assert.ok(!isDupe({ entities: [] }) && !isDupe({ Entities: {} }) && isDupe(decodeDupe(encodeDupe(dupe))));
});

const boxes = (...ids) => ids.map((id) => ({ id, width: 100, height: 50 }));

test("cards stand in the order of their wires and never on each other", () => {
  const places = layoutGraph(boxes("c", "b", "a", "alone"), [["a", "b"], ["b", "c"], ["c", "a"], ["b", "b"], ["a", "c"]]);
  const { a, b, c, alone } = Object.fromEntries(places);
  assert.ok(new Set([a.x, b.x, c.x]).size === 3 && alone.y > Math.max(a.y, b.y, c.y), "also with a circle");

  const line = Object.fromEntries(layoutGraph(boxes("c", "b", "a"), [["a", "b"], ["b", "c"]]));
  assert.ok(line.a.x < line.b.x && line.b.x < line.c.x);

  const ids = Array.from({ length: 200 }, (_, i) => `n${i}`), all = boxes(...ids);
  const wide = layoutGraph(all, ids.slice(1).map((id, i) => [`n${(i * 7) % 40}`, id]));
  const list = all.map((box) => ({ ...box, ...wide.get(box.id) }));
  const touch = (p, q) => p.x < q.x + q.width && q.x < p.x + p.width && p.y < q.y + q.height && q.y < p.y + p.height;
  assert.ok(!list.some((p, i) => list.slice(i + 1).some((q) => touch(p, q))));
  assert.ok(list.every(({ x, y }) => x >= 0 && y >= 0));
  assert.equal(layoutGraph([], []).size, 0);
});

test("what is near in the game is near on the canvas, and far things are apart", () => {
  const spots = new Map([["a1", [0, 0, 0]], ["a2", [10, 0, 0]], ["b1", [900, 0, 0]], ["b2", [905, 5, 0]], ["c1", [0, 700, 5]]]);
  const cards = boxes("a1", "a2", "b1", "b2", "c1", "nowhere");
  const { a1, a2, b1, b2, c1, nowhere } = Object.fromEntries(layoutGraph(cards, [["a1", "b1"], ["a1", "a2"], ["nowhere", "b2"]], { spots }));
  assert.ok(a2.x > a1.x, "by the wires inside of a group");
  assert.ok(Math.min(b1.x, b2.x) - a2.x > 200 && c1.y < Math.min(a1.y, a2.y), "x goes to the right, y goes up");
  assert.ok(nowhere.x < b2.x && nowhere.x > a2.x, "with what it has a wire to");
  assert.deepEqual(findNearGroups([[0, 0, 0], [0, 0, 0], [30, 0, 0]]), [[0, 1, 2]], "small builds are one group");
  assert.deepEqual(findNearGroups([]), []);
});

test("groups of cards leave no room between them that nobody needs, and none is on another one", () => {
  const groups = Array.from({ length: 40 }, (_, i) => ({ width: 200 + ((i * 373) % 900), height: 150 + ((i * 211) % 700), spots: [[(i * 577) % 1500, (i * 331) % 900, i]] }));
  const places = placeGroups(groups, 50).map(({ x, y }, i) => ({ left: x, top: y, right: x + groups[i].width, bottom: y + groups[i].height }));
  places.forEach((a, i) => places.slice(i + 1).forEach((b) => {
    assert.ok(Math.max(a.left - b.right, b.left - a.right, a.top - b.bottom, b.top - a.bottom) > 48);
  }));
  const size = Math.max(...places.map(({ right }) => right)) * Math.max(...places.map(({ bottom }) => bottom));
  assert.ok(groups.reduce((sum, { width, height }) => sum + (width + 50) * (height + 50), 0) / size > 0.55);
});

test("what lies on the same thing is one group, and what lies on a card stands below it", () => {
  const at = (Class, x, more) => ({ Class, PhysicsObjects: { 0: { Pos: `[${x} 0 0]`, Angle: "{0 0 0}" } }, ...more });
  const socket = (x, wires, info) => at("gmod_wire_socket", x, { Model: "models/wingf0x/ethernetsocket.mdl", ...wired(wires, info) });
  const weld = (first, second) => ({ Type: "Weld", Entity: [{ Index: first }, { Index: second }] });
  const Entities = {
    1: at("prop_physics", 0), 2: at("prop_physics", 6),
    10: { ...chip("@inputs A B\n@outputs X", { A: [11, "C"], B: [12, "C"] }), ...at("gmod_wire_expression2", 0) },
    11: socket(1, { C: [10, "X"] }), 12: socket(2, { C: [10, "X"] }),
    13: at("gmod_wire_indicator", 1, wired({ A: [10, "X"] })), 14: at("gmod_wire_indicator", 2, wired({ A: [10, "X"] })), 15: at("gmod_wire_indicator", 2, wired({ A: [10, "X"] })),
    // As near as the others, but on another prop
    20: at("gmod_wire_button", 3), 21: at("gmod_wire_button", 4), 22: at("gmod_wire_button", 5),
    // A board: its edge is a plug, and there are sockets of another kind on it
    30: at("gmod_wire_plug", 7, { Model: "models/hammy/pci_card.mdl" }), 31: socket(7, {})
  };
  const Constraints = [
    weld(10, 1), weld(11, 1), weld(12, 1), weld(13, 11), weld(14, 12), weld(15, 12), weld(20, 2), weld(21, 2), weld(2, 22), weld(1, 2), weld(31, 30)
  ];
  const { blueprint } = readDupeCircuit({ Entities, Constraints }, CLASSES);
  const nodes = new Map(blueprint.entities.map(({ id, node }) => [Number(id.slice(5)), node])), place = (index) => nodes.get(index).position;
  assert.deepEqual([13, 22, 31].map((index) => nodes.get(index).gamePlace.base), ["dupe_11", "dupe_2", "dupe_30"]);
  assert.equal(blueprint.entities.some(({ dupeInfo }) => dupeInfo?.Socket), false, "the plug is not in the socket that stands on it");
  for (const [host, below] of [[11, [13]], [12, [14, 15]]]) {
    for (const index of below) assert.ok(place(index).x === place(host).x && place(index).y > place(host).y && place(index).y - place(host).y < 450, String(index));
  }
  assert.ok(place(11).x === place(12).x && place(11).x > place(10).x, "both sockets are at the same side of the chip");
  const getSides = (indices) => ["x", "y"].map((axis) => [Math.min(...indices.map((i) => place(i)[axis])), Math.max(...indices.map((i) => place(i)[axis]))]);
  const [first, second] = [getSides([10, 11, 12, 13, 14, 15]), getSides([20, 21, 22])];
  assert.ok([0, 1].some((axis) => first[axis][1] < second[axis][0] || second[axis][1] < first[axis][0]), "two groups, although all of it is near");
});

test("what is higher up in the game is higher up on the canvas, if the build is high", () => {
  const spots = new Map([["low", [0, 0, 0]], ["high", [0, 0, 600]], ["aside", [300, 0, 0]]]);
  const { low, high, aside } = Object.fromEntries(layoutGraph(boxes("low", "high", "aside"), [], { spots }));
  assert.ok(high.y < low.y && aside.x > low.x);
});
