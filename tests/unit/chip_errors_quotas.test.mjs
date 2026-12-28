// What an error does to a chip, and how much a chip may do until it gets one.
import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createChip } from "../../js/expression2/chip/chip.js";
import { getQuotas, updatePerf } from "../../js/expression2/chip/quotas.js";

test("an error stops a chip with everything that it has started", async () => {
  const registry = createCoreRegistry();
  const errors = [];
  const chip = await createChip(`
@persist Ticks Timers
if (first()) { timer("late", 100) }
if (clk("late")) { Timers++ }
event tick() {
  Ticks++
  error("broken chip")
}
`, registry, { onError: (error) => errors.push(error) });
  assert.equal(chip.isRunning, true);

  registry.world.clock.step(50);
  assert.equal(chip.entity.error, true);
  assert.equal(chip.isRunning, false);
  assert.match(errors[0]?.message ?? "", /broken chip/);
  assert.equal(chip.lastError, errors[0]);
  assert.equal(registry.__e2.getContexts().length, 0);

  assert.doesNotThrow(() => chip.executeEvent("tick", []));
  for (let i = 0; i < 4; i += 1) registry.world.clock.step(50);
  assert.equal(errors.length, 1);
  assert.deepEqual([chip.vars.Ticks, chip.vars.Timers], [1, 0]);
});

test("an error in an event is reported once and stays in the chip", async () => {
  const errors = [];
  const chip = await createChip(`
event chat(Player:entity, Said:string, Team:number) {
  error("chat failure")
}
`, createCoreRegistry(), { onError: (error) => errors.push(error) });

  assert.doesNotThrow(() => chip.executeEvent("chat", [null, "", 0]));
  assert.equal(chip.entity.error, true);
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /chat failure/);
});

test("an error of the first run comes from createChip() and not to onError", async () => {
  const errors = [];
  const run = createChip('error("no start")', createCoreRegistry(), { onError: (error) => errors.push(error) });
  await assert.rejects(run, /no start/);
  assert.deepEqual(errors, []);
});

test("prf counts from zero in each tick, also for a chip that does nothing in it", async () => {
  const registry = createCoreRegistry();
  const { clock } = registry.world;
  const { context } = await createChip("@persist N\nevent tick() { N++ }", registry);
  clock.step(50);
  const { prf } = context;
  assert.ok(prf > 0);
  clock.step(50);
  assert.equal(context.prf, prf);

  const idle = await createChip("@inputs In\n@persist N\nN++", registry);
  idle.ports.setInput("In", 1);
  assert.ok(idle.context.prf > 0);
  clock.step(50);
  assert.equal(idle.context.prf, 0);
  assert.ok(idle.context.prfbench > 0);
});

async function runPerfLoop(quotas) {
  const registry = createCoreRegistry();
  const { convars } = getQuotas(registry);
  convars.set("wire_expression2_unlimited", quotas.unlimited ? 1 : 0);
  convars.set("wire_expression2_quotasoft", quotas.soft);
  convars.set("wire_expression2_quotahard", quotas.hard);
  convars.set("wire_expression2_quotatick", quotas.tick);
  // Library costs (string:repeat) must count towards prf, so perf(90) stops in time.
  return createChip(`
@persist N S:string
while (perf(90)) { S = "abcdefghij":repeat(100)  N++ }
`, registry);
}

test("perf(90) loops stay within the tick quota with unlimited-style quotas", async () => {
  const chip = await runPerfLoop({ soft: 1000000, hard: 1000000, tick: 100000 });
  assert.equal(chip.entity.error, false);
  assert.ok(chip.context.prf <= 100000);
  assert.ok(chip.context.prf >= 90000);
});

test("wire_expression2_unlimited overrides the quota convars without changing them", async () => {
  // Wiremod default convars (10000/100000/25000), but unlimited uses 1000000/1000000/100000.
  const chip = await runPerfLoop({ unlimited: true, soft: 10000, hard: 100000, tick: 25000 });
  const { convars, hard, soft, tick } = chip.quotas;
  assert.deepEqual([soft, hard, tick], [1000000, 1000000, 100000]);
  assert.equal(convars.getNumber("wire_expression2_quotatick"), 25000);
  assert.equal(chip.entity.error, false);
  assert.ok(chip.context.prf <= 100000);
  assert.ok(chip.context.prf >= 90000);
});

test("the tick quota follows wire_expression2_quotatick", async () => {
  const chip = await runPerfLoop({ soft: 1000000, hard: 1000000, tick: 25000 });
  assert.equal(chip.quotas.tick, 25000);
  assert.ok(chip.context.prf >= 22500 && chip.context.prf <= 25000);
});

