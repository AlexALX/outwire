// Ops that a script spends beyond the price of its functions: they depend on the arguments, as in
// the original. The prices themselves are written where the functions are registered.
import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createChip } from "../../js/expression2/chip/chip.js";

/**
 * Returns the ops that `code` adds while it runs. The price of its functions is not among them:
 * a block pays for all of them when it starts.
 */
async function measure(setup, code) {
  const registry = createCoreRegistry();
  const seen = [];
  registry.__e2.defineFunction({ signature: "measure()", ret: "" }, (self) => {
    seen.push(self.prf);
  });
  const chip = await createChip(`${setup}\nmeasure()\n${code}\nmeasure()`, registry);
  chip.stop();
  return Number((seen[1] - seen[0]).toFixed(6));
}

test("a condition costs its operator, whatever its type is", async () => {
  assert.equal(await measure("", "if (1) { }"), 0.125);
  assert.equal(await measure("", 'if ("a") { }'), 3.125);
  assert.equal(await measure("V = vec(1, 1, 1)", "if (V) { }"), 2.25);
});

test("a copy of a table also costs the tables and arrays in it", async () => {
  assert.equal(await measure("T = table(1, 2, 3)", "T:clone()"), 1);
  assert.equal(await measure("T = table(1, 2, table(1, 2, 3))", "T:clone()"), 3);
  assert.equal(await measure("T = table(1, 2, array(1, 2, 3))", "T:clone()"), 3);
});

test("functions of sounds cost only their price", async () => {
  assert.equal(await measure("", 'soundPlay(1, 0, "synth/sine.wav")\nsoundPitch(1, 50)\nsoundStop(1)'), 0);
});
