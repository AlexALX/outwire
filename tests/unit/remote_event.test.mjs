import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createChip } from "../../js/expression2/chip/chip.js";

const RECEIVER = `@persist From:entity By:entity Text:string Count
event remote(Sender:entity, Player:entity, Payload:table) {
  Count++
  From = Sender
  By = Player
  Text = Payload["text", string]
  Payload["reply", string] = "seen"
}`;

async function runChips(registry, codes) {
  const chips = [];
  for (const code of codes) chips.push(await createChip(code, registry, { onError: () => {} }));
  return chips;
}

test("sendRemoteEvent passes a table to one chip at once, without a copy", async () => {
  const registry = createCoreRegistry();
  const [target, other, sender] = await runChips(registry, [RECEIVER, RECEIVER, `@inputs Target:entity
@outputs Reply:string
if (Target) {
  local T = table("text" = "hello")
  Target:sendRemoteEvent(T)
  Reply = T["reply", string]
}`]);
  sender.ports.setInput("Target", target.entity);
  assert.equal(target.vars.Text, "hello");
  assert.equal(target.vars.From, sender.entity);
  assert.equal(target.vars.By, registry.world.localPlayer);
  assert.equal(sender.vars.Reply, "seen");
  assert.equal(other.vars.Count, 0);
});

test("broadcastRemoteEvent reaches all chips but the sender", async () => {
  const chips = await runChips(createCoreRegistry(), [RECEIVER, RECEIVER, `${RECEIVER}
if (first()) { broadcastRemoteEvent(table("text" = "all")) }`]);
  assert.deepEqual(chips.map((chip) => chip.vars.Count), [1, 1, 0]);
});

test("a receiver with an error does not stop the sender and the other chips", async () => {
  const [broken, healthy, sender] = await runChips(createCoreRegistry(), [
    `@strict
event remote(Sender:entity, Player:entity, Payload:table) { error("broken") }`,
    RECEIVER,
    `@outputs Done
broadcastRemoteEvent(table())
Done = 1`
  ]);
  assert.equal(broken.entity.error, true);
  assert.equal(healthy.vars.Count, 1);
  assert.equal(sender.vars.Done, 1);
});

test("sendRemoteEvent takes only chips under @strict", async () => {
  const send = (target) => createChip(`@strict\n${target}:sendRemoteEvent(table())`, createCoreRegistry());
  await assert.rejects(send("player(1)"), /Expected an E2 chip, got Entity/);
  await assert.rejects(send("noentity()"), /Invalid entity!/);
});
