import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createChip } from "../../js/expression2/chip/chip.js";

test("timer() started in the first run fires", async () => {
  const registry = createCoreRegistry();
  const chip = await createChip(`@persist N
if (first()) { timer("a", 100) }
if (clk("a")) { N++ }
`, registry);
  for (let i = 0; i < 4; i++) registry.world.clock.step(250);
  assert.equal(chip.vars.N, 1);
});

test("a function of a timer started in the first run is called once, after its delay", async () => {
  const registry = createCoreRegistry();
  const chip = await createChip(`@persist N
if (first()) { timer(0.01, function() { N++ }) }
`, registry);
  registry.world.clock.step(9);
  assert.equal(chip.vars.N, 0);
  registry.world.clock.step(1);
  assert.equal(chip.vars.N, 1);
  registry.world.clock.step(50);
  assert.equal(chip.vars.N, 1);
});

test("timer runs the main code even when the chip has an event tick", async () => {
  const registry = createCoreRegistry();
  const chip = await createChip(`@persist N Ticks
event tick() { Ticks++ }
if (first()) { timer("a", 100) }
if (clk("a")) { N++ }
`, registry);
  for (let i = 0; i < 4; i++) registry.world.clock.step(250);
  assert.equal(chip.vars.N, 1);
});

test("@persist variables of included files start with their type default", async () => {
  const files = { "inc.txt": "@persist Flag Name:string\n" };
  const chip = await createChip(`@persist Out:string
#include "inc"
Out = (Flag ? "set" : "unset") + ":" + Name:length()
`, createCoreRegistry(), { loadInclude: async (key) => files[key] });
  assert.equal(chip.vars.Flag, 0);
  assert.equal(chip.vars.Out, "unset:0");
});

/** Runs a chip in ticks of 15 ms, `everyMs`: how often something else runs it too. */
async function runFor(ms, everyMs, source) {
  const registry = createCoreRegistry();
  const { clock } = registry.world;
  const chip = await createChip(source, registry);
  const startMs = clock.timeMs;
  for (let passed = 15; passed <= ms; passed += 15) {
    clock.step(15);
    if (everyMs && passed % everyMs === 0) chip.ports.setInput("A", passed);
  }
  return { vars: chip.vars, startSec: startMs / 1000 };
}

test("interval() goes on while other things run the chip", async () => {
  const { vars } = await runFor(3000, 105, `@inputs A
@persist Clk Runs
Runs++
interval(200)
if (clk()) { Clk++ }`);
  assert.equal(vars.Clk, 14, "every 210 ms");
  assert.equal(vars.Runs, 1 + 14 + 28);
});

test("a timer that waits already keeps its delay, stoptimer() lets it start again", async () => {
  const code = (between) => `@persist At
if (first()) { timer("a", 100) ${between} timer("a", 1000) }
if (clk("a")) { At = curtime() }`;
  const kept = await runFor(1500, 0, code(""));
  assert.equal(Math.round((kept.vars.At - kept.startSec) * 1000), 105);
  const again = await runFor(1500, 0, code('stoptimer("a")'));
  assert.equal(Math.round((again.vars.At - again.startSec) * 1000), 1005);
});

test("in its own execution a timer takes the last delay", async () => {
  const { vars } = await runFor(1000, 0, `@persist Clk
if (first()) { interval(30) }
if (clk()) { Clk++, interval(10), interval(300) }`);
  assert.equal(vars.Clk, 4, "after 30, 330, 630 and 930 ms");
});
