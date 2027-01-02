// Starfall chips in a circuit, js/entities/starfall_processor.js: ports, wires to E2 and other components, wirelinks, cells and blueprints.
// It needs `npm run fetch-sf`, without the files of StarfallEx nothing is checked here.
import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { CircuitWorld } from "../../js/circuit/circuit_world.js";
import { exportBlueprint, importBlueprint } from "../../js/circuit/blueprint.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { canRunLua } from "../../js/glua/lua_addon.js";
import { Starfall } from "../../js/starfallex/starfall.js";
import { loadLua, loadScripts, NO_STARFALL as skip } from "./test_starfall.mjs";

async function start(t) {
  const registry = createCoreRegistry();
  const errors = [], printed = [], events = [];
  const starfall = new Starfall({ world: registry.world, loadLua, loadScripts, onError: (text) => errors.push(text) });
  t.after(() => starfall.close());
  // Texts for the chat, which the client shows one tick later. Notes of errors are "center"
  registry.world.chat.subscribeOutput((output) => output.destination === "chat" && printed.push(output));
  const loadInclude = () => {
    throw new Error("no files");
  };
  const world = new CircuitWorld(ENTITY_CLASSES, { e2: { registry, loadInclude }, starfall });
  world.subscribe((event) => events.push(event));
  const addStarfall = (code) => world.spawnEntity("starfall_processor", { config: { files: { "main.txt": `--@server\n${code}` }, mainFile: "main.txt" } });
  const addE2 = (code) => world.spawnEntity("gmod_wire_expression2", { config: { code } });
  const tick = (count = 1) => {
    for (let i = 0; i < count; i += 1) registry.world.clock.step(15);
  };
  const out = (ent, name = "Out") => ent.outputs.get(name).value;
  return { registry, starfall, world, errors, printed, events, addStarfall, addE2, tick, out };
}

test("the code makes ports, and wires bring values to both sides", { skip }, async (t) => {
  const { world, errors, addStarfall, addE2, out } = await start(t);
  const chip = await world.spawnEntity("starfall_processor");
  assert.deepEqual([[...chip.inputs.keys()], [...chip.outputs.keys()], chip.getName()], [["A", "B"], ["Out"], "NodeChip"]);
  const a = await addE2("@outputs X Y\nX = 2\nY = 3");
  const b = await addE2("@inputs In\n@outputs Out\nOut = In * 10");
  world.connect(a.id, "X", chip.id, "A");
  world.connect(a.id, "Y", chip.id, "B");
  world.connect(chip.id, "Out", b.id, "In");
  assert.equal(out(b), 50);
  const late = await addStarfall(`wire.adjustPorts({ X = "number" }, { Out = "string" })
    hook.add("input", "x", function(name, value) wire.ports.Out = name .. value end)`);
  world.connect(a.id, "X", late.id, "X");
  assert.equal(out(late), "X2");
  assert.deepEqual(errors, []);
});

test("the card shows the CPU time of both sides", { skip }, async (t) => {
  const { world, addStarfall, tick } = await start(t);
  const getTexts = (chip) => chip.renderCardPreview().children.map(({ text }) => text);
  const spin = "hook.add('think', 'x', function() local x = 0 for i = 1, 20000 do x = x + i end end)";
  const chip = await addStarfall(spin);
  tick(40);
  const [server, client] = getTexts(chip);
  assert.match(server, /^Server CPU: [1-9]\d*us, \d+%$/);
  assert.match(client, /^Client CPU: (None|0us, 0%)$/);
  assert.equal(getTexts(chip)[0], server);
  await chip.upload(world, { "main.txt": `--@client\n${spin}` }, "main.txt");
  tick(40);
  assert.match(getTexts(chip)[1], /^Client CPU: [1-9]\d*us, \d+%$/);
  await chip.upload(world, { "main.txt": "--@server\ntimer.simple(0.1, function() nothing() end)" }, "main.txt");
  assert.match(getTexts(chip)[0], /^Server CPU: \d+us, \d+%$/);
  tick(20);
  assert.match(getTexts(chip)[0], /^Server CPU: Errored \d+us, \d+%$/);
});

