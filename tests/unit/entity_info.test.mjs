// Functions about the place, the size and the owner of entities, and the fields E[Key, type].
import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createChip } from "../../js/expression2/chip/chip.js";

/** Runs a chip that has the entity `options` as E. */
async function run(code, options = {}, registry = createCoreRegistry()) {
  const ent = registry.world.entities.createEntity({ className: "prop_physics", ...options });
  const start = (source, ownerId) =>
    createChip(`@inputs Run\n@persist Out:string E:entity\nE = entity(${ent.entIndex})\n${source}`, registry, { ownerId });
  const chip = await start(code);
  return { registry, ent, chip, env: chip.vars, start };
}

const ROUND = `
function string r(V:vector) { return round(V + vec(0.0001), 2):toString() + " " }
function string r(A:angle) { return round(A + ang(0.0001), 2):toString() + " " }
`;

test("axes of an entity", async () => {
  const { env } = await run(`${ROUND}
Out = r(E:forward()) + r(E:right()) + r(E:up())`, { angles: [0, 90, 0] });
  assert.equal(env.Out.trim(), "vec(0,1,0) vec(1,0,0) vec(0,0,1)");
});

test("directions and angles go from the entity to the world and back", async () => {
  const { env } = await run(`${ROUND}
Out = r(E:toWorldAxis(vec(1, 0, 0))) + r(E:toLocalAxis(vec(0, 1, 0)))
Out += r(E:toWorld(ang(0, 30, 0))) + r(E:toLocal(ang(0, 30, 0)))
Out += r(E:toLocal(E:toWorld(ang(10, 20, 30))))`, { pos: [100, 0, 0], angles: [0, 90, 0] });
  assert.equal(env.Out.trim(), "vec(0,1,0) vec(1,0,0) ang(0,120,0) ang(0,-60,0) ang(10,20,30)");
});

test("heading() is made of the elevation and the bearing", async () => {
  const { env } = await run(`
local H = E:heading(vec(100, 100, 50))
Out = "" + (abs(H:pitch() - E:elevation(vec(100, 100, 50))) < 0.001)
Out += (abs(H:yaw() - E:bearing(vec(100, 100, 50))) < 0.001)
Out += " " + round(H:yaw(), 3) + " " + H:roll()`, { pos: [100, 0, 50], angles: [0, 45, 0] });
  assert.equal(env.Out, "11 -45 0");
});

test("sizes of an entity that is turned", async () => {
  const registry = createCoreRegistry();
  const { env, ent, chip } = await run(`${ROUND}
if (Run) {
  Out = r(E:aabbMin()) + r(E:aabbMax()) + r(E:aabbSize()) + r(E:boxCenter()) + r(E:boxCenterW())
  Out += r(E:aabbWorldMin()) + r(E:aabbWorldMax()) + r(E:aabbWorldSize()) + r(E:massCenter())
  Out += E:volume() + " " + E:surfaceArea() + " " + round(E:radius(), 3)
}`, { pos: [100, 0, 0], angles: [0, 90, 0] }, registry);
  ent.boundsMin = [0, 0, 0];
  ent.boundsMax = [10, 20, 30];
  chip.ports.setInput("Run", 1);
  assert.equal(env.Out, [
    "vec(0,0,0) vec(10,20,30) vec(10,20,30) vec(5,10,15) vec(90,5,15)",
    "vec(80,0,0) vec(100,10,30) vec(20,10,30) vec(90,5,15)",
    "6000 2200 18.708"
  ].join(" "));
});

test("velocities", async () => {
  const { env, ent, chip } = await run(`${ROUND}
if (Run) {
  Out = r(E:velL()) + r(E:angVelVector()) + r(E:velAtPoint(E:pos() + vec(0, 10, 0)))
  Out += "" + E:isAsleep()
} else {
  Out = "" + E:isAsleep()
}`, { angles: [0, 90, 0] });
  assert.equal(env.Out, "1");
  ent.vel = [0, 5, 0];
  ent.angVel = [0, 180, 0];
  chip.ports.setInput("Run", 1);
  // It turns around its up axis: a point on its left side moves by -X of the world with a half turn per second
  assert.equal(env.Out, `vec(5,0,0) vec(0,0,180) vec(-${(Math.PI * 10).toFixed(2)},5,0) 0`);
});

