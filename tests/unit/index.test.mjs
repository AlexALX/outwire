// js/index.js, what other projects import
import test from "node:test";
import assert from "node:assert/strict";
import { createE2, toE2Array } from "../../js/index.js";

/** An instance that keeps what its chips print. */
function setup(options = {}) {
  const printed = [];
  const errors = [];
  const e2 = createE2({
    onPrint: (text) => printed.push(text),
    onError: (err) => errors.push(err.message),
    ...options
  });
  return { ...e2, printed, errors };
}

test("a code runs, prints and has inputs and outputs", async () => {
  const { createChip, step, printed } = setup();
  const chip = await createChip(`@name Sum
@inputs List:array
@outputs Sum
if (first()) { print("Hello", 1 + 1) }
Sum = 0
foreach (K, V:number = List) { Sum += V }
timer("later", 100)
if (clk("later")) { print("later") }`);
  assert.deepEqual(printed, ["Hello\t2"]);
  chip.ports.setInput("List", toE2Array([1, 2, 3]));
  assert.equal(chip.vars.Sum, 6);
  step(50);
  assert.equal(printed.length, 1);
  step(50);
  assert.deepEqual(printed, ["Hello\t2", "later"]);
  chip.remove();
  step(1000);
  assert.equal(printed.length, 2);
});

test("include files and new code for a chip", async () => {
  const files = { "lib/answer.txt": "function number answer() { return 42 }" };
  const { createChip, createProgram } = setup({ loadInclude: (key) => files[key] });
  const chip = await createChip(`@outputs Out\n#include "lib/answer"\nOut = answer()`);
  assert.equal(chip.vars.Out, 42);
  const { entity } = chip;
  chip.upload(await createProgram(`@outputs Out\n#include "lib/answer"\nOut = answer() + 1`));
  assert.equal(chip.vars.Out, 43);
  assert.equal(chip.entity, entity);
});

test("errors: in the code, in the first run and later", async () => {
  const { createChip, createProgram, step, errors } = setup();
  await assert.rejects(createChip("A = "), /Line 1/);
  await assert.rejects(createProgram("A = nothing()"), /No such function: nothing/);
  await assert.rejects(createChip(`error("first")`), /first/);
  assert.deepEqual(errors, []);
  const chip = await createChip(`timer("later", 10) if (clk("later")) { error("second") }`);
  step(10);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /second/);
  assert.equal(chip.isRunning, false);
});

test("start() lets time pass by itself", async () => {
  const { createChip, start, stop, printed } = setup({ tickIntervalMs: 5 });
  // A slow computer makes up for several ticks at once, so only one timer
  await createChip(`if (first()) { timer("later", 20) } if (clk("later")) { print("later") }`);
  start();
  const end = performance.now() + 5000;
  while (printed.length === 0 && performance.now() < end) await new Promise((resolve) => setTimeout(resolve, 5));
  stop();
  assert.deepEqual(printed, ["later"]);
});

test("instances share nothing", async () => {
  const [a, b] = [setup(), setup()];
  const code = `@persist Log:string G:gtable
if (first()) {
    G = gTable("common", 1), dsSetScope(2), dsJoinGroup("group"), runOnSignal("go", 1, 1), runOnChat(1)
}
if (dsClk()) { Log += "data " }
if (signalClk()) { Log += "signal " }
if (chatClk()) { Log += lastSaid() + " " }
event entityRemoved(Ent:entity) { Log += "removed " }`;
  const [first, second] = [await a.createChip(code), await b.createChip(code)];
  assert.equal(first.entity.entIndex, second.entity.entIndex, "each world counts its own entities");
  await a.createChip(`local G = gTable("common", 1) G["value", number] = 5
dsSetScope(2) dsSend("x", "group", 1) signalSend("go", 1) print("only here")`);
  a.world.chat.say(a.world.localPlayer, "hello");
  a.world.entities.remove(a.world.entities.createEntity());
  for (const { step } of [a, b]) step(50);
  assert.deepEqual(first.vars.Log.trim().split(" ").sort(), ["data", "hello", "removed", "signal"]);
  assert.equal(second.vars.Log, "");
  assert.deepEqual([a.printed, b.printed], [["only here"], []]);

  const read = async (e2) => {
    const chip = await e2.createChip(`@outputs Out:array
Out = array(egpMaxObjects(), gTable("common", 1)["value", number], maxquota(), players():count())`);
    return chip.vars.Out.slice(1);
  };
  const before = await read(b);
  a.world.convars.set("wire_egp_max_objects", 7);
  a.world.convars.set("wire_expression2_unlimited", 0);
  a.world.players.createPlayer({ entIndex: 2, name: "Guest" });
  assert.deepEqual(await read(b), before);
  const [maxObjects, value, quota, players] = await read(a);
  assert.deepEqual([maxObjects, value, players], [7, 5, 2]);
  assert.ok(quota < before[2]);

  const { timeMs } = b.world.clock;
  a.step(1000);
  assert.equal(b.world.clock.timeMs, timeMs);
});