test("all types of values", { skip }, async (t) => {
  const { world, errors, addStarfall, addE2, out, tick } = await start(t);
  const from = await addE2(`@outputs N S:string V:vector A:angle V2:vector2 E:entity R:array T:table W:wirelink
    N = 1.5, S = "text", V = vec(1, 2, 3), A = ang(10, 20, 30), V2 = vec2(4, 5), E = owner(), W = entity():wirelink()
    R = array(1, "two", vec(3, 4, 5)), T = table("a" = 1, "b" = table("c" = "deep")), T[2, string] = "second"`);
  const types = { N: "number", S: "string", V: "vector", A: "angle", V2: "vector2", E: "entity", R: "array", T: "table", W: "wirelink" };
  const list = Object.entries(types).map(([name, type]) => `${name} = "${type}"`).join(", ");
  const noLinks = list.replace(/, W = .*$/, ""); // Starfall has no outputs with a wirelink
  const through = await addStarfall(`wire.adjustPorts({ ${list} }, { ${noLinks}, Info = "string" })
    hook.add("input", "x", function(name, value)
      if name ~= "W" then wire.ports[name] = value end
      if name == "T" and value.b then -- without a wire it starts empty
        wire.ports.Info = value.b.c .. value[2] end
    end)`);
  const to = await addE2(`@inputs N S:string V:vector A:angle V2:vector2 E:entity R:array T:table W:wirelink
@outputs Out:string
Out = N + S + toString(V) + toString(A) + toString(V2) + E:name() + R:count() + R[2, string] + toString(R[3, vector]) + T["b", table]["c", string] + T[2, string]`);
  for (const name of Object.keys(types)) {
    tick(); // an output can only trigger a few times in one
    world.connect(from.id, name, through.id, name);
    if (name !== "W") world.connect(through.id, name, to.id, name);
  }
  assert.equal(out(through, "Info"), "deepsecond");
  assert.equal(out(to), "1.5textvec(1,2,3)ang(10,20,30)[4,5]Player3twovec(3,4,5)deepsecond");
  assert.deepEqual(errors, []);
});

test("wirelinks read and write other entities and their cells", { skip }, async (t) => {
  const { world, errors, printed, addStarfall, addE2, out, tick } = await start(t);
  const other = await addE2(`@inputs Number Text:string\n@outputs Sum Name:string
    Sum = Number + 1, Name = Text + "!"
    event readCell(Address) { hispeedReturnValue(Address * 2) }
    event writeCell(Address, Value) { Sum = Address + Value }`);
  other.setSpecialOutput("Wirelink", true);
  const chip = await addStarfall(`wire.adjustInputs({ "Link" }, { "wirelink" })
    hook.add("input", "x", function(_, wl)
      if not wl:isValid() then return end
      wl.Number = 4 wl.Text = "hi"
      print(wl.Sum, wl.Name, wl[21], #wl:inputs(), wl:inputs()[1], wl:outputs()[2], wl:inputType("Text"), wl:isWired("Number"), wl:entity():getClass())
      wl[100] = 5
    end)
    hook.add("readcell", "r", function(address) return address + 0.5 end)
    hook.add("writecell", "w", function(address, value) print("cell", address, value) end)`);
  world.connect(other.id, "Wirelink", chip.id, "Link");
  assert.equal(chip.lastError, "");
  tick();
  assert.equal(printed[0].text.replaceAll("\t", " "), "5 hi! 42 2 Number Name STRING false gmod_wire_expression2");
  assert.equal(out(other, "Sum"), 105);
  chip.setSpecialOutput("Wirelink", true);
  const reader = await addE2("@inputs W:wirelink\n@outputs Out\nOut = W[7]\nif(W) { W[3] = 9 }");
  world.connect(chip.id, "Wirelink", reader.id, "W");
  assert.equal(out(reader), 7.5);
  tick();
  assert.equal(printed.at(-1).text.replaceAll("\t", " "), "cell 3 9");
  assert.deepEqual(errors, []);
});

