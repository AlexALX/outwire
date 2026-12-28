// Parts of the nodes page around its canvas: what is remembered of its view, the lists of components and nodes.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { CONTRAPTION_CLASSES } from "../../js/contraptions/index.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { COMPONENT_GROUPS, describePart, describeSitePart, getComponentKind } from "../../js/ui/nodes/component_kinds.js";
import { drawHeader } from "../../js/ui/common/dialog.js";
import { cleanFolderPath } from "../../js/ui/common/folder_tree.js";
import { drawIcon } from "../../js/ui/common/icons.js";
import { matchesSearch } from "../../js/ui/common/search.js";
import { drawComponents, drawNodes } from "../../js/ui/nodes/page/component_list.js";
import { PRESETS, readViewSettings } from "../../js/ui/nodes/page/view_settings.js";

test("a missing or damaged view gives the defaults", () => {
  const defaults = readViewSettings(null);
  assert.equal(defaults.library, true);
  assert.equal(defaults.names, false);
  assert.equal(defaults.uiText, "m");
  for (const text of ["", "{", "null", "7", '{"library":"no","uiText":"xl","tab":1,"inspectorWidth":-5}']) assert.deepEqual(readViewSettings(text), defaults, text);

  const saved = { ...defaults, library: false, names: true, uiText: "s", cardText: "l", tab: "nodes", inspectorWidth: 480 };
  assert.deepEqual(readViewSettings(JSON.stringify({ ...saved, other: 1 })), saved);
});

test("layouts only have settings that exist", () => {
  const known = Object.keys(readViewSettings(null));
  for (const { view } of Object.values(PRESETS)) assert.deepEqual(Object.keys(view).filter((key) => !known.includes(key)), []);
});

test("every component has a group and an icon of its own", () => {
  const usual = drawIcon("no such icon");
  for (const [className, { spawnable }] of [...ENTITY_CLASSES, ...CONTRAPTION_CLASSES]) {
    const { group, icon } = getComponentKind(className);
    assert.ok(COMPONENT_GROUPS[group], className);
    if (spawnable !== false && className !== "prop_physics") assert.notEqual(drawIcon(icon), usual, className);
  }
});

