// Rangers hit entities of the world. What works without entities is in
// tests/expression2/runtime/libraries/ranger.txt.
import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createChip } from "../../js/expression2/chip/chip.js";

/** Runs a chip in the middle of a world with boxes of 16 units, whose numbers start at 2. */
async function run(code, boxes = []) {
  const registry = createCoreRegistry();
  const world = registry.world.entities;
  registry.world.localPlayer.pos = [0, 5000, 0];
  const entities = boxes.map((pos) => world.createEntity({ className: "prop_physics", pos }));
  const chip = await createChip(`@inputs Run\n@persist [Out Second]:string\n${code}`, registry);
  return { registry, world, entities, chip, env: chip.vars };
}

const HELPERS = `
function string round3(V:vector) { return round(V, 3):toString() }
function string show(R:ranger) {
  return R:hit() + " " + R:entity():id() + " " + round(R:distance(), 3) + " " + round3(R:position()) + " " + round3(R:hitNormal())
}
`;

test("a ranger stops at the first entity above the chip and misses the chip itself", async () => {
  const { env, entities } = await run(`${HELPERS}
Out = show(ranger(1000))
Second = show(ranger(50))`, [[0, 0, 200], [0, 0, 100]]);
  assert.equal(env.Out, `1 ${entities[1].entIndex} 92 vec(0,0,92) vec(0,0,-1)`);
  assert.equal(env.Second, "0 0 50 vec(0,0,50) vec(0,0,0)");
});

test("filters and flags are for one ranger only, unless they persist", async () => {
  const { env, entities } = await run(`
function ids() {
  Out += rangerOffset(vec(0, 0, 20), vec(0, 0, 1000)):entity():id() + " "
}
rangerFilter(entity(2))
ids()
ids()
rangerFilter(array(entity(2), entity(3)))
ids()
rangerWhitelist(1)
rangerFilter(entity(3))
ids()
rangerWhitelist(1)
ids()
rangerHitEntities(0)
ids()
rangerPersist(1)
rangerFilter(entity(2))
ids()
ids()
rangerReset()
ids()`, [[0, 0, 100], [0, 0, 200]]);
  assert.deepEqual(entities.map((ent) => ent.entIndex), [2, 3]);
  assert.equal(env.Out.trim(), "3 2 0 3 0 0 3 3 2");
});

test("settings that do not persist are gone in the next execution", async () => {
  const { env, chip } = await run(`
if (first()) { rangerFlags("iwz") } else { Out += rangerFlags() + ";" }
if (Run == 2) { rangerPersist(1), rangerFlags("z") }`);
  chip.ports.setInput("Run", 1);
  chip.ports.setInput("Run", 2);
  chip.ports.setInput("Run", 3);
  assert.equal(env.Out, "e;e;z;");
});

test("a ranger with a filter hits the chip too", async () => {
  const { env } = await run(`
Out = "" + (rangerOffset(vec(0, 0, 50), vec(0, 0, -50)):entity() == entity())
rangerFilter(entity(2))
Second = "" + (rangerOffset(vec(0, 0, 50), vec(0, 0, -50)):entity() == entity())`, [[500, 0, 0]]);
  assert.equal(env.Out, "0");
  assert.equal(env.Second, "1");
});

test("skewed and angled rangers follow the axes of the chip", async () => {
  const { env, chip } = await run(`${HELPERS}
if (first() | Run) {
  Out = round3(ranger(10, 1, 0):position()) + round3(ranger(10, 0, 1):position())
  Second = round3(rangerAngle(10, 90, 0):position()) + round3(rangerAngle(10, 0, -90):position())
}`);
  const side = 7.071;
  assert.equal(env.Out, `vec(0,-${side},${side})vec(${side},0,${side})`);
  assert.equal(env.Second, "vec(0,10,0)vec(10,0,0)");
  // The chip lies on its side now: up is -Y
  chip.entity.angles = [0, 0, 90];
  chip.entity.pos = [100, 0, 0];
  chip.ports.setInput("Run", 1);
  assert.equal(env.Out, `vec(100,-${side},-${side})vec(${100 + side},-${side},0)`);
});