test("a chip makes and removes wires, and knows them", { skip }, async (t) => {
  const { world, errors, printed, addStarfall, addE2, tick } = await start(t);
  const source = await addE2("@name Source\n@outputs X\nX = 7");
  const target = await addE2("@name Target\n@inputs Y\n@outputs Out\nOut = Y");
  const chip = await addStarfall(`local a, b = entity(${source.entIndex}), entity(${target.entIndex})
    wire.create(b, a, "Y", "X")
    print(wire.isConnected(b, "Y"), wire.getInputSource(b, "Y") == a, wire.getOutputTargets(a, "X")[1].Name, wire.readOutput(b, "Out"))
    wire.delete(b, "Y")
    print(wire.isConnected(b, "Y"), wire.readOutput(b, "Out"))
    wire.setComponentName(b, "named")`);
  assert.equal(chip.lastError, "");
  tick();
  assert.deepEqual(printed.map(({ text }) => text.replaceAll("\t", " ")), ["true true Y 7", "false 0"]);
  assert.equal(target.wireName, "named");
  assert.equal(world.wires.size, 0);
  assert.deepEqual(errors, []);
});

test("new ports keep their wires, others lose them", { skip }, async (t) => {
  const { world, events, addStarfall, addE2, out } = await start(t);
  const source = await addE2("@outputs X Y\nX = 7\nY = 8");
  const code = (inputs) => `--@server\nwire.adjustPorts({ ${inputs} }, { Out = "number" }) wire.ports.Out = wire.ports.A`;
  const chip = await addStarfall(code(`A = "number", B = "number"`));
  world.connect(source.id, "X", chip.id, "A");
  world.connect(source.id, "Y", chip.id, "B");
  events.length = 0;
  await chip.upload(world, { "main.txt": code(`A = "number", C = "number"`) }, "main.txt");
  await null;
  assert.equal(out(chip), 7);
  assert.deepEqual([...world.wires.values()].map(({ toPort }) => toPort), ["A"]);
  assert.equal(events.filter(({ type }) => type === "entity:ports-changed").length, 1);
});

test("errors are shown by the chip that has them", { skip }, async (t) => {
  const { world, printed, errors, addStarfall, tick } = await start(t);
  await assert.rejects(addStarfall("local a = nil + 1"), /main\.txt:2: attempt to perform arithmetic/);
  const chip = await addStarfall(`timer.simple(0.02, function() error("late") end) print(Color(255, 0, 0), "red", 5) printConsole("x")`);
  tick(5);
  assert.match(chip.lastError, /main\.txt:2: late/);
  assert.match(chip.lastTraceback, /stack traceback/);
  assert.deepEqual(printed.map(({ text }) => text), ["red\t5"]);
  assert.deepEqual(printed[0].segments.find(({ text }) => text.includes("red")).color, [255, 0, 0]);
  await chip.upload(world, { "main.txt": `--@name Good\n--@server\nprint("runs")` }, "main.txt");
  tick();
  assert.deepEqual([chip.lastError, chip.getName(), printed.at(-1).text], ["", "Good", "runs"]);
  assert.deepEqual(errors, []);
});

test("Use runs the hook of the chip once", { skip }, async (t) => {
  const { world, printed, addStarfall, tick } = await start(t);
  const chip = await addStarfall(`hook.add("starfallused", "x", function(ply, ent) print(ply == owner(), ent == chip()) end)`);
  await chip.performAction("use", null, { world });
  tick();
  assert.deepEqual(printed.map(({ text }) => text.replaceAll("\t", " ")), ["true true"]);
});

test("wires in a circle of both languages come to an end", { skip }, async (t) => {
  const { world, addStarfall, addE2, tick, errors } = await start(t);
  const chip = await addStarfall(`wire.adjustPorts({ A = "number" }, { Out = "number" })
    hook.add("input", "x", function(_, value) wire.ports.Out = value + 1 end)`);
  const e2 = await addE2("@inputs In\n@outputs Out\nOut = In + 1");
  world.connect(chip.id, "Out", e2.id, "In");
  world.connect(e2.id, "Out", chip.id, "A");
  tick(3);
  assert.ok(chip.outputs.get("Out").value < 200);
  assert.deepEqual([errors, chip.lastError], [[], ""]);
});