test("overspend above the soft quota accumulates into the hard quota", async () => {
  const registry = createCoreRegistry();
  const { convars } = getQuotas(registry);
  convars.set("wire_expression2_unlimited", 0);
  convars.set("wire_expression2_quotasoft", 100);
  convars.set("wire_expression2_quotahard", 1000);
  convars.set("wire_expression2_quotatick", 100000);
  const errors = [];
  const chip = await createChip("@persist N\nN++", registry, { onError: ({ message }) => errors.push(message) });
  const { context } = chip;

  // 600 ops in one tick with a soft quota of 100 leaves 500 in the hard quota pool.
  context.prf = 600;
  updatePerf(context);
  assert.equal(context.prf, 0);
  assert.equal(context.prfcount, 500);
  assert.ok(context.prfbench > 0);

  // 500 carried + 700 now - 100 soft = 1100 > 1000 hard.
  chip.execute(() => context.spendPrf(700));
  assert.equal(errors.length, 1);
  assert.match(errors[0], /hard quota exceeded/);
  assert.equal(chip.entity.error, true);
});

test("the tick quota stops a chip even inside of try", async () => {
  const registry = createCoreRegistry();
  const run = createChip("@persist Caught\ntry { while (1) { Caught = 0 } } catch (E) { Caught = 1 }", registry);
  await assert.rejects(run, /tick quota exceeded/);
});

test("a chip that starts again keeps a part of its load", async () => {
  const registry = createCoreRegistry();
  const { clock } = registry.world;
  const chip = await createChip("@persist N\nN++", registry);
  const restartAfter = (seconds) => {
    chip.reset();
    chip.context.prfbench = 1000;
    clock.step(seconds * 1000);
    const { prfbench } = chip.context;
    chip.reset();
    return chip.context.prfbench / prfbench;
  };
  assert.ok(Math.abs(restartAfter(15) - 0.5) < 1e-9);
  assert.ok(Math.abs(restartAfter(60) - 0.1) < 1e-9);
});

/** Chips with these loads in seconds, each of its own player, or all of one. */
async function createLoadedChips(convar, limitMs, loads) {
  const registry = createCoreRegistry();
  const { convars } = getQuotas(registry);
  convars.set("wire_expression2_unlimited", 0);
  convars.set("wire_expression2_quota_average", 1e9); // the loads stay as they are
  convars.set(convar, limitMs);
  const messages = [];
  const chips = [];
  for (const [ownerId, seconds] of loads) {
    const chip = await createChip("@persist N\nN++", registry, { ownerId, onError: ({ message }) => messages.push(message) });
    chip.context.timebench = seconds;
    chips.push(chip);
  }
  registry.world.clock.step(50);
  return { chips, messages, running: chips.map((chip) => chip.isRunning) };
}

test("wire_expression2_quotatime stops the slowest chips of a player", async () => {
  const loads = [["a", 0.004], ["a", 0.006], ["a", 0.005], ["b", 0.009]];
  const { messages, running } = await createLoadedChips("wire_expression2_quotatime", 9.5, loads);
  assert.deepEqual(running, [true, false, true, true]);
  assert.match(messages[0], /Per-player time quota exceeded/);
  assert.equal(messages.length, 1);
});

test("wire_expression2_quota_global stops the slowest chip of the player with the most load", async () => {
  const loads = [["a", 0.004], ["a", 0.006], ["b", 0.009]];
  const { messages, running } = await createLoadedChips("wire_expression2_quota_global", 15, loads);
  assert.deepEqual(running, [true, false, true]);
  assert.match(messages[0], /Global time quota exceeded/);
  assert.deepEqual((await createLoadedChips("wire_expression2_quota_global", -1, loads)).running, [true, true, true]);
});

test("totalCpuUsage() is the time of all chips of the player", async () => {
  const registry = createCoreRegistry();
  const [first, second] = [await createChip("", registry), await createChip("", registry)];
  await createChip("", registry, { ownerId: "somebody" }).then((chip) => { chip.context.timebench = 1; });
  first.context.timebench = 0.001;
  second.context.timebench = 0.002;
  const chip = await createChip("@persist Total Own Player\nTotal = totalCpuUsage() Own = cpuUsage() Player = owner():totalCpuUsage()", registry);
  assert.deepEqual([chip.vars.Total, chip.vars.Own, chip.vars.Player], [0.003, 0, 0]);
});