test("checks tell players from other entities", async () => {
  const code = (e) => `Out += ${["isPlayer", "isAlive", "isNPC", "isVehicle", "isWeapon", "isValidPhysics", "isOnFire"]
    .map((name) => `${e}:${name}()`).join(' + "" + ')} + " "`;
  const { env } = await run(`${code("E")}\n${code("owner()")}\n${code("noentity()")}`);
  assert.equal(env.Out.trim(), "0000010 1100000 0000000");
});

test("owner() is the player who owns the entity", async () => {
  const registry = createCoreRegistry();
  const other = registry.world.players.createPlayer({ name: "Other", steamId: "STEAM_0:0:7" });
  const foreign = registry.world.entities.createEntity({ ownerId: "STEAM_0:0:7" });
  const { env } = await run(`
Out = (E:owner() == owner()) + " " + (entity():owner() == owner()) + " " + (owner():owner() == owner())
Out += " " + entity(${foreign.entIndex}):owner():name() + " " + entity(${other.entIndex}):owner():isValid()`, {}, registry);
  assert.equal(env.Out, "1 1 1 Other 0");
});

test("setMass() is for the chip and has limits", async () => {
  const { env } = await run(`
setMass(50), Out = entity():mass() + " "
setMass(-5), Out += entity():mass() + " "
setMass(1e9), Out += entity():mass()`);
  assert.equal(env.Out, "50 0.001 50000");
});

test("materials and collisions can be changed", async () => {
  const { env, ent, chip } = await run(`
E:setSubMaterial(1, "models/debug/debugwhite")
E:noCollideAll(!Run)
Out = E:getSubMaterial(1) + "|" + E:getSubMaterial(2)`);
  assert.equal(env.Out, "models/debug/debugwhite|");
  assert.equal(ent.collisionGroup, 20);
  chip.ports.setInput("Run", 1);
  assert.equal(ent.collisionGroup, 0);
});

test("a matrix has the axes and the place of an entity", async () => {
  const { env } = await run(`${ROUND}
local M = matrix(E)
local M4 = matrix4(E)
Out = r(M:x()) + r(M:y()) + r(M:z()) + r(M4:x()) + r(M4:y()) + r(M4:z()) + r(M4:pos())
Out += (matrix(noentity()) == matrix()) + " " + (matrix4(noentity()) == matrix4())`,
  { pos: [1, 2, 3], angles: [0, 90, 0] });
  const axes = "vec(0,1,0) vec(-1,0,0) vec(0,0,1)";
  assert.equal(env.Out, `${axes} ${axes} vec(1,2,3) 1 1`);
});

test("fields of an entity keep values of all types", async () => {
  const { env } = await run(`
Out = E["none", number] + E["none", string] + E["none", vector]:toString() + E["none", table]:count() + " "
E["n", number] = 5
E["s", string] = "text"
E["v", vector] = vec(1, 2, 3)
E["e", entity] = E
E["c", complex] = 1 + 2i
E["t", table] = table(1, 2)
Out += E["n", number] + E["s", string] + E["v", vector]:toString() + (E["e", entity] == E) + E["c", complex]:toString() + E["t", table]:count() + " "
E["e", entity] = noentity()
local None = noentity()
None["n", number] = 7
Out += E["e", entity]:isValid() + "" + None["n", number]`);
  assert.equal(env.Out, "0vec(0,0,0)0 5textvec(1,2,3)11+2i2 00");
});

test("vON keeps the entities themselves", async () => {
  const { env, ent } = await run(`local R = vonDecode(vonEncode(array(E, owner())))
local T = vonDecodeTable(vonEncode(table(E, owner())))
Out = R[1, entity]:type() + " " + (R[1, entity] == E) + (R[2, entity] == owner()) + (T[1, entity] == E) + (T[2, entity] == owner())`);
  assert.equal(env.Out, `${ent.className} 1111`);
});

test("chips of a player share the fields until the entity is removed", async () => {
  const { registry, ent, start } = await run(`E["key", number] = 5`);
  const read = `Out = "" + E["key", number]`;
  const second = await start(read);
  const foreign = await start(read, "STEAM_0:0:7");
  assert.equal(second.vars.Out, "5");
  assert.equal(foreign.vars.Out, "0");

  registry.world.entities.remove(ent);
  registry.world.entities.createEntity({ entIndex: ent.entIndex });
  const third = await start(read);
  assert.equal(third.vars.Out, "0");
});