test("blueprints keep codes, ports and wires", { skip }, async (t) => {
  const first = await start(t);
  const source = await first.addE2("@outputs X\nX = 7");
  const chip = await first.addStarfall(`wire.adjustPorts({ A = "number" }, { Out = "number" })
    hook.add("input", "x", function(_, value) wire.ports.Out = value * 2 end)`);
  first.world.connect(source.id, "X", chip.id, "A");
  const blueprint = JSON.parse(JSON.stringify(exportBlueprint(first.world)));
  const second = await start(t);
  await importBlueprint(second.world, blueprint);
  const pasted = [...second.world.entities.values()].find(({ className }) => className === "starfall_processor");
  assert.deepEqual([pasted.files, pasted.lastError], [chip.files, ""]);
  assert.equal(second.world.wires.size, 1);
  assert.equal(pasted.outputs.get("Out").value, 14);
});

test("without Starfall a chip keeps its code and ports", async () => {
  const registry = createCoreRegistry();
  const world = new CircuitWorld(ENTITY_CLASSES, { e2: { registry } });
  const chip = await world.spawnEntity("starfall_processor", { deferCompile: true, ports: { inputs: [["A", "n"]], outputs: [["Out", "s"]] } });
  assert.match((await chip.finishDupePaste({ world })).error, /not installed/);
  assert.deepEqual(chip.getDupeSpawnData().ports, { inputs: [["A", "n"]], outputs: [["Out", "s"]] });
  assert.ok(chip.getDupeSpawnData().config.files.main);
});

test("a browser without WebAssembly or its exceptions only keeps the codes", async (t) => {
  const registry = createCoreRegistry(), { WebAssembly } = globalThis;
  t.after(() => { globalThis.WebAssembly = WebAssembly; });
  const noLoad = async () => assert.fail("nothing has to be loaded");
  const starfall = new Starfall({ world: registry.world, loadLua: noLoad, loadScripts: noLoad });
  const world = new CircuitWorld(ENTITY_CLASSES, { e2: { registry }, starfall });
  assert.equal(canRunLua(), true);
  // Safari 15 only refuses instances, because of the Content-Security-Policy
  const { Module, Exception } = WebAssembly, refusing = { instantiate() {}, Module, Exception, Instance: class { constructor() { throw new WebAssembly.CompileError("Refused"); } } };
  for (const old of [undefined, { instantiate() {} }, refusing]) {
    globalThis.WebAssembly = old;
    assert.equal(canRunLua(), false);
    const chip = await world.spawnEntity("starfall_processor");
    assert.match(chip.lastError, /cannot run in this browser/);
    await chip.upload(world, { "a.txt": "print(1)" }, "a.txt");
    assert.deepEqual([chip.files, chip.valid], [{ "a.txt": "print(1)" }, true]);
    assert.match(chip.lastError, /cannot run in this browser/);
    const e2 = await world.spawnEntity("gmod_wire_expression2", { config: { code: "@outputs A\nA = 2" } });
    assert.equal(e2.outputs.get("A").value, 2); // E2 does not need it
  }
});

test("codes are checked without running them", { skip }, async (t) => {
  const { starfall, printed } = await start(t);
  await starfall.start();
  assert.equal(starfall.check({ "main.txt": "print(1)" }), "");
  assert.match(starfall.check({ "main.txt": "print(1)", "a/b.txt": "\nx = = 1" }), /^SF:a\/b\.txt:2: /);
  assert.match(starfall.check({ "main.txt": "--@server\n--@client" }), /^In file main\.txt:.*Conflicting/);
  assert.equal(starfall.check({ "main.txt": "", "data.txt": "((" }, ["data.txt"]), "");
  assert.equal(printed.length, 0);
});

const LISTENER = `for _, name in ipairs({ "componentlinked", "componentunlinked" }) do
    hook.add(name, "x", function(ent) print(name, ent:getClass(), ent:entIndex()) end)
  end
  hook.add("starfallused", "x", function(ply, ent) print("used", ent:getClass()) end)
  hook.add("dupefinished", "x", function(list) print("dupefinished", table.count(list), getUserdata()) end)`;
