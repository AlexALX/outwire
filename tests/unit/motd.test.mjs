// The message of the day: its text can be of anybody, and a circuit has only one.
import test from "node:test";
import assert from "node:assert/strict";

import { exportBlueprint, importBlueprint, readBlueprint } from "../../js/circuit/blueprint.js";
import { listDupeChanges } from "../../js/circuit/dupe/dupe_export.js";
import { readFileCircuit } from "../../js/circuit/dupe/dupe_file.js";
import { CONTRAPTION_CLASSES } from "../../js/contraptions/index.js";
import { MAX_MOTD_TEXT, normalizeMessage } from "../../js/contraptions/motd.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { encodeDupe, readDupeFile } from "../../js/libs/advdupe2.js";
import { parseMarkup, toPlainText } from "../../js/libs/text_markup.js";
import { isMessageHidden, setMessageHidden } from "../../js/ui/nodes/windows/hidden_messages.js";
import { createTestCircuit } from "./test_circuit.mjs";

const CLASSES = new Map([...ENTITY_CLASSES, ...CONTRAPTION_CLASSES]);
const createWorld = () => createTestCircuit({}, CLASSES).world;

/** A tree in a short form: "strong(bold)". */
const draw = (nodes) => nodes.map(({ tag, text, children }) => (tag === "span" && !children ? text : `${tag}(${text ?? draw(children ?? [])})`)).join("");
const read = (text) => draw(parseMarkup(text));
const listAll = (nodes) => nodes.flatMap((node) => [node, ...listAll(node.children ?? [])]);

test("texts get their formatting", () => {
  assert.equal(read("# A\n## B\n### C\n#### D"), "h3(A)h4(B)h5(C)p(#### D)");
  assert.equal(read("a **b *c* d** ~~e~~ `**f**`"), "p(a strong(b em(c) d) del(e) code(**f**))");
  assert.equal(read("one\ntwo\n\nthree"), "p(onebr()two)p(three)");
  assert.equal(read("- a\n* b\n1. c\n2) d\n\n- e"), "ul(li(a)li(b))ol(li(c)li(d))ul(li(e))");
  assert.equal(read("a\r\n---\r\nb"), "p(a)hr()p(b)");
  assert.equal(read("```\n# x\n  <b>\n```\ny"), "pre(# x\n  <b>)p(y)");
  assert.equal(read("```\nopen"), "pre(open)");
  assert.equal(read(""), "");
});

test("signs that format nothing stay as they are", () => {
  for (const text of ["2 * 3 * 4", "a ** b", "**", "`", "*a", "[a]", "[a](b", "snake_case_name", "#include", "-5"]) assert.equal(read(text), `p(${text})`, text);
  assert.equal(read("\\*a\\* \\# C:\\path"), "p(*a* # C:\\path)");
});

test("texts get colors, but nothing else gets into their style", () => {
  const colors = (text) => listAll(parseMarkup(text)).flatMap(({ attrs }) => attrs?.style ?? []);
  assert.equal(read("a [color=red]b **c**[/color] d"), "p(a span(b strong(c)) d)");
  assert.equal(read("# [color=#F80]Title[/color]\n- [COLOR=Blue]x[/COLOR]"), "h3(span(Title))ul(li(span(x)))");
  assert.deepEqual(colors("[color=red]a[/color] [color=#F80]b[/color] [color=#12abEF]c[/color]"), ["color: #f06060", "color: #ff8800", "color: #12abef"]);
  assert.equal(read("[color=red]a [color=blue]b[/color] c[/color]"), "p(span(a span(b) c))");
  const bad = ["[color=red]a", "a[/color]", "[color=]a[/color]", "[color=nothing]a[/color]", "[color=constructor]a[/color]", "[color=#ggg]a[/color]", "[color=#12345]a[/color]",
    "[color=red;position:fixed]a[/color]", "[color=url(https:x)]a[/color]", "[color=red\" onclick=\"x]a[/color]", "[color=var(--x)]a[/color]"];
  for (const text of bad) assert.deepEqual([colors(text), read(text)], [[], `p(${text})`], text);
  assert.equal(read("\\[color=red]a[/color]"), "p([color=red]a[/color])");
});

