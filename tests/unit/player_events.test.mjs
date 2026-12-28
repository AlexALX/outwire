import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createChip } from "../../js/expression2/chip/chip.js";
import { createMoveData, createUserCmd } from "../../js/world/players.js";

async function runChip(code, registry = createCoreRegistry(), options = {}) {
  const chip = await createChip(code, registry, options);
  return { registry, chip, env: chip.vars, pw: registry.world.players, ply: registry.world.localPlayer };
}

test("keyPressed event gets GMod key names and wiremod binds", async () => {
  const { chip, env, pw, ply } = await runChip(`
@persist Log:string
event keyPressed(P:entity, Key:string, Down:number, Bind:string) {
  Log += Key + "/" + Down + "/" + Bind + "/" + P:keyPressed(Key) + ";"
}`);
  pw.pressKey(ply, "w");
  pw.releaseKey(ply, "w");
  pw.pressKey(ply, "lshift");
  pw.pressKey(ply, "pad_1");
  assert.equal(env.Log, "w/1/forward/1;w/0/forward/0;lshift/1/speed/1;pad_1/1//1;");
  chip.stop();
});

test("runOnKeys runs the main code with keyClk data, honouring filters", async () => {
  const { registry, chip, env, pw, ply } = await runChip(`
@persist Log:string Runs
if (first()) {
  runOnKeys(player(1), 1, array("e", "forward"))
}
if (keyClk()) {
  Runs++
  Log += keyClkPressed() + ":" + keyClkPressedBind() + ":" + keyClk(player(1)) + ";"
}`);
  pw.pressKey(ply, "x");   // filtered out
  pw.pressKey(ply, "e");   // key match
  pw.releaseKey(ply, "e");
  pw.pressKey(ply, "w");   // bind match ("forward")
  assert.equal(env.Runs, 3);
  assert.equal(env.Log, "e:use:1;e:use:-1;w:forward:1;");

  chip.stop();
  pw.pressKey(ply, "e");
  assert.equal(env.Runs, 3);
  assert.equal(registry.__e2.getContexts().length, 0);
});

test("IN_ key functions follow binds and are blocked while a keyboard locks controls", async () => {
  const { chip, env, pw, ply } = await runChip(`
@persist Fwd Sprint Attack
event keyPressed(P:entity, Key:string, Down:number, Bind:string) {
  Fwd = P:keyForward()
  Sprint = P:keySprint()
  Attack = P:keyAttack1()
}`);
  pw.pressKey(ply, "w");
  pw.pressKey(ply, "lshift");
  assert.equal(env.Fwd, 1);
  assert.equal(env.Sprint, 1);

  ply.bindsBlocked = true;
  pw.pressKey(ply, "mouse_left");
  assert.equal(env.Fwd, 0);
  assert.equal(env.Attack, 1); // +attack still reaches the game
  chip.stop();
});

test("using a chip fires chipUsed / runOnUse and playerUse", async () => {
  const registry = createCoreRegistry();
  const eventChip = await runChip(`
@persist UsedBy:entity
event chipUsed(P:entity) { UsedBy = P }`, registry);
  const legacyChip = await runChip(`
@persist Uses
if (first()) { runOnUse(1) }
if (useClk()) { Uses++ }`, registry);
  const watcher = await runChip(`
@persist Seen
event playerUse(P:entity, E:entity) { Seen++ }`, registry);

  const pw = registry.world.players;
  const ply = registry.world.localPlayer;
  pw.useEntity(ply, eventChip.chip.entity);
  pw.useEntity(ply, legacyChip.chip.entity);
  pw.useEntity(ply, legacyChip.chip.entity);

  assert.equal(eventChip.env.UsedBy, ply);
  assert.equal(legacyChip.env.Uses, 2);
  assert.equal(watcher.env.Seen, 3);
  for (const c of [eventChip, legacyChip, watcher]) c.chip.stop();
});

test("connect, disconnect, death, spawn and team events with their legacy helpers", async () => {
  const { chip, env, pw } = await runChip(`
@persist Log:string Clk:string
if (first()) {
  runOnPlayerConnect(1)
  runOnDeath(1)
}
if (playerConnectClk()) { Clk += "connect:" + lastConnectedPlayer():name() + ";" }
if (deathClk()) { Clk += "death:" + lastDeathVictim():name() + ";" }
event playerConnected(P:entity) { Log += "join " + P:name() + ";" }
event playerDisconnected(P:entity) { Log += "leave " + P:name() + ";" }
event playerDeath(V:entity, I:entity, A:entity) { Log += "death " + (lastDeathTime(V) >= 0) + " " + (lastDeathAttacker(V) == noentity()) + ";" }
event playerSpawn(P:entity) { Log += "spawn " + P:name() + ";" }
event playerChangedTeam(P:entity, Old:number, New:number) { Log += "team " + Old + ">" + New + ";" }`);

  const bob = pw.createPlayer({ entIndex: 2, userId: 2, name: "Bob" });
  pw.killPlayer(bob);
  pw.spawnPlayer(bob);
  pw.setTeam(bob, 3);
  pw.remove(bob);

  assert.equal(env.Log, "join Bob;death 1 1;spawn Bob;team 0>3;leave Bob;");
  assert.equal(env.Clk, "connect:Bob;death:Bob;");
  chip.stop();
});

test("playerMove event receives movedata and usercmd values", async () => {
  const { chip, env, pw, ply } = await runChip(`
@persist Speed MouseX
event playerMove(P:entity, M:movedata, C:usercmd) {
  Speed = M:getMaxSpeed()
  MouseX = C:getMouseDeltaX()
}`);
  pw.movePlayer(ply, createMoveData({ maxSpeed: 200 }), createUserCmd({ mouseX: -4 }));
  assert.equal(env.Speed, 200);
  assert.equal(env.MouseX, -4);
  chip.stop();
});

test("a failing event handler errors only its own chip", async () => {
  const registry = createCoreRegistry();
  const errors = [];
  const bad = await runChip(`
@strict
event keyPressed(P:entity, Key:string, Down:number, Bind:string) { error("boom") }`, registry, { onError: (err) => errors.push(err.message) });
  const good = await runChip(`
@persist N
event keyPressed(P:entity, Key:string, Down:number, Bind:string) { N++ }`, registry);

  registry.world.players.pressKey(registry.world.localPlayer, "q");
  registry.world.players.releaseKey(registry.world.localPlayer, "q");
  assert.equal(errors.length, 1);
  assert.match(errors[0], /boom/);
  assert.equal(bad.chip.entity.error, true);
  assert.equal(good.env.N, 2);
  bad.chip.stop();
  good.chip.stop();
});

test("keyClk(ply) combined with a table using & (ALX PC CPU pattern)", async () => {
  const { chip, env, pw, ply } = await runChip(`
@persist Log:string KeyUser:entity Keyboard:table
if (first()) {
  KeyUser = player(1)
  Keyboard = table("keyboard" = 1)
  runOnKeys(KeyUser, 1)
}
if (keyClk(KeyUser) & Keyboard) {
  Log += keyClkPressed() + ";"
}`);
  pw.pressKey(ply, "a");
  pw.releaseKey(ply, "a");
  assert.equal(env.Log, "a;a;");
  chip.stop();
});