const getTexts = (printed) => printed.map(({ text }) => text.replaceAll("\t", " "));

test("screens and HUDs are the original entities, linked to a chip", { skip }, async (t) => {
  const { world, errors, printed, addStarfall, tick } = await start(t);
  const chip = await addStarfall(LISTENER);
  const [screen, hud] = [await world.spawnEntity("starfall_screen"), await world.spawnEntity("starfall_hud")];
  await screen.performAction("use", null, { world }); // not linked
  await screen.performAction("link", chip.id, { world });
  hud.linkTo(chip);
  assert.deepEqual([screen.link, hud.link], [chip, chip]);
  await screen.performAction("use", null, { world });
  assert.match(JSON.stringify(hud.renderCardPreview()), /Linked to/);
  assert.equal(screen.renderCardPreview().tag, "canvas");
  await screen.performAction("unlink", null, { world });
  assert.equal(screen.link, null);
  // A script does it by itself too
  await chip.upload(world, { "main.txt": `--@server\nentity(${screen.entIndex}):linkComponent(chip())` }, "main.txt");
  assert.deepEqual([chip.lastError, screen.link], ["", chip]);
  world.removeEntity(chip.id);
  assert.equal(screen.link, null);
  tick();
  assert.deepEqual(getTexts(printed), [
    `componentlinked starfall_screen ${screen.entIndex}`, `componentlinked starfall_hud ${hud.entIndex}`, "used starfall_screen",
    `componentunlinked starfall_screen ${screen.entIndex}`
  ]);
  assert.deepEqual(errors, []);
});

test("a blueprint has links and what a chip has saved, and the chip hears that it is complete", { skip }, async (t) => {
  const first = await start(t);
  const chip = await first.addStarfall(`if getUserdata() == "" then setUserdata("kept\\0\\255") end\n${LISTENER}`);
  const screen = await first.world.spawnEntity("starfall_screen");
  screen.linkTo(chip);
  const blueprint = JSON.parse(JSON.stringify(exportBlueprint(first.world)));
  blueprint.entities.reverse(); // the screen comes before its chip
  const second = await start(t);
  const { errors } = await importBlueprint(second.world, blueprint);
  const [newScreen, newChip] = ["starfall_screen", "starfall_processor"].map((name) => [...second.world.entities.values()].find(({ className }) => className === name));
  assert.equal(newScreen.link, newChip);
  assert.equal(newChip.userdata, chip.userdata);
  second.tick();
  assert.deepEqual(getTexts(second.printed).map((text) => text.replace(/\0.*/, "")), [`componentlinked starfall_screen ${newScreen.entIndex}`, "dupefinished 2 kept"]);
  assert.deepEqual([errors, second.errors], [[], []]);
  // Undo brings a removed chip back to its screen
  const record = JSON.parse(JSON.stringify({ entities: exportBlueprint(second.world).entities.filter(({ id }) => id === newChip.id) }));
  record.entities[0].entIndex = newChip.entIndex;
  second.world.removeEntity(newChip.id);
  await importBlueprint(second.world, record, { clearExisting: false, keepNumbers: true });
  assert.equal(newScreen.link?.id, newChip.id);
  second.tick();
  assert.equal(getTexts(second.printed).filter((text) => text.startsWith("componentlinked")).length, 2);
});

test("without Starfall a screen keeps its link", async () => {
  const registry = createCoreRegistry();
  const world = new CircuitWorld(ENTITY_CLASSES, { e2: { registry } });
  const chip = await world.spawnEntity("starfall_processor", { deferCompile: true });
  const screen = await world.spawnEntity("starfall_screen");
  screen.linkTo(chip);
  assert.deepEqual(screen.buildDupeInfo(), { SFLink: { link: chip.id } });
  const { errors } = await importBlueprint(world, JSON.parse(JSON.stringify(exportBlueprint(world))));
  assert.match(errors[0].error, /not installed/);
  assert.equal([...world.entities.values()].find(({ className }) => className === "starfall_screen").link.className, "starfall_processor");
});