test("links lead only to web pages", () => {
  const [link] = parseMarkup("[here](https://example.com/a?b=\"c\")")[0].children;
  assert.deepEqual([link.tag, link.text, link.attrs.href], ["a", "here", "https://example.com/a?b=%22c%22"]);
  assert.deepEqual([link.attrs["data-hint"], link.attrs.rel], [link.attrs.href, "noopener noreferrer nofollow"]);
  assert.equal(read("see https://example.com/x, or"), "p(see a(https://example.com/x), or)");
  const bad = ["javascript:alert(1)", "JaVaScRiPt:alert`1`", "data:text/html,x", "file:///c:/x", "vbscript:x", "//example.com", "java\tscript:x", "blob:https://a.b/c"];
  for (const address of bad) assert.ok(!listAll(parseMarkup(`[x](${address})`)).some(({ tag, text }) => tag === "a" && text === "x"), address);
});

test("nothing of a text becomes HTML", () => {
  const known = new Set(["p", "h3", "h4", "h5", "ul", "ol", "li", "pre", "hr", "br", "span", "strong", "em", "del", "code", "a"]);
  const attack = "<img src=x onerror=alert(1)> **<script>alert(1)</script>** # <svg onload=x>\n- <a href='javascript:x'>\n[<b>](https://a.b/\"onclick=\"x)";
  for (const { tag, attrs } of listAll(parseMarkup(attack))) {
    assert.ok(known.has(tag), tag);
    assert.ok(!attrs || ["href,target,rel,data-hint", "style"].includes(Object.keys(attrs).join()));
  }
  assert.ok(read(attack).includes("<img src=x onerror=alert(1)>"));
});

test("texts made to be slow are read at once", () => {
  const start = performance.now();
  for (const part of ["*a ", "**a ", "[", "[a](", "`", "~~a", "**a*b~~", "\\", "h", "https://", "-", "[color=red]", "[color=red]a[/color]", "[/color]"]) {
    parseMarkup(part.repeat(MAX_MOTD_TEXT).slice(0, MAX_MOTD_TEXT));
  }
  assert.ok(performance.now() - start < 2000);
});

test("a message has a title, and damaged ones are empty", () => {
  assert.deepEqual(normalizeMessage({ title: " a\n b ", text: "x\r\ny" }), { title: "a b", text: "x\ny" });
  assert.deepEqual(normalizeMessage({ title: 5, text: {} }), { title: "", text: "" });
  assert.equal(normalizeMessage({ text: "x".repeat(MAX_MOTD_TEXT + 5) }).text.length, MAX_MOTD_TEXT);
});

test("a circuit has only one message, which blueprints keep and E2 does not see", async () => {
  const world = createWorld();
  const motd = await world.spawnEntity("motd", { config: { title: "Hello", text: "**x**" } });
  await assert.rejects(world.spawnEntity("motd"), /only one/);
  assert.equal(world.getSingle("motd"), motd);
  assert.equal(world.getSingle("gmod_wire_button"), null);
  assert.equal(world.entityWorld.get?.(motd.entIndex) ?? null, null);

  const blueprint = JSON.parse(JSON.stringify(exportBlueprint(world)));
  blueprint.entities.push({ id: "b", className: "gmod_wire_button" });
  const progress = [];
  const pasted = await importBlueprint(world, blueprint, { clearExisting: false, onProgress: (...counts) => progress.push(counts) });
  assert.deepEqual([pasted.importedCount, pasted.errors.length, progress.at(-1)], [1, 1, [4, 4]]);
  assert.equal(world.getSingle("motd"), motd);

  const other = createWorld();
  const { errors } = await importBlueprint(other, blueprint);
  assert.deepEqual(errors, []);
  assert.deepEqual(other.getSingle("motd").message, { title: "Hello", text: "**x**" });
  world.removeEntity(motd.id);
  assert.equal(world.getSingle("motd"), null);
});

test("a circuit can wait until its message is closed, and sees a change also if nobody has to read it", async () => {
  const world = createWorld(), tick = () => world.step(15);
  const add = async () => (await world.spawnEntity("motd", { config: { text: "x" } })).outputs.get("Closed");
  let isOpen = true;
  world.isMessageOpen = () => isOpen;
  const closed = await add();
  tick();
  assert.equal(closed.value, 0);
  isOpen = false;
  assert.equal(closed.value, 0, "only with the next tick");
  tick();
  assert.equal(closed.value, 1);
  isOpen = true;
  tick();
  assert.equal(closed.value, 1, "somebody reads it again");

  const other = createWorld(), { outputs } = await other.spawnEntity("motd"); // no page, or it is hidden
  assert.equal(outputs.get("Closed").value, 0);
  other.step(15);
  assert.equal(outputs.get("Closed").value, 1);
});

