import test from "node:test";
import assert from "node:assert/strict";
import { createProgram } from "../../js/expression2/base/program.js";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createChip } from "../../js/expression2/chip/chip.js";

// Mirrors Wiremod's gametick.lua: runOnTick(1) executes the whole chip every tick
// (tickClk() == 1), "event tick" runs only its handlers, and any other chip never ticks.
async function runChip(source, steps) {
  const registry = createCoreRegistry();
  const errors = [];
  const chip = await createChip(source, registry, { onError: (error) => errors.push(error) });
  for (let i = 0; i < steps; i++) registry.world.clock.step(50);
  return { env: chip.vars, errors };
}

test("a chip without runOnTick or event tick never runs on ticks", async () => {
  const { env, errors } = await runChip(`
@persist Runs
Runs++
`, 5);
  assert.deepEqual(errors, []);
  assert.equal(env.Runs, 1);
});

test("event tick runs only its handler, not the main code", async () => {
  const { env, errors } = await runChip(`
@persist Runs Ticks
Runs++
event tick() { Ticks++ }
`, 5);
  assert.deepEqual(errors, []);
  assert.equal(env.Runs, 1);
  assert.equal(env.Ticks, 5);
});

test("event tick handlers do not run during the first execution", async () => {
  const registry = createCoreRegistry();
  const chip = await createChip(`
@persist Ticks
event tick() { Ticks++ }
`, registry);
  assert.equal(chip.vars.Ticks, 0);
});

test("runOnTick(1) in first() executes the whole chip every tick with tickClk()", async () => {
  const { env, errors } = await runChip(`
@persist Runs TickRuns
if (first()) { runOnTick(1) }
Runs++
if (tickClk()) { TickRuns++ }
`, 5);
  assert.deepEqual(errors, []);
  assert.equal(env.Runs, 6);
  assert.equal(env.TickRuns, 5);
});

test("runOnTick(0) stops tick executions", async () => {
  const { env, errors } = await runChip(`
@persist Runs
if (first()) { runOnTick(1) }
Runs++
if (Runs >= 3) { runOnTick(0) }
`, 6);
  assert.deepEqual(errors, []);
  assert.equal(env.Runs, 3);
});

test("runOnTick and event tick work independently on the same chip", async () => {
  const { env, errors } = await runChip(`
@persist Runs Ticks TickRuns
if (first()) { runOnTick(1) }
Runs++
if (tickClk()) { TickRuns++ }
event tick() { Ticks++ }
`, 4);
  assert.deepEqual(errors, []);
  assert.equal(env.Runs, 5);
  assert.equal(env.TickRuns, 4);
  assert.equal(env.Ticks, 4);
});

test("runOnTick of the old code ends with a new upload", async () => {
  const registry = createCoreRegistry();
  const source = `
@persist TickRuns
if (first()) { runOnTick(1) }
if (tickClk()) { TickRuns++ }
`;
  const chip = await createChip(source, registry);
  const { vars: oldVars } = chip;
  chip.upload(await createProgram(source, registry));
  for (let i = 0; i < 3; i++) registry.world.clock.step(50);
  assert.equal(chip.vars.TickRuns, 3);
  assert.equal(oldVars.TickRuns, 0);

  chip.upload(await createProgram("@persist Runs\nRuns++", registry));
  registry.world.clock.step(50);
  assert.equal(chip.vars.Runs, 1);
});

test("runOnTick(0) does not unsubscribe event tick", async () => {
  const { env, errors } = await runChip(`
@persist Ticks
runOnTick(0)
event tick() { Ticks++ }
`, 3);
  assert.deepEqual(errors, []);
  assert.equal(env.Ticks, 3);
});
