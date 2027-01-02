// E2 chips that run the original code of Wiremod, js/wiremod/. It needs `npm run fetch-wire`, without its files nothing is checked here.
import test from "node:test";
import assert from "node:assert/strict";
import { exportBlueprint, importBlueprint } from "../../js/circuit/blueprint.js";
import { createMemoryFiles } from "../../js/libs/memory_files.js";
import { createLuaCircuit, NO_WIREMOD } from "./test_wiremod.mjs";

const skip = NO_WIREMOD;
const out = (entity, name = "Out") => entity.outputs.get(name)?.value;
const plain = (value) => JSON.parse(JSON.stringify(value));

test("a chip has its ports, its name and reacts to wires", { skip }, async (t) => {
  const { world, chip, step, problems } = createLuaCircuit(t);
  const first = await chip("@name First\n@outputs Out\n@persist N\ninterval(15)\nN++\nOut = N");
  const second = await chip("@name Second\n@inputs A\n@outputs Out Twice\nOut = A * 2\nTwice = ~A");
  world.connect(first.id, "Out", second.id, "A");
  assert.equal(out(second), 2);
  step(10);
  assert.ok(out(first) > 5);
  assert.equal(out(second), out(first) * 2);
  assert.equal(out(second, "Twice"), 1);
  assert.equal(second.getName(), "Second");
  assert.ok(second.chip.isRunning);
  assert.ok(second.renderCardPreview());
  assert.deepEqual(problems, []);
});

test("a later start keeps what the preprocessor has made of files, but not of those that have changed", { skip }, async (t) => {
  const path = "entities/gmod_wire_expression2/core/number.lua";
  const getValue = async (changeScripts) => {
    const { chip, problems } = createLuaCircuit(t, { changeScripts });
    const entity = await chip("@outputs Out\nOut = round(2.4)");
    assert.deepEqual([entity.lastError, problems], ["", []]);
    return out(entity);
  };
  const change = (scripts) => scripts.set(path, `${scripts.get(path)}\ne2function number round(number value)\n\treturn 99\nend\n`);
  assert.deepEqual([await getValue(), await getValue(change), await getValue()], [2, 99, 2]);
});

test("all types of values go over wires", { skip }, async (t) => {
  const { world, chip, step, problems } = createLuaCircuit(t);
  const types = {
    S: ["string", '"a" + toChar(200)'], V: ["vector", "vec(1,2,3)"], V2: ["vector2", "vec2(4,5)"], V4: ["vector4", "vec4(1,2,3,4)"], G: ["angle", "ang(1,2,3)"],
    Q: ["quaternion", "quat(1,2,3,4)"], C: ["complex", "comp(1,2)"], M: ["matrix", "identity()"], M2: ["matrix2", "identity2()"], M4: ["matrix4", "identity4()"],
    E: ["entity", "entity()"], R: ["array", 'array(1,"b",vec(1,2,3))'], T: ["table", 'table("x"=1,"y"=table(7,8),"q"=quat(5,6,7,8))']
  };
  const ports = Object.entries(types).map(([name, [type]]) => `${name}:${type}`).join(" ");
  const from = await chip(`@outputs ${ports}\n${Object.entries(types).map(([name, [, value]]) => `${name} = ${value}`).join("\n")}`);
  const to = await chip(`@inputs ${ports}\n@outputs Text:string Json:string\n@trigger all
    Text = S + "|" + toString(V) + toString(V2) + toString(V4) + toString(G) + toString(Q) + toString(C) + M:element(3,3) + M2:element(2,2) + M4:element(4,4) + E:id()
    Json = R[1,number] + R[2,string] + R[3,vector]:toString() + T["x",number] + T["y",table][2,number] + T["q",quaternion]:toString()`);
  for (const name of Object.keys(types)) {
    world.connect(from.id, name, to.id, name);
    step(); // WireLib changes an output only a few times in a tick
  }
  assert.equal(to.lastError, "");
  assert.equal(out(to, "Json"), "1bvec(1,2,3)185+6i+7j+8k");
  assert.ok(out(to, "Text").endsWith(String(from.entIndex)));
  assert.match(out(to, "Text"), /\[4,5\]/);
  assert.match(out(to, "Text"), /1\+2i\+3j\+4k/);
  assert.match(out(to, "Text"), /1\+2i111/);
  assert.deepEqual(problems, []);
});

