// An error of a chip that receives a datasignal stays in this chip, as in Wiremod, where
// ENT:Execute runs the code in a pcall.
import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createChip } from "../../js/expression2/chip/chip.js";

test("an error of a receiver does not stop the signals to other chips", async () => {
  const registry = createCoreRegistry();
  const errors = [];
  const run = (id, source) =>
    createChip(source, registry, { id, onError: (err) => errors.push([id, err.message]) });

  const bad = await run("ds_error_bad", `@persist Runs
if (dsClk()) {
  Runs++
  error("bad signal")
}`);
  const good = await run("ds_error_good", `@persist Got:string
if (dsClk()) { Got += dsClkName() + dsGetNumber() + " " }`);
  const sender = await run("ds_error_sender", `@inputs Bad:entity Good:entity Fire
if (~Fire & Fire) {
  dsSendDirect("a", Bad, 1)
  dsSendDirect("b", Good, 2)
  dsSendDirect("c", Bad, 3)
  dsSendDirect("d", Good, 4)
}`);
  sender.ports.setInput("Bad", bad.entity);
  sender.ports.setInput("Good", good.entity);

  sender.ports.setInput("Fire", 1);
  assert.equal(good.vars.Got, "", "signals wait for the next tick");
  registry.world.clock.step(15);
  assert.equal(good.vars.Got, "b2 d4 ");
  assert.equal(bad.vars.Runs, 1, "a chip with an error does not run again");
  assert.equal(bad.entity.error, true);
  assert.equal(good.entity.error, false);
  assert.equal(sender.entity.error, false);

  registry.world.clock.step(15);
  assert.equal(errors.length, 1, "the error is reported once");
  assert.equal(errors[0][0], "ds_error_bad");
  assert.match(errors[0][1], /bad signal/);

  sender.ports.setInput("Fire", 2);
  registry.world.clock.step(15);
  assert.equal(good.vars.Got, "b2 d4 b2 d4 ", "later signals arrive too");
});
