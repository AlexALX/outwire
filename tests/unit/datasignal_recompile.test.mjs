import test from "node:test";
import assert from "node:assert/strict";
import { createProgram } from "../../js/expression2/base/program.js";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createChip } from "../../js/expression2/chip/chip.js";

const RECEIVER = `@name Receiver
@outputs Got
@persist Got
if (first()) { dsJoinGroup("bus") }
if (dsClk("ping")) { Got = Got + dsGetNumber() }
`;

const SENDER = `@name Sender
@inputs Target:entity Fire
if (~Fire & Fire) { dsSendDirect("ping", Target, 1) }
`;

const GROUP_SENDER = `@name GroupSender
@inputs Fire
if (~Fire & Fire) { dsSend("ping", "bus", 10) }
`;

const run = (registry, source) => createChip(source, registry);
const recompile = async (chip, source) => chip.upload(await createProgram(source, chip.registry));

test("a chip still receives datasignals after its code is uploaded again", async () => {
  const registry = createCoreRegistry();
  const sender = await run(registry, SENDER);
  const receiver = await run(registry, RECEIVER);
  const { vars: oldVars } = receiver;
  await recompile(receiver, RECEIVER);

  sender.ports.setInput("Target", receiver.entity);
  sender.ports.setInput("Fire", 1);
  registry.world.clock.step(15);
  assert.equal(receiver.vars.Got, 1, "a direct signal reaches the new code");
  assert.equal(oldVars.Got, 0, "the old code does not get it");

  const groupSender = await run(registry, GROUP_SENDER);
  groupSender.ports.setInput("Fire", 1);
  registry.world.clock.step(15);
  assert.equal(receiver.vars.Got, 11, "it is in its group once");

  await recompile(receiver, RECEIVER.replace("if (first()) { dsJoinGroup(\"bus\") }", ""));
  groupSender.ports.setInput("Fire", 2);
  registry.world.clock.step(15);
  assert.equal(receiver.vars.Got, 0, "code that does not join the group is not in it");
});

test("a chip can still send datasignals after its code is uploaded again", async () => {
  const registry = createCoreRegistry();
  const receiver = await run(registry, RECEIVER);
  const sender = await run(registry, SENDER);
  await recompile(sender, SENDER);

  sender.ports.setInput("Target", receiver.entity);
  sender.ports.setInput("Fire", 1);
  registry.world.clock.step(15);
  assert.equal(receiver.vars.Got, 1);
});

const LAST_SENDER = `@name LastSender
@inputs Target:entity Reset
runOnLast(1)
event removed(Resetting:number) {
  dsSendDirect("removed" + Resetting, Target, 1)
}
if (last()) {
  dsSendDirect("last", Target, 1)
  dsSend("lastgroup", "end", 1)
}
if (~Reset & Reset) { reset() }
`;

const LAST_RECEIVER = `@name LastReceiver
@persist Got:string
if (first()) { dsJoinGroup("end") }
if (dsClk()) {
  Got += dsClkName() + ":" + (dsGetSender():isValid() ? "valid" : "removed") + " "
}
`;

test("signals of the last execution of a chip arrive", async () => {
  const registry = createCoreRegistry();
  const receiver = await run(registry, LAST_RECEIVER);
  const sender = await run(registry, LAST_SENDER);
  sender.ports.setInput("Target", receiver.entity);
  const take = () => {
    registry.world.clock.step(15);
    const got = receiver.vars.Got.trim();
    receiver.vars.Got = "";
    return got;
  };

  sender.ports.setInput("Reset", 1);
  registry.world.clock.step(15); // the reset
  assert.equal(take(), "removed1:valid last:valid lastgroup:valid", "reset()");

  sender.ports.setInput("Target", receiver.entity);
  await recompile(sender, LAST_SENDER);
  assert.equal(take(), "removed1:valid last:valid lastgroup:valid", "new code");

  // There is no sender any more after this, so its signals arrive at once
  sender.ports.setInput("Target", receiver.entity);
  sender.remove();
  assert.equal(receiver.vars.Got.trim(), "removed0:valid last:valid lastgroup:valid", "removal");
  assert.equal(take(), "removed0:valid last:valid lastgroup:valid", "only once");
});