test("every window has a picture that exists", () => {
  const usual = drawIcon("no such icon");
  const folder = new URL("../../js/ui/", import.meta.url);
  const sources = readdirSync(folder, { recursive: true }).filter((name) => name.endsWith(".js"))
    .map((name) => [name, readFileSync(new URL(name.replaceAll("\\", "/"), folder), "utf8")]);
  const icons = sources.flatMap(([name, text]) => [...text.matchAll(/\bdraw(?:Header\(\{ icon: |Icon\()"(\w+)"/g)].map(([, icon]) => [name, icon]));
  assert.ok(icons.length > 10);
  for (const [name, icon] of icons) assert.notEqual(drawIcon(icon), usual, `${icon} in ${name}`);
});

test("the header of a window has a title, a color and a cross", () => {
  const html = drawHeader({ icon: "chip", title: "Code", note: "chip 5", tone: "e2", content: "<i></i>" });
  assert.match(html, /data-kind="e2"/);
  assert.match(html, /<strong>Code<\/strong><small>chip 5<\/small>/);
  assert.match(html, /<i><\/i>\s*<button type="button" class="window-close" data-close=""/);
  assert.match(drawHeader({ icon: "chip", close: 'data-action="close"' }), /class="window-close" data-action="close"/);
});

const getTitles = (html) => [...html.matchAll(/<(h4|span)>(.*?)<\/\1>/g)].map(([, , title]) => title);

test("components are found by their title, class and description", () => {
  const components = [{ id: "gmod_wire_plug", title: "Wire Plug" }, { id: "cable", title: "Cable" }, { id: "gmod_wire_gate", title: "Gate" }];
  assert.deepEqual(getTitles(drawComponents(components, "")), ["Logic", "Gate", "Connections", "Wire Plug", "Cable"]);
  assert.deepEqual(getTitles(drawComponents(components, "PLUG wire")), ["Connections", "Wire Plug"]);
  assert.deepEqual(getTitles(drawComponents(components, "rope")), ["Connections", "Cable"]);
  assert.equal(drawComponents(components, "nothing"), "");
  assert.equal(matchesSearch("Wire Plug", "pl wi"), true);
});

test("saved parts are listed after the components, whatever their names are", () => {
  const parts = [{ name: "GPU <1>", nodes: 12 }, { name: "gmod_wire_gate", nodes: 1 }].map(describePart);
  const components = [{ id: "gmod_wire_gate", title: "Gate" }, ...parts];
  const html = drawComponents(components, "");
  assert.deepEqual(getTitles(html), ["Logic", "Gate", "My parts", "GPU &lt;1&gt;", "gmod_wire_gate"]);
  assert.match(html, /data-component="part:GPU &lt;1&gt;" data-kind="part">[^]*?<small>12 nodes<\/small>/);
  assert.match(html, /data-component="gmod_wire_gate" data-kind="logic">[^]*?<small>Logic, math and more<\/small>/);
  assert.deepEqual(getTitles(drawComponents(components, "gpu")), ["My parts", "GPU &lt;1&gt;"]);
});

test("the library has trees of folders with own parts and with those of the site, a search and the palette have lists", () => {
  const parts = [{ file: "alx_pc/parts/gpu.json", name: "GPU", nodes: 5 }, { file: "alx_pc/cables/hdmi.json", name: "HDMI Cable", nodes: 2 }];
  const own = [{ name: "Power/Small/Boost", nodes: 1 }, { name: "Mine", nodes: 1 }, { name: "Cables/HDMI", nodes: 2 }];
  const components = [...parts.map(describeSitePart), { id: "gmod_wire_gate", title: "Gate" }, ...own.map(describePart)];
  assert.deepEqual(getTitles(drawComponents(components, "")), ["Logic", "Gate", "My parts", "Mine", "My parts / Cables", "HDMI",
    "My parts / Power / Small", "Boost", "ALX PC / Cables", "HDMI Cable", "ALX PC / Parts", "GPU"]);
  assert.deepEqual(getTitles(drawComponents(components, "hdmi", () => false)), ["My parts / Cables", "HDMI", "ALX PC / Cables", "HDMI Cable"]);

  const open = ["Cables/", "site-part:alx_pc/Parts/", "gone/"];
  const tree = drawComponents(components, "", (folder) => open.includes(folder));
  const folders = [...tree.matchAll(/<details data-folder="(.*?)"( open)?>[^]*?<small>(\d+)<\/small>/g)].map(([, folder, isOpen, count]) => [folder, Boolean(isOpen), Number(count)]);
  assert.deepEqual(folders, [["Cables/", true, 1], ["Power/", false, 1], ["Power/Small/", false, 1],
    ["site-part:alx_pc/Cables/", false, 1], ["site-part:alx_pc/Parts/", true, 1]]);
  assert.ok(tree.indexOf("<span>Mine</span>") < tree.indexOf("<details"), "parts without a folder are the first");
  assert.match(tree, /data-component="site-part:alx_pc\/parts\/gpu.json" data-kind="site">/);
  assert.match(tree, /data-component="part:Power\/Small\/Boost"[^]*?<span>Boost<\/span>/);
});

test("a path that the user has typed only has names in it", () => {
  assert.equal(cleanFolderPath("  Power /  My   Boost "), "Power/My Boost");
  assert.equal(cleanFolderPath("/a//../b.c/."), "a/b.c");
  assert.equal(cleanFolderPath(" / "), "");
  assert.equal(cleanFolderPath(null), "");
});

test("nodes are listed by their boards", () => {
  const node = (id, title, board = "") => ({ id, title, board, note: "Button", icon: "button", color: "input" });
  const nodes = [node("a", "Power"), node("b", "<Reset>", "Case"), node("c", "CPU", "Board")];
  assert.deepEqual(getTitles(drawNodes(nodes, "")), ["Board", "CPU", "Case", "&lt;Reset&gt;", "Not on a board", "Power"]);
  assert.deepEqual(getTitles(drawNodes(nodes.slice(0, 1), "")), ["Nodes", "Power"]);
  assert.deepEqual(getTitles(drawNodes(nodes, "case")), ["Case", "&lt;Reset&gt;"]);
  assert.equal(getTitles(drawNodes(nodes, "", 2)).length, 4);
});
