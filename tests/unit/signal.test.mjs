// Signals between chips (signal.lua)
import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createChip } from "../../js/expression2/chip/chip.js";

const RECEIVER = `@outputs Log:string Sender:entity
@persist Id
if (signalClk()) {
    Log += signalGroup() + "." + signalName() + ";"
    Sender = signalSender()
    Id = signalSenderId()
}`;

function createChips() {
  const registry = createCoreRegistry();
  const run = (code, ownerId = "local") => createChip(code, registry, { ownerId });
  return { registry, run, step: () => registry.world.clock.step(15) };
}

test("a signal executes the chips that wait for it, but not its sender", async () => {
  const { run, step } = createChips();
  const waiting = await run(`${RECEIVER}\nif (first()) { runOnSignal("go", 0, 1) }`);
  const off = await run(`${RECEIVER}\nif (first()) { runOnSignal("go", 0, 1), runOnSignal("go", 0, 0) }`);
  const other = await run(`${RECEIVER}\nif (first()) { runOnSignal("stop", 0, 1) }`);
  const sender = await run(`${RECEIVER}
if (first()) { runOnSignal("go", 0, 1), signalSend("go", 0), signalSend("go", 0) }`);
  assert.equal(waiting.vars.Log, "", "not at once");
  step();
  assert.equal(waiting.vars.Log, "default.go;", "once, although it was sent twice");
  assert.equal(waiting.vars.Sender, sender.entity);
  assert.equal(waiting.vars.Id, sender.entity.entIndex);
  for (const chip of [off, other, sender]) assert.equal(chip.vars.Log, "");
});

test("groups and signalClk()", async () => {
  const { run, step } = createChips();
  const receiver = await run(`@outputs Clk:string
if (first()) {
    runOnSignal("a", 1, 1)
    signalSetGroup("mine")
    runOnSignal("a", 1, 1)
}
if (signalClk()) {
    Clk += signalGroup() + signalClk("a") + signalClk("b") + signalClk("a", 1) + signalClk("a", 0)
    Clk += "" + signalClk("mine", "a") + signalClk("mine", "a", 1) + ";"
}`);
  await run(`signalSetGroup("mine") signalSend("a", 1) signalSetGroup("others") signalSend("a", 1)`);
  step();
  assert.equal(receiver.vars.Clk, "mine101011;");
  await run(`signalSend("a", 1)`);
  step();
  assert.equal(receiver.vars.Clk, "mine101011;default101000;");
});

test("scopes: own chips, anyone and other players", async () => {
  const { registry, run, step } = createChips();
  const guest = registry.world.players.createPlayer({ entIndex: 2, name: "Guest", steamId: "STEAM_0:1:5" });
  const listen = (ownerId) =>
    run(`${RECEIVER}\nif (first()) { for (I = 0, 2) { runOnSignal("s" + I, I, 1) } }`, ownerId);
  const own = await listen("local");
  const foreign = await listen(guest.steamId);
  await run(`signalSend("s0", 0) signalSend("s1", 1) signalSend("s2", 2)`);
  step();
  assert.equal(own.vars.Log, "default.s0;default.s1;");
  assert.equal(foreign.vars.Log, "default.s1;default.s2;");

  own.vars.Log = foreign.vars.Log = "";
  await run(`signalSendToPlayer("s1", entity(${guest.entIndex}))`);
  step();
  assert.deepEqual([own.vars.Log, foreign.vars.Log], ["", "default.s1;"]);
  foreign.vars.Log = "";
  await run(`signalSendToPlayer("s1", owner()) signalSendDirect("s1", entity(${foreign.entity.entIndex}))
signalSendDirect("s0", entity(${own.entity.entIndex})) signalSendDirect("s1", owner())`);
  step();
  assert.deepEqual([own.vars.Log, foreign.vars.Log], ["default.s1;", "default.s1;"]);
});

test("a removed chip sends its last signal and does not get any", async () => {
  const { run, step } = createChips();
  const receiver = await run(`${RECEIVER}\nif (first()) { runOnSignal("bye", 0, 1), runOnSignal("no", 0, 1) }`);
  const quiet = await run(`signalSetOnRemove("no", 0) signalClearOnRemove()`);
  const last = await run(`${RECEIVER}\nif (first()) { runOnSignal("bye", 0, 1), signalSetOnRemove("bye", 0) }`);
  quiet.stop();
  last.stop();
  step();
  assert.equal(receiver.vars.Log, "default.bye;");
  assert.equal(last.vars.Log, "");
});

test("an error in a receiver stays there", async () => {
  const { run, step } = createChips();
  const broken = await run(`@strict\nif (first()) { runOnSignal("go", 0, 1) } else { noentity():setSkin(1) }`);
  const fine = await run(`${RECEIVER}\nif (first()) { runOnSignal("go", 0, 1) }`);
  await run(`signalSend("go", 0)`);
  step();
  assert.match(broken.entity.errorMessage, /Invalid entity!/);
  assert.equal(fine.vars.Log, "default.go;");
});
