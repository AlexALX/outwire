import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createChip } from "../../js/expression2/chip/chip.js";

async function runChip(source, steps) {
  const registry = createCoreRegistry();
  const outputs = [];
  const errors = [];
  registry.world.chat.subscribeOutput((output) => outputs.push(output.text));
  await createChip(source, registry, { onError: (error) => errors.push(error) });
  for (let i = 0; i < steps; i++) registry.world.clock.step(50);
  return { outputs, errors };
}

test("stopAllTimers() keeps the tick event running", async () => {
  const source = `
@persist N
if (first()) {
    timer("never", 100000)
    stopAllTimers()
}
event tick() {
    N++
    if (N == 3) { print("tick3") }
}
`;
  const { outputs, errors } = await runChip(source, 5);
  assert.deepEqual(errors, []);
  assert.deepEqual(outputs, ["tick3"]);
});

test("stopAllTimers() keeps runOnTick running and still stops timers", async () => {
  const source = `
@persist N
if (first()) { timer("go", 10) }
if (clk("go")) {
    runOnTick(1)
    timer("t", 10)
    stopAllTimers()
}
if (clk("t")) { print("timer fired") }
if (tickClk()) {
    N++
    if (N == 3) { print("tick3") }
}
`;
  const { outputs, errors } = await runChip(source, 8);
  assert.deepEqual(errors, []);
  assert.deepEqual(outputs, ["tick3"]);
});