test("the same table goes to another chip, not a copy of it", { skip }, async (t) => {
  const { world, chip, step } = createLuaCircuit(t);
  const from = await chip("@outputs T:table\n@persist Own:table\ninterval(15)\nif (first()) { Own[\"n\",number] = 1, T = Own }\nOwn[\"n\",number] = Own[\"n\",number] + 1");
  const to = await chip("@inputs T:table\n@outputs Out\ninterval(15)\nOut = T[\"n\",number]");
  world.connect(from.id, "T", to.id, "T");
  step(10);
  assert.ok(out(to) > 5);
});

test("other components, wirelinks and cells work with a chip", { skip }, async (t) => {
  const { world, chip, step, problems } = createLuaCircuit(t);
  const value = await world.spawnEntity("gmod_wire_value", { config: { values: [{ name: "Value1", type: "n", value: "21" }] } });
  const memory = await chip("@persist Cells:array\nevent readCell(Address:number) { hispeedReturnValue(Cells[Address, number]) }\nevent writeCell(Address:number, Value:number) { Cells[Address, number] = Value }");
  const user = await chip("@inputs W:wirelink A\n@outputs Out Read\nif (W) { W[5] = A\nRead = W[5] }\nOut = A");
  world.setSpecialOutput(memory.id, "Wirelink", true);
  const [name] = value.outputs.keys();
  world.connect(value.id, name, user.id, "A");
  world.connect(memory.id, "Wirelink", user.id, "W");
  step(3);
  assert.equal(out(user), 21);
  assert.equal(out(user, "Read"), 21);
  assert.equal(memory.readCell(5), 21);
  assert.equal(memory.writeCell(6, 3), true);
  assert.equal(memory.readCell(6), 3);
  assert.deepEqual(problems, []);
});

test("errors say where they are, and a chip goes on with the next code", { skip }, async (t) => {
  const { world, chip, step } = createLuaCircuit(t, { includes: { "bad.txt": "A = 1\nB = = 2" } });
  const entity = await chip("@outputs Out\nOut = 1");
  const upload = async (code) => {
    entity.markFreshUpload();
    entity.code = code;
    await entity.compile(world).catch(() => {});
    return entity.lastError;
  };
  assert.match(await upload("@outputs Out\nOut = nothing(1)"), /^\[Compiler Error\] Line 2, Col 7: /);
  assert.match(await upload("@outputs Out\nOut = = 1"), /^\[Parser Error\] Line 2, Col \d+: /);
  assert.match(await upload("#include \"bad\"\n"), /^\(bad\) \[Parser Error\] Line 2, Col \d+: /);
  assert.match(await upload("@strict\n\nerror(\"no\")"), /^\[E2 Error\] \(3:\d+\) no$/);
  assert.match(await upload("while(1) {}"), /^\[E2 Error\] \(1:\d+\) .*quota exceeded/);
  assert.equal(await upload("@outputs Out\ninterval(30)\nif (clk()) { error(\"later\") }\nOut = 5"), "");
  assert.equal(out(entity), 5);
  step(10);
  assert.match(entity.lastError + out(entity), /5/);
});

test("include files, prints, timers and events", { skip }, async (t) => {
  const { chip, step, chat, problems } = createLuaCircuit(t, { includes: { "lib/one.txt": "#include \"lib/two\"\nfunction one() { print(two()) }", "lib/two.txt": "function number two() { return 2 }" } });
  const entity = await chip("#include \"lib/one\"\none()\nprint(\"hello\")\nprintColor(vec(255,0,0), \"red\")\ntimer(\"x\", 30)\nevent tick() { }\nif (clk(\"x\")) { print(\"late\") }");
  assert.equal(entity.lastError, "");
  assert.deepEqual([...entity.includeFiles.keys()], ["lib/one.txt", "lib/two.txt"]);
  step(10);
  assert.ok(chat.includes("hello") && chat.includes("red") && chat.some((text) => text.startsWith("2")), chat.join("|"));
  assert.deepEqual(problems, []);
});

test("lambda timers are free again after their last run, those without an end stay", { skip }, async (t) => {
  const { chip, step, chat, problems } = createLuaCircuit(t);
  const entity = await chip(`@persist N
event tick() { timer(0.01, function() { N++ if (N == 150) { print("150 timers") } }) }
timer("a", 0.01, 3, function() { print("left " + timerRepsLeft("a")) })
timer("b", 0.01, 0, function() { if (N > 150) { timerRemove("b") print("removed") } })`);
  step(200);
  assert.equal(entity.lastError, "");
  for (const text of ["left 2", "left 1", "left 0", "150 timers", "removed"]) assert.ok(chat.includes(text), text + ": " + chat.join("|"));
  assert.deepEqual(problems, []);
});