test("texts lose their formatting where only letters can be shown", () => {
  assert.equal(toPlainText("# A\n**b** [color=red]c[/color] `d`\ne\n- f\n- g\n\n1. h\n---\n[i](https://a.b/c) https://a.b/"),
    "A\n\nb c d\ne\n\n- f\n- g\n\n1. h\n\n---\n\ni (https://a.b/c) https://a.b/");
});

test("in the game the message is a Constant Value, and it comes back as it was", async () => {
  const world = createWorld(), text = `**x** C:\\new ${"word ".repeat(900)}end`;
  const motd = await world.spawnEntity("motd", { config: { title: "Hello", text }, node: { position: { x: 70, y: 80 } } });
  const button = await world.spawnEntity("gmod_wire_button", { config: { toggle: true } });
  assert.ok(world.connect(motd.id, "Closed", button.id, "Set"));
  const changes = listDupeChanges(world, null);
  assert.deepEqual([changes.groups.added.length, changes.skipped], [2, []]);

  const reopen = async (dupe) => {
    const bytes = encodeDupe(dupe), { blueprint, summary } = readFileCircuit(readDupeFile(bytes), { name: "a.txt", bytes }, CLASSES, "a"), back = createWorld();
    const { errors } = await importBlueprint(back, readBlueprint(blueprint));
    assert.deepEqual([errors, summary.lostWires], [[], []]);
    return back;
  };
  const listGroups = (changed) => Object.entries(listDupeChanges(changed, changed.dupeFile).groups).flatMap(([group, { length }]) => (length ? [[group, length]] : []));
  const find = (dupe, className) => Object.entries(dupe.Entities).find(([, { Class }]) => Class === className);

  const dupe = changes.apply(new Set(["added"])), [index, value] = find(dupe, "gmod_wire_value"), [closed, shown] = Object.values(value.value);
  assert.deepEqual([closed, shown.DataType, value.EntityMods.WireName.name], [{ DataType: "NORMAL", Value: "1" }, "STRING", "Hello"]);
  assert.ok(shown.Value.startsWith("x C:\\\\new word") && shown.Value.endsWith("end") && shown.Value.split("\n").every((line) => line.length <= 90));
  const { Src, SrcId } = find(dupe, "gmod_wire_button")[1].EntityMods.WireDupeInfo.Wires.Set;
  assert.deepEqual([String(Src), SrcId], [index, "1"]);

  const back = await reopen(dupe), again = back.getSingle("motd");
  assert.deepEqual([again.config, back.nodes.get(again.id).position, back.nodes.size], [{ title: "Hello", text }, { x: 70, y: 80 }, 2]);
  assert.deepEqual([...back.wires.values()].map(({ fromId, fromPort, toPort }) => [fromId, fromPort, toPort]), [[again.id, "Closed", "Set"]]);
  assert.deepEqual(listGroups(back), []);

  again.setMessage({ title: "", text: "new" });
  assert.deepEqual(listGroups(back), [["settings", 1]]);
  const changed = listDupeChanges(back, back.dupeFile).apply(new Set(["settings"]));
  assert.equal(Object.values(find(changed, "gmod_wire_value")[1].value)[1].Value, "new");
  assert.deepEqual((await reopen(changed)).getSingle("motd").config, { title: "", text: "new" });

  // A player has copied it in the game: there can be only one message
  changed.Entities[900] = structuredClone(find(changed, "gmod_wire_value")[1]);
  const copied = await reopen(changed);
  assert.deepEqual([...copied.nodes.values()].map(({ entity }) => entity.className).sort(), ["gmod_wire_button", "gmod_wire_value", "motd"]);
  assert.deepEqual(listGroups(copied), []);
});

test("a hidden message comes back with another text", () => {
  const saved = new Map();
  globalThis.localStorage = { getItem: (key) => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) };
  try {
    const message = { title: "Hello", text: "x" };
    assert.equal(isMessageHidden(message), false);
    setMessageHidden(message, true);
    setMessageHidden(message, true);
    assert.deepEqual([isMessageHidden(message), isMessageHidden({ ...message, text: "y" })], [true, false]);
    assert.ok(![...saved.values()].join().includes("Hello")); // only its hash
    setMessageHidden(message, false);
    assert.equal(isMessageHidden(message), false);
    for (const key of saved.keys()) saved.set(key, "{damaged");
    assert.equal(isMessageHidden(message), false);
  } finally {
    delete globalThis.localStorage;
  }
});