test("rangers between two points and from an entity", async () => {
  const { env, entities } = await run(`${HELPERS}
Out = show(rangerOffset(vec(100, 0, 0), vec(200, 0, 0)))
Second = show(rangerOffset(1000, vec(100, 0, 0), vec(5, 0, 0)))
Second += "|" + show(ranger(entity(2), 1000))`, [[150, 0, 0], [150, 0, 80]]);
  const [first, second] = entities.map((ent) => ent.entIndex);
  assert.equal(env.Out, `1 ${first} 42 vec(142,0,0) vec(-1,0,0)`);
  assert.equal(env.Second, `1 ${first} 42 vec(142,0,0) vec(-1,0,0)|1 ${second} 72 vec(150,0,72) vec(0,0,-1)`);
});

test("a ranger that starts inside of an entity", async () => {
  const { env } = await run(`
local R = rangerOffset(vec(150, 0, 0), vec(200, 0, 0))
Out = R:startSolid() + " " + R:hit() + " " + R:fraction() + " " + R:distance()`, [[150, 0, 0]]);
  assert.equal(env.Out, "1 1 0 0");
});

test("rangerDefaultZero() gives a distance of 0 for a miss", async () => {
  const { env } = await run(`
rangerDefaultZero(1)
local R = ranger(100)
Out = R:distance() + " " + R:fraction()
rangerDefaultZero(1)
Second = "" + ranger(100):distance()
rangerIgnoreWorld(1), rangerDefaultZero(1), rangerHitEntities(0)
Second += " " + ranger(100):distance()`);
  assert.equal(env.Out, "0 0");
  assert.equal(env.Second, "0 0");
});

test("a hull hits what a line misses", async () => {
  const { env, entities } = await run(`${HELPERS}
Out = show(rangerOffset(vec(0, 0, 100), vec(200, 0, 100)))
Second = show(rangerOffsetHull(vec(0, 0, 100), vec(200, 0, 100), vec(8, 8, 8)))
# Corners may come in any order
Second += "|" + show(rangerOffsetHull(vec(0, 0, 100), vec(200, 0, 100), vec(4, 4, 4), vec(-4, -4, -4)))
Second += "|" + rangerOffsetHull(vec(0, 0, 100), vec(200, 0, 100), vec(2, 2, 2)):hit()
# The box of an entity
Second += "|" + round(rangerOffsetHull(entity(2), vec(0, 0, 100), vec(200, 0, 100)):hit())`,
  [[100, 0, 111]]);
  const hit = `1 ${entities[0].entIndex} 88 vec(88,0,100) vec(-1,0,0)`;
  assert.equal(env.Out, "0 0 200 vec(200,0,100) vec(0,0,0)");
  assert.equal(env.Second, `${hit}|${hit}|0|0`);
});

test("rangers see entities that are turned, not those that are not solid", async () => {
  const { env, entities, chip } = await run(`
Out = "" + round(rangerOffset(vec(0, 0, 100), vec(200, 0, 100)):distance(), 2)`, [[100, 0, 100]]);
  assert.equal(env.Out, "92");
  entities[0].angles = [0, 45, 0];
  chip.ports.setInput("Run", 1);
  assert.equal(env.Out, String(Math.round((100 - 8 * Math.SQRT2) * 100) / 100));
  entities[0].solid = 0;
  chip.ports.setInput("Run", 2);
  assert.equal(env.Out, "200");
});

test("eyeTrace() starts at the eyes of the player and does not hit the player", async () => {
  const { env, registry, world, chip } = await run(`
local R = Run ? owner():eyeTrace() : owner():eyeTraceCursor()
Out = R:entity():id() + " " + (R:pos():distance(owner():shootPos()) > 0)`);
  const ply = registry.world.localPlayer;
  assert.equal(env.Out, "0 1");
  const target = world.createEntity({ pos: [ply.eyePos[0], ply.eyePos[1], ply.eyePos[2] + 100] });
  ply.eyeAngles = [-90, 0, 0];
  chip.ports.setInput("Run", 1);
  assert.equal(env.Out, `${target.entIndex} 1`);
});

test("toTable() has the fields of the trace", async () => {
  const { env, entities } = await run(`
local T = ranger(1000):toTable()
Out = T["Hit", number] + " " + T["Entity", entity]:id() + " " + T["HitPos", vector]:z()
Second = "" + ranger(50):toTable()["Entity", entity]:isValid()`, [[0, 0, 100]]);
  assert.equal(env.Out, `1 ${entities[0].entIndex} 92`);
  assert.equal(env.Second, "0");
});
