// Parts that come with the site, samples/parts/: every file can be put into a circuit, and the boards fit into the slots of the computer.
import nodeTest from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { importBlueprint, readBlueprint } from "../../js/circuit/blueprint.js";
import { countChips, loadLinkedCodes } from "../../js/circuit/code_links.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { CONTRAPTION_CLASSES } from "../../js/contraptions/index.js";
import { normalizeMessage } from "../../js/contraptions/motd.js";
import { makeBlueprintLink, readBlueprintLink } from "../../js/ui/common/blueprint_link.js";
import { drawSiteBlueprints } from "../../js/ui/nodes/blueprints/list_modal.js";
import { SiteParts } from "../../js/ui/nodes/blueprints/site_parts.js";
import { getDeviceShape } from "../../js/ui/nodes/windows/device_content.js";
import { COMPONENT_GROUPS, describeSitePart, getComponentKind } from "../../js/ui/nodes/component_kinds.js";
import { makeManifest } from "../../scripts/manifests.mjs";
import { createTestCircuit } from "./test_circuit.mjs";
import { NO_STARFALL } from "./test_starfall.mjs";

const ROOT = new URL("../../", import.meta.url);
const classes = new Map([...ENTITY_CLASSES, ...CONTRAPTION_CLASSES]);
// Without the codes of ALX PC, which "npm run fetch" brings, there are no parts
const test = existsSync(new URL("samples/expression2/alx_pc", ROOT)) ? nodeTest : nodeTest.skip;
const list = await makeManifest(join(import.meta.dirname, "../.."), "samples/parts/manifest.json");
const parts = await Promise.all(list.map(async ({ file }) =>
  ({ file, ...JSON.parse(await readFile(new URL(`samples/parts/${file}`, ROOT), "utf8")) })));
const isWhole = ({ file }) => file === "alx_pc/full_pc.json"; // the computer that is made of the others
const isExample = ({ file }) => file.startsWith("alx_pc/examples/"); // a device of alx_pc/standalone/ that loads something
const getPart = (file) => parts.find((part) => part.file === `alx_pc/${file}.json`);

// The codes of ALX PC are a copy of another repository, which not everybody has
const CODES = new URL("samples/expression2/", ROOT);
const readCode = (path) => readFile(new URL(path.endsWith(".txt") ? path : `${path}.txt`, CODES), "utf8").then((text) => text.replaceAll("\r\n", "\n"));

test("the list has the names, the sizes and a folder of all parts", () => {
  assert.ok(list.length >= 49);
  assert.equal(new Set(list.map(({ name }) => name)).size, list.length, "two parts have the same name");
  assert.equal(list.find(({ file }) => file.endsWith("cd_drives/mini_bd_rom.json")).nodes, 3, "without what is inside of the drive");
  for (const part of list) {
    const { id, path } = describeSitePart(part);
    assert.match(path, /^(Full PC|(Parts|Devices(\/(CD Drives|Network|USB))?|Cables|(Standalone|Examples)(\/Starfall)?)\/[^/]+)$/);
    const { group, color } = getComponentKind(id);
    assert.ok(COMPONENT_GROUPS[group], part.file);
    assert.equal(color, "site");
  }
});