test("files are read, written and listed", { skip }, async (t) => {
  const files = createMemoryFiles();
  files.write("dir/a.txt", "abc\xc8\xd0\x90");
  const { chip, step, problems } = createLuaCircuit(t, { files });
  const entity = await chip(`@outputs Data:string Written:string Names:string
    fileLoad("dir/a.txt")
    event fileLoaded(Name:string, Text:string) { Data = Text, fileWrite("dir/b.txt", Text + "d") }
    event fileWritten(Name:string, Text:string) { Written = Name, fileList("dir/") }
    event fileList(Path:string, List:array) { Names = List:concat(",") }`);
  assert.equal(entity.lastError, "");
  for (let i = 0; i < 40; i += 1) {
    step(20);
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.equal(out(entity, "Data"), "abc\udcc8\u0410");
  assert.equal(await files.read("dir/b.txt"), "abc\xc8\xd0\x90d");
  assert.equal(out(entity, "Names"), "a.txt,b.txt");
  assert.deepEqual(problems, []);
});

test("blueprints keep variables, also for the other E2", { skip }, async (t) => {
  const code = "@name Keeper\n@inputs A\n@outputs Out\n@persist N T:table V:vector Q:quaternion Runs\nRuns++\nif (first()) { N = 41, T = table(\"k\"=array(1,2)), V = vec(1,2,3), Q = quat(1,2,3,4) }\nif (duped()) { N++ }\nOut = N + T[\"k\",array][2,number] + V:z() + Q:k()";
  const copies = [];
  for (const isLua of [true, false]) {
    const source = createLuaCircuit(t, { isLua });
    const entity = await source.chip(code);
    assert.equal(out(entity), 50);
    copies.push(plain(exportBlueprint(source.world)));
  }
  // Wiremod only keeps the last values ("$N") that the code asks for
  const [inLua, inJs] = copies.map(({ entities: [{ vars }] }) => Object.fromEntries(Object.entries(vars).filter(([name]) => !name.startsWith("$"))));
  assert.deepEqual(inLua, inJs);
  for (const isLua of [true, false]) {
    const target = createLuaCircuit(t, { isLua });
    const { errors } = await importBlueprint(target.world, copies[isLua ? 1 : 0], {});
    assert.deepEqual(errors, []);
    const [entity] = target.world.entities.values();
    assert.equal(entity.lastError, "");
    assert.equal(out(entity), 51, `isLua ${isLua}`);
  }
});

test("arrays keep what is at 0 and after a hole, for the other E2 and on wires too", { skip }, async (t) => {
  for (const isLua of [true, false]) {
    const source = createLuaCircuit(t, { isLua }), target = createLuaCircuit(t, { isLua: !isLua });
    await source.chip("@outputs Out:array Sum\n@persist A:array\nif (first() & !duped()) { A[0,number] = 7, A[1,string] = \"one\", A[5,number] = 50 }\nOut = A, Sum = A[0,number] * 1000 + A[5,number]");
    const { errors } = await importBlueprint(target.world, plain(exportBlueprint(source.world)), {});
    const [entity] = target.world.entities.values();
    assert.deepEqual([errors, entity.lastError, out(entity, "Sum")], [[], "", 7050], `isLua ${!isLua}`);
    assert.deepEqual([0, 1, 2, 5].map((i) => out(entity)[i] ?? null), [7, "one", null, 50]);
  }
});

test("one switch changes all chips of a circuit, and back", { skip }, async (t) => {
  const { world, wiremod, chip, step, problems } = createLuaCircuit(t, { isLua: false });
  const from = await chip("@outputs Out\n@persist N\ninterval(15)\nN++\nOut = N");
  const to = await chip("@inputs A\n@outputs Out\nOut = A + 0.5");
  world.connect(from.id, "Out", to.id, "A");
  step(5);
  const screen = await world.spawnEntity("gmod_wire_egp");
  for (const next of [wiremod, null, wiremod]) {
    screen.RenderTable = [{ index: 1 }];
    await world.setWiremod(next, () => step()); // the page lets time pass meanwhile
    assert.equal(Boolean(from.chip.isLua), next !== null);
    assert.ok(out(from) <= 4);
    assert.deepEqual(screen.RenderTable, []);
    step(10);
    assert.ok(out(from) > 5);
    assert.equal(out(to), out(from) + 0.5);
    assert.equal(world.wires.size, 1);
  }
  await chip("soundPlay(1, 0, \"synth/square.wav\")\ntimer(\"x\", 15)"); // it still has something to do when it goes
  for (const { id } of [...world.entities.values()]) world.removeEntity(id);
  step(3);
  assert.deepEqual(problems, []);
});

test("a chip changes the code of another one", { skip }, async (t) => {
  const { world, chip, step, problems } = createLuaCircuit(t);
  const target = await chip("@name Old\n@outputs Out\nOut = 1");
  const code = "@name New\n@outputs Other\nOther = 2";
  const user = await chip(`@inputs E:entity\n@trigger none\ntimer("go", 30)\nif (clk("go")) { E:remoteSetCode("${code.replaceAll("\n", "\\n")}") }`);
  world.setSpecialOutput(target.id, "Entity", true);
  world.connect(target.id, "Entity", user.id, "E");
  step(10);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(target.code, code);
  assert.equal(out(target, "Other"), 2);
  assert.equal(target.outputs.has("Out"), false);
  assert.equal(target.getName(), "New");
  assert.deepEqual(problems, []);
});

test("the check of a code finds errors and warnings", { skip }, async (t) => {
  const { wiremod } = createLuaCircuit(t);
  await wiremod.start();
  assert.deepEqual(wiremod.check("@outputs A\nA = 1", {}), { error: null, warnings: [] });
  const { error } = wiremod.check("A = 1\nB = \"x\" * 2", {});
  assert.equal(error.stage, "Compiler");
  assert.equal(error.line, 2);
  const { warnings } = wiremod.check("@inputs Unused\nlocal X = 1", {});
  assert.ok(warnings.length > 0);
  assert.ok(warnings.every(({ message, trace }) => message && trace.startLine > 0));
});

test("chips hear of the keys of the player", { skip }, async (t) => {
  const { chip, registry, step, problems } = createLuaCircuit(t), { players, localPlayer } = registry.world;
  const own = await chip(`@outputs Log:string Clicks:string IsHeld
if (first()) { runOnKeys(owner(), 1) }
if (keyClk(owner())) { Clicks += keyClkPressed() + keyClk(owner()) + " ", IsHeld = owner():keyPressed("g") }
event keyPressed(Player:entity, Key:string, Down:number, Bind:string) { Log += Key + Down + Bind + " " }`);
  step(3); // the client tells its binds
  players.pressKey(localPlayer, "g");
  step(2);
  assert.equal(out(own, "IsHeld"), 1);
  players.releaseKey(localPlayer, "g");
  step(2);
  assert.equal(out(own, "IsHeld"), 0);
  for (const key of ["w", "f1", "mouse_left"]) {
    players.pressKey(localPlayer, key);
    step(2);
    players.releaseKey(localPlayer, key);
    step(2);
  }
  assert.equal(out(own, "Log"), "g1 g0 w1forward w0forward f11 f10 mouse_left1attack mouse_left0attack ");
  assert.equal(out(own, "Clicks"), "g1 g-1 w1 w-1 f11 f1-1 mouse_left1 mouse_left-1 ");
  assert.deepEqual([own.lastError, problems], ["", []]);
});

test("wires of a blueprint stay if their input is in an include file", { skip }, async (t) => {
  const { world, problems } = createLuaCircuit(t, { includes: { "input.txt": "@inputs Chip:wirelink" } });
  const { errors } = await importBlueprint(world, {
    entities: [
      { id: "a", className: "gmod_wire_expression2", config: { code: "@outputs Chip:wirelink N\nChip = wirelink()\nN = 5" } },
      { id: "b", className: "gmod_wire_expression2", config: { code: "@outputs Out\n#include \"input\"\nOut = Chip[\"N\", number]" } }
    ],
    wires: [{ id: "w", fromId: "a", fromPort: "Chip", toId: "b", toPort: "Chip" }]
  });
  assert.deepEqual([errors, world.wires.size, problems], [[], 1, []]);
  assert.equal(out([...world.entities.values()][1]), 5);
});
