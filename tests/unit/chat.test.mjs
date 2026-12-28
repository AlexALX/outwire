// What chips do when a player says something.
import test from "node:test";
import assert from "node:assert/strict";
import { createTestCircuit } from "./test_circuit.mjs";

async function setup(code) {
  const circuit = createTestCircuit();
  const { chip } = await circuit.spawnChip(code);
  const { chat, localPlayer, players } = circuit.registry.world;
  const say = (text, teamchat = false, ply = localPlayer) => chat.say(ply, text, teamchat);
  return { ...circuit, say, players, env: chip.vars, entity: chip.entity };
}

test("the chat event gets the message, others see it as it is", async () => {
  const { env, say } = await setup(`@persist Said:string
event chat(Player:entity, Message:string, Team:number) { Said = Player:name() + ": " + Message + Team }`);
  assert.equal(say("hello", true), "hello");
  assert.equal(env.Said, "Player: hello1");
});

test("runOnChat() runs the main code with chatClk() until it is turned off", async () => {
  const { env, say } = await setup(`@persist Runs Clk ClkOwner Last:string Team
if (first()) { runOnChat(1) }
if (chatClk()) { Runs++, Clk = 1, ClkOwner = chatClk(owner()), Last = lastSaid() + owner():lastSaid(), Team = lastSaidTeam() }
if (lastSaid() == "stop") { runOnChat(0) }`);
  say("a", true);
  assert.deepEqual([env.Runs, env.Clk, env.ClkOwner, env.Last, env.Team], [1, 1, 1, "aa", 1]);
  say("stop");
  say("b");
  assert.equal(env.Runs, 2);
});

test("hideChat() and modifyChat() only work for the message of the owner", async () => {
  const { players, say } = await setup(`
event chat(Player:entity, Message:string, Team:number) {
  if (Message == "secret") { hideChat(1) } else { modifyChat(Message + "!") }
}`);
  assert.equal(say("secret"), "");
  assert.equal(say("hello"), "hello!");
  const other = players.createPlayer({ name: "Other", steamId: "STEAM_0:0:1" });
  assert.equal(say("secret", false, other), "secret");
  assert.equal(say("hello", false, other), "hello");
});

test("a chip with an error does not get messages and does not stop others", async () => {
  const { spawnChip, say, entity } = await setup(`
event chat(Player:entity, Message:string, Team:number) { error("broken") }`);
  const { chip } = await spawnChip(`@persist Count
event chat(Player:entity, Message:string, Team:number) { Count++ }`);
  assert.equal(say("a"), "a");
  assert.ok(entity.error);
  say("b");
  assert.equal(chip.vars.Count, 2);
});