test("the window of blueprints lists what works on its own as circuits and everything else as parts, without any way to change them", () => {
  const site = new SiteParts();
  site.list = list;
  const circuits = site.get("circuits");
  assert.deepEqual(circuits.map(({ file }) => file).sort(), [
    "alx_pc/full_pc.json", ...["bmp_reader", "chip8_emulator", "gif_reader", "jpg_reader", "midi_player", "png_reader", ...(NO_STARFALL ? [] : ["starfall/bmp_reader"])].map((id) => `alx_pc/standalone/${id}.json`),
    ...list.filter(isExample).map(({ file }) => file)
  ].sort());
  assert.deepEqual(site.getComponents(), list.filter((part) => !isExample(part)), "the library has no examples");
  assert.equal(site.get("parts").length, list.length - circuits.length);

  const open = "site-part:alx_pc/Cables/";
  const html = drawSiteBlueprints(site.get("parts"), { isOpen: (folder) => folder === open, pickedFile: "alx_pc/cables/hdmi.json" });
  assert.match(html, /^<h3>ALX PC<\/h3>/);
  assert.deepEqual([...html.matchAll(/<details data-folder="([^"]*)" open>/g)].map(([, folder]) => folder), [open]);
  assert.equal(html.match(/data-item="site-part:/g).length, list.length - circuits.length);
  assert.deepEqual([...html.matchAll(/is-active" data-item="([^"]*)" data-kind="site"/g)].map(([, item]) => item), ["site-part:alx_pc/cables/hdmi.json"]);
  assert.ok(!html.includes("data-action"));
  assert.equal(drawSiteBlueprints([], { isOpen: () => true }), "");
});

test("the computer opens in its scene, where nothing covers anything else", () => {
  const { camera, entities } = readBlueprint(parts.find(isWhole));
  assert.equal(camera.scene, true);
  const boxes = entities.filter(({ node }) => node.scene).map(({ className, node: { scene } }) => {
    const { width, height } = getDeviceShape({ className, constructor: classes.get(className) }) ?? { width: 456, height: 840 }; // the drive
    return { ...scene, height: scene.width * height / width };
  });
  assert.equal(boxes.length, 8, "two LEDs, two buttons, two screens, the keyboard and the CD drive");
  for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) {
    assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y, JSON.stringify([a, b]));
  }
});

test("everything that works on its own opens in a scene and says how to use it, parts do not", () => {
  for (const { file, camera, entities } of parts) {
    const motds = entities.filter(({ className }) => className === "motd");
    assert.equal(motds.length, camera ? 1 : 0, file);
    if (!camera) continue;
    assert.equal(camera.scene, true, file);
    assert.ok(entities.some(({ className, node }) => /screen|egp/.test(className) && node.scene), file);
    const [{ config }] = motds;
    assert.deepEqual(normalizeMessage(config), config, `${file}: nothing of it gets cut off`);
    if (!isExample({ file })) assert.match(config.title, /^How to /, file);
  }
});

test("examples load their file when the message is closed, and the message has the same address", () => {
  const examples = parts.filter(isExample);
  assert.equal(examples.length, NO_STARFALL ? 8 : 9);
  for (const { file, entities, wires } of examples) {
    const find = (name) => entities.filter(({ className }) => className === name);
    const [value] = find("gmod_wire_value"), [gate] = find("gmod_wire_gate"), [motd] = find("motd");
    const { value: url } = value.config.values.find(({ name }) => name === "LongURL");
    assert.match(url, /^https:/, file);
    assert.ok(motd.config.text.includes(` ${url}\``), file);
    const has = (from, fromPort, to, toPort) => wires.some((wire) => wire.fromId === from.id && wire.fromPort === fromPort && (!to || wire.toId === to.id) && wire.toPort === toPort);
    assert.ok(has(value, "LongURL", gate, "A") && has(motd, "Closed", gate, "Num") && has(gate, "Out", null, "LongURL"), file);
  }
});

test("the boards of the computer have the sizes of the parts", () => {
  const { boards } = parts.find(isWhole);
  const sizes = new Map(parts.filter((part) => !isWhole(part)).flatMap((part) => part.boards ?? []).map(({ name, width, height }) => [name, [width, height]]));
  for (const { name, width, height } of boards) if (sizes.has(name)) assert.deepEqual([width, height], sizes.get(name), name);
});

test("buttons look like the models of the original", () => {
  const LOOKS = {
    Power: ["#4a86e8", "POWER"], Reset: ["", "RESET"], Start: ["#46b96a", "POWER"], // "": the usual red
    // Of the MIDI player. The first one is "TOGGLE" in the game, which says less
    "Play / Pause": ["#4a86e8", "PLAY"], Stop: ["", "STOP"], Repeat: ["#4a86e8", "RESET"]
  };
  let count = 0;
  for (const { file, entities } of parts) {
    for (const { className, node, config } of entities) {
      if (className !== "gmod_wire_button" || !LOOKS[node.name]) continue;
      count += 1;
      assert.deepEqual([config.color, config.text], LOOKS[node.name], `${file}: ${node.name}`);
    }
  }
  assert.equal(count, 21);
});

test("chips of the parts are links to files", () => {
  for (const { file, ...blueprint } of parts) {
    const { chips, links } = countChips(readBlueprint(blueprint));
    assert.equal(links, chips, file);
    for (const { config } of blueprint.entities) if (config?.codeFile) assert.match(config.codeFile.path, /^alx_pc\/.+\.txt$/);
  }
});

for (const name of ["standalone/starfall/bmp_reader", "examples/starfall/bmp"]) test(`the Starfall chip of ${name} has all its codes, and the screen is linked to it`, { skip: NO_STARFALL }, async () => {
  const { file, ...blueprint } = getPart(name);
  const { world } = createTestCircuit(readCode, classes);
  await importBlueprint(world, readBlueprint(blueprint));
  const find = (name) => [...world.entities.values()].find(({ className }) => className === name);
  const chip = find("starfall_processor");
  assert.equal(find("starfall_screen").link, chip, file);
  const needed = Object.values(chip.files).flatMap((code) => [...code.matchAll(/^--@include[ \t]+(\S+)(?:[ \t]+as[ \t]+(\S+))?/gm)].map(([, path, name]) => name ?? path));
  assert.ok(needed.length > 5);
  for (const path of [chip.mainFile, ...needed]) assert.ok(chip.files[path], path);
  for (const [path, code] of Object.entries(chip.files)) {
    const url = new URL(`samples/starfall/${path}`, ROOT); // SafeNet is not there, it comes from its own address
    if (existsSync(url)) assert.equal(code, (await readFile(url, "utf8")).replaceAll("\r\n", "\n"), `${path}: the blueprint has an old code`);
  }
});

test("only the flash drive has something in its memory, and no disc comes along", () => {
  const full = parts.filter(({ entities }) => entities.some(({ dupeInfo }) => Object.keys(dupeInfo?.DHDD?.Memory ?? {}).length));
  assert.deepEqual(full.map(({ info }) => info.name), ["USB Flash Drive"]);
  for (const { file, entities } of parts) assert.ok(entities.every(({ className }) => className !== "gmod_wire_cd_disk"), file);
});

test("every part gets into a circuit with all its wires, ropes and boards", async () => {
  for (const { file, ...blueprint } of parts) {
    const { world } = createTestCircuit(readCode, classes);
    const { blueprint: whole, missing } = await loadLinkedCodes(readBlueprint(blueprint), readCode);
    const { errors, idMap } = await importBlueprint(world, whole);
    // The circuits of these tests have no Starfall, its chips only keep their codes there
    assert.deepEqual(errors.filter(({ error }) => error !== "Starfall is not installed"), [], file);
    const isEmpty = (id) => missing.includes(whole.entities.find((record) => record.id === id)?.config.codeFile?.path); // it has no ports
    const wires = whole.wires.filter(({ fromId, toId }) => !isEmpty(fromId) && !isEmpty(toId));
    const made = new Set([...world.wires.values()].map(({ fromId, fromPort, toId, toPort }) => [fromId, fromPort, toId, toPort].join()));
    for (const { fromId, fromPort, toId, toPort } of wires) {
      assert.ok(made.has([idMap.get(fromId), fromPort, idMap.get(toId), toPort].join()), `${file}: ${fromId}.${fromPort} > ${toId}.${toPort}`);
    }
    assert.equal(world.cables.getAll().length, blueprint.constraints?.length ?? 0, file);
    for (const { node } of blueprint.entities) if (node.board) assert.ok(blueprint.boards.some(({ id }) => id === node.board), file);
  }
});

test("cards for the slots of the motherboard and USB devices have the sizes that fit", () => {
  const getPlug = ({ entities }) => entities.find(({ className }) => className === "gmod_wire_plug");
  const [motherboard] = getPart("parts/motherboard").boards, [box] = getPart("parts/case").boards;
  const slots = getPart("parts/motherboard").entities.filter(({ config }) => /^pci/.test(config.connector)).map(({ node }) => node.position);
  slots.sort((a, b) => a.y - b.y);
  const pitch = Math.min(...slots.slice(1).map(({ y }, i) => y - slots[i].y));
  assert.ok(motherboard.width < box.width && motherboard.height < box.height);

  const cards = parts.filter((part) => !isWhole(part) && /^pci/.test(getPlug(part)?.config.connector) && part.boards);
  assert.equal(cards.length, 9);
  for (const card of cards) {
    const [{ width, height }] = card.boards, { x, y } = getPlug(card).node.position;
    assert.deepEqual([x, y], [0, 46], card.file);
    assert.ok(height < pitch && slots[0].x + 266 + width <= motherboard.width, `${card.file}: ${width}x${height}`); // 266: a socket and its gap
  }

  const [low, high] = getPart("parts/front_usb").entities.filter(({ config }) => config.connector === "usb").map(({ node }) => node.position.y).sort((a, b) => a - b);
  const devices = parts.filter((part) => !isWhole(part) && getPlug(part)?.config.connector === "usb" && !part.constraints);
  assert.equal(devices.length, 3);
  for (const { file, boards } of devices) assert.ok(boards[0].height < high - low, file);
});

test("a keyboard stays on its board when it is captured and shows all its ports", () => {
  const HEIGHT = 292; // of its card then, measured in Firefox
  let count = 0;
  for (const { file, entities, boards } of parts.filter((part) => !isWhole(part))) {
    for (const { node } of entities.filter(({ className }) => className === "gmod_wire_keyboard")) {
      count += 1;
      assert.ok(node.position.y + HEIGHT <= boards.find(({ id }) => id === node.board).height, file);
    }
  }
  assert.equal(count, 8);
});

test("the example of ALX PC has the same boards", { skip: !existsSync(new URL("nodes/alx_pc_boards.json", ROOT)) }, async () => {
  const example = JSON.parse(await readFile(new URL("nodes/alx_pc_boards.json", ROOT), "utf8"));
  const boards = new Map(parts.flatMap((part) => part.boards ?? []).map((board) => [board.name, board]));
  const getSize = ({ width, height }) => `${width}x${height}`;
  let count = 0;
  for (const board of example.boards) {
    if (!boards.has(board.name)) continue;
    count += 1;
    assert.equal(getSize(boards.get(board.name)), getSize(board), board.name);
  }
  assert.ok(count >= 18);
});

test("a link names a circuit of the site", () => {
  assert.deepEqual(readBlueprintLink("#blueprint=alx_pc/full_pc"), { site: "alx_pc/full_pc.json" });
  assert.deepEqual(readBlueprintLink("#blueprint=alx_pc%2Ffull_pc.json"), { site: "alx_pc/full_pc.json" });
  for (const hash of ["", "#", "#blueprint=", "#saved=", "#test=alx_pc/full_pc"]) assert.equal(readBlueprintLink(hash), null, hash);
});

test("a link to a saved circuit has its name, whatever is in it", () => {
  assert.equal(makeBlueprintLink({ saved: "Folder/My PC" }), "#saved=Folder/My%20PC");
  assert.equal(makeBlueprintLink({ site: "alx_pc/full_pc.json" }), "#blueprint=alx_pc/full_pc");
  assert.equal(makeBlueprintLink(null), "");
  for (const saved of ["Folder/My PC", "a+b & c=d #1 100%", "disc.json", "\u041f\u041a \ud83d\ude00"]) {
    assert.deepEqual(readBlueprintLink(new URL(makeBlueprintLink({ saved }), "http://localhost/nodes.html").hash), { saved });
  }
});
