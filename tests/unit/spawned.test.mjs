// Props, seats, holograms and constraints that chips make, with our E2 and with the original code of Wiremod, which needs `npm run fetch-wire`.
import test from "node:test";
import assert from "node:assert/strict";
import { toTriple } from "../../js/libs/transform.js";
import { createLuaCircuit, NO_WIREMOD } from "./test_wiremod.mjs";

const out = (entity, name = "Out") => entity.outputs.get(name)?.value;
const round = (values) => toTriple(values).map((value) => Math.round(value * 1000) / 1000 + 0);

/** The same test for both of them. */
function testBoth(name, run) {
  for (const isLua of [false, true]) {
    test(`${name} (${isLua ? "original" : "ours"})`, { skip: isLua && NO_WIREMOD }, async (t) => {
      const circuit = createLuaCircuit(t, { isLua });
      const spawned = () => circuit.registry.world.entities.getAll().filter((ent) => ent.isSpawned);
      await run({ ...circuit, spawned });
      assert.deepEqual(circuit.problems, []);
    });
  }
}

testBoth("props are made, found, moved and go with their chip", async ({ world, chip, step, spawned }) => {
  const maker = await chip(`@name Props
@outputs P:entity Out Class:string Size:vector Made Frozen
@persist Count
@strict
    if (first()) {
      P = propSpawn("models/hunter/plates/plate1x1.mdl", entity():pos() + vec(0, 0, 50), ang(0, 90, 0), 1)
      Class = P:type()
      Size = P:boxSize()
      Frozen = P:isFrozen()
      P:setMass(70)
      P:setPos(entity():pos() + vec(1, 2, 3))
      Out = P:mass()
      Made = propCanCreate()
    }`);
  assert.equal(maker.lastError ?? "", "");
  const [prop] = spawned();
  assert.equal(spawned().length, 1);
  assert.deepEqual([out(maker, "Class"), out(maker), out(maker, "Made"), out(maker, "Frozen")], ["prop_physics", 70, 1, 1]);
  assert.deepEqual(round(out(maker, "Size")), [47.45, 47.45, 3]);
  assert.deepEqual(round(prop.pos.map((value, i) => value - maker.pos[i])), [1, 2, 3]);
  assert.deepEqual(round(prop.angles), [0, 90, 0]);
  await maker.upload(world, "@outputs Out\nOut = 1");
  step(3);
  assert.equal(spawned().length, 1);
  world.removeEntity(maker.id);
  step();
  assert.equal(spawned().length, 0);
});

testBoth("the limit of props per second, and those that go without undo", async ({ world, chip, step, spawned }) => {
  const maker = await chip(`@outputs Out
    propSpawnUndo(0)
    for (I = 1, 6) { Out += propSpawn("models/props_c17/oildrum001.mdl", 1):isValid() }`);
  assert.equal(out(maker), 4);
  assert.equal(spawned().length, 4);
  await maker.upload(world, "@outputs Out\nOut = 1");
  step(3);
  assert.equal(spawned().length, 0);
});

testBoth("an action only works once per tick for a prop", async ({ chip, spawned }) => {
  const maker = await chip(`@outputs Out
    P = propSpawn("models/props_c17/oildrum001.mdl", 1)
    P:setPos(vec(10, 0, 0))
    P:setPos(vec(20, 0, 0))
    P:setAng(ang(0, 45, 0))`);
  assert.equal(maker.lastError ?? "", "");
  assert.deepEqual(round(spawned()[0].pos), [10, 0, 0]);
  assert.deepEqual(round(spawned()[0].angles), [0, 45, 0]);
});

testBoth("holograms: index, scale, parent, limits", async ({ world, chip, step, spawned }) => {
  const maker = await chip(`@outputs E:entity Out Scale:vector Units:vector Color:vector Pos:vector Left Parent:entity Index Amount
    holoCreate(1, entity():pos(), vec(2), ang(0, 90, 0), vec(255, 0, 0), "hq_sphere")
    holoCreate(2, entity():pos() + vec(0, 10, 0))
    holoParent(2, 1)
    holoPos(1, holoPos(1) + vec(0, 0, 100))
    holoAng(1, ang(0, 180, 0))
    E = holoEntity(1)
    Scale = holoScale(1)
    Units = holoScaleUnits(1)
    Color = E:getColor()
    Pos = holoPos(2) - entity():pos()
    Parent = holoEntity(2):parent()
    Index = holoIndex(holoEntity(2))
    Amount = holoAmount()
    Left = holoRemainingSpawns()`);
  assert.equal(maker.lastError ?? "", "");
  assert.equal(spawned().length, 2);
  assert.equal(spawned()[0].className, "gmod_wire_hologram");
  assert.equal(spawned()[0].model, "models/holograms/hq_sphere.mdl");
  assert.deepEqual([round(out(maker, "Scale")), round(out(maker, "Units")), round(out(maker, "Color"))], [[2, 2, 2], [24, 24, 24], [255, 0, 0]]);
  assert.deepEqual(round(out(maker, "Pos")), [-10, 0, 100]);
  assert.equal(out(maker, "Parent"), spawned()[0]);
  assert.deepEqual([out(maker, "Index"), out(maker, "Amount"), out(maker, "Left")], [2, 2, 78]);
  await maker.upload(world, "@outputs Out\nfor (I = 1, 100) { if (holoCanCreate()) { holoCreate(I), Out++ } }");
  step(3);
  assert.equal(out(maker), 80);
  assert.equal(spawned().length, 80);
  world.removeEntity(maker.id);
  step();
  assert.equal(spawned().length, 0);
});

testBoth("constraints between props", async ({ chip, registry, step }) => {
  const maker = await chip(`@outputs A:entity B:entity Out Before After
    A = propSpawn("models/hunter/blocks/cube1x1x1.mdl", vec(0), 1)
    B = propSpawn("models/hunter/blocks/cube1x1x1.mdl", vec(100, 0, 0), 1)
    weld(A, B)
    weld(A, B)
    rope(1, A, vec(), B, vec())
    Before = A:getConstraints():count()
    Out = A:isWeldedTo() == B
    A:constraintBreak("weld")
    After = A:hasConstraints()`);
  assert.equal(maker.lastError ?? "", "");
  step(2);
  assert.deepEqual([out(maker), out(maker, "After")], [1, 1]);
  assert.deepEqual(registry.world.constraints.constraints.map(({ type }) => type), ["Rope"]);
});

testBoth("the player sits down in a seat", async ({ chip, registry, step, spawned }) => {
  const maker = await chip(`@outputs Seat:entity Driver:entity Out Vehicle:entity
    event playerEnteredVehicle(Ply:entity, Car:entity) { Out++, Vehicle = Ply:vehicle() }
    event playerLeftVehicle(Ply:entity, Car:entity) { Out += 10 }
    if (first()) { Seat = seatSpawn("", 1), interval(15) }
    if (clk()) { Driver = Seat:driver(), interval(15) }`);
  assert.equal(maker.lastError ?? "", "");
  const { players, localPlayer } = registry.world, [seat] = spawned();
  assert.equal(seat.className, "prop_vehicle_prisoner_pod");
  players.useEntity(localPlayer, seat);
  step(3);
  assert.deepEqual([out(maker), out(maker, "Driver"), out(maker, "Vehicle")], [1, localPlayer, seat]);
  assert.equal(localPlayer.inVehicle, true);
  registry.world.entities.remove(seat);
  step(3);
  assert.equal(localPlayer.inVehicle, false);
  assert.equal(out(maker), 11);
});

testBoth("bones and forces", async ({ chip, spawned }) => {
  const maker = await chip(`@outputs Out Mass Index:string Bones
    P = propSpawn("models/hunter/blocks/cube1x1x1.mdl", vec(0), 0)
    P:setMass(10)
    B = P:bone(0)
    Bones = P:boneCount()
    Mass = B:mass()
    Out = B:entity() == P
    B:applyForce(vec(100, 0, 0))
    P:applyForce(vec(0, 50, 0))
    Index = toString(B)`);
  assert.equal(maker.lastError ?? "", "");
  assert.deepEqual([out(maker), out(maker, "Mass"), out(maker, "Bones")], [1, 10, 1]);
  assert.deepEqual(round(spawned()[0].vel), [10, 5, 0]);
});

testBoth("effects do nothing that the player would see", async ({ chip }) => {
  const maker = await chip(`@outputs Out
    X = effect():setOrigin(vec(1, 2, 3)):setScale(2)
    Out = effectCanPlay()
    X:play("Explosion")`);
  assert.equal(maker.lastError ?? "", "");
  assert.equal(out(maker), 1);
});

testBoth("a parent takes its children with it, and they go with it", async ({ chip, step, spawned }) => {
  const maker = await chip(`@outputs Local:vector Up:entity
    interval(200)
    if (first()) {
      A = propSpawn("models/hunter/blocks/cube1x1x1.mdl", vec(0), ang(0), 1)
      B = propSpawn("models/hunter/blocks/cube1x1x1.mdl", vec(10, 0, 0), ang(0), 1)
      B:parentTo(A)
      A:setAng(ang(0, 90, 0))
      A:setPos(vec(0, 0, 5))
      Local = B:pos()
      Up = B:parent()
    } else { Up:propDelete() }`);
  assert.equal(maker.lastError ?? "", "");
  assert.deepEqual(round(out(maker, "Local")), [0, 10, 5]);
  assert.equal(out(maker, "Up"), spawned()[0]);
  step(20);
  assert.equal(spawned().length, 0);
});

testBoth("errors with @strict are the same", async ({ chip }) => {
  const errors = [];
  for (const line of [
    "holoPos(5, vec())", 'propSpawn("models/a.mdl", 1):parentTo(noentity())', "owner():propFreeze(1)", 'seatSpawn("", vec(), ang(), 1, "Nothing")',
    "weld(entity(), owner())", "nobone():mass()", "entity():driver()", 'holoCreate(1), holoAnim(1, "idle")', 'sentSpawn("nothing")', "holoBoneScale(1, 2, vec())"
  ]) {
    const entity = await chip(`@strict\n${line}`).catch((err) => err);
    errors.push((entity.lastError ?? entity.message).replace(/^.*?\d+:\d+\)?\s*/, ""));
  }
  assert.deepEqual(errors, [
    "Holo at index 5 does not exist!", "Target prop is invalid.", "You cannot modify players", "Seat type 'Nothing' is invalid", "Cannot constrain players!",
    "Invalid bone!", "Invalid vehicle!", "'idle' does not exist on this model!", "Sent class 'nothing' is not registered nor in entity tab!",
    "Holo at index 1 does not exist!"
  ]);
});
