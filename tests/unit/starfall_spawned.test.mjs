// Starfall chips that make props, seats, holograms and constraints with the original libraries: what of it is in the world, and what the client knows.
// It needs `npm run fetch-sf`, without the files of StarfallEx nothing is checked here.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { CircuitWorld } from "../../js/circuit/circuit_world.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { Starfall } from "../../js/starfallex/starfall.js";
import { loadLua, loadScripts, NO_STARFALL } from "./test_starfall.mjs";

const EXTERNAL = new URL("../../external/starfallex/", import.meta.url);
const skip = NO_STARFALL || (!existsSync(new URL("starfall/libs_sv/prop.lua", EXTERNAL)) && "the files of StarfallEx are older, see npm run fetch-sf");

async function start(t) {
  const registry = createCoreRegistry(), game = registry.world;
  const errors = [], printed = [];
  const starfall = new Starfall({ world: game, loadLua, loadScripts, onError: (text) => errors.push(text) });
  t.after(() => starfall.close());
  game.chat.subscribeOutput(({ destination, text }) => destination === "chat" && printed.push(text.replaceAll("\t", " ")));
  const world = new CircuitWorld(ENTITY_CLASSES, { e2: { registry }, starfall });
  const add = (code) => world.spawnEntity("starfall_processor", { config: { files: { "main.txt": code }, mainFile: "main.txt" } });
  const tick = (count = 1) => {
    for (let i = 0; i < count; i += 1) game.clock.step(15);
  };
  const find = (className) => game.entities.getAll().filter((ent) => ent.className === className);
  return { world, game, starfall, errors, printed, add, tick, find };
}

test("props are in the world with their owner, and go with their chip", { skip }, async (t) => {
  const { world, add, tick, find, game, printed, errors } = await start(t);
  const chip = await add(`--@server
    local a = prop.create(Vector(10, 20, 30), Angle(0, 90, 0), "models/props_c17/oildrum001.mdl", true)
    local b = prop.create(Vector(), Angle(), "models/props_c17/oildrum001.mdl", false)
    print(a:getOwner() == owner(), a:isFrozen(), b:isFrozen(), a:getPos(), prop.propsLeft(), prop.spawnRate())
    print(select(2, pcall(prop.create, Vector(), Angle(), "nothing", true)).message)
    b:remove()`);
  assert.equal(chip.lastError, "");
  const [drum] = find("prop_physics");
  assert.deepEqual([drum.pos, drum.angles, drum.model, drum.frozen], [[10, 20, 30], [0, 90, 0], "models/props_c17/oildrum001.mdl", true]);
  tick(3);
  assert.equal(find("prop_physics").length, 1);
  assert.equal(printed[0], "true true false 10 20 30 2 4");
  assert.match(printed[1], /Invalid model: nothing/);
  world.removeEntity(chip.id);
  tick(2);
  assert.deepEqual([find("prop_physics"), errors], [[], []]);
  assert.equal(game.entities.getById(drum.entIndex), null);
});

test("a chip can only make a few props at once, and can leave them behind", { skip }, async (t) => {
  const { world, add, tick, find, printed } = await start(t);
  const chip = await add(`--@server
    prop.setPropClean(false)
    for i = 1, 5 do
      local is_fine, err = pcall(prop.create, Vector(i), Angle(), "models/a.mdl", true)
      if not is_fine then print(i, err.message) end
    end`);
  tick(2);
  assert.match(printed.join(), /^5 .*The props burst limit has been exceeded/);
  assert.equal(find("prop_physics").length, 4);
  world.removeEntity(chip.id);
  tick(2);
  assert.equal(find("prop_physics").length, 4);
});

test("a seat takes the player, and what cannot be made here says so", { skip }, async (t) => {
  const { add, tick, find, game, printed } = await start(t);
  const chip = await add(`--@server
    local seat = prop.createSeat(Vector(5), Angle(), "models/nova/chair_plastic01.mdl", true)
    hook.add("PlayerEnteredVehicle", "", function(ply, v) print("in", v == seat, seat:getDriver() == ply) end)
    print(select(2, pcall(prop.createCustom, Vector(), Angle(), { { Vector(), Vector(1), Vector(0, 1), Vector(0, 0, 1) } }, true)).message)
    print(select(2, pcall(prop.createComponent, Vector(), Angle(), "starfall_screen", "models/a.mdl", true)).message)
    print(select(2, pcall(prop.createRagdoll, "models/a.mdl", true)).message)`);
  assert.equal(chip.lastError, "");
  const [seat] = find("prop_vehicle_prisoner_pod");
  game.players.enterVehicle(game.localPlayer, seat);
  tick(2);
  assert.match(printed.shift(), /custom props are not supported here/);
  assert.match(printed.shift(), /'starfall_screen' cannot be made here/);
  assert.match(printed.shift(), /Invalid model/);
  assert.deepEqual(printed, ["in true true"]);
});

test("the client knows the holograms of the server, with their scale and clips", { skip }, async (t) => {
  const { world, starfall, add, tick, find, printed, errors } = await start(t);
  const chip = await add(`--@shared
    if SERVER then
      local holo = hologram.create(Vector(1, 2, 3), Angle(), "models/holograms/cube.mdl", Vector(2, 3, 4))
      holo:setParent(chip())
      holo:setClip(1, true, Vector(0, 0, 5), Vector(0, 0, 1), chip())
      print(holo:getScale(), holo:getMoveType() == MOVETYPE.NOCLIP, hologram.hologramsLeft(), holo:isValidPhys())
      hook.add("ClientInitialized", "", function(ply) net.start("holo") net.writeEntity(holo) net.send(ply) end)
      timer.simple(0.3, function() holo:setScale(Vector(7)) end)
    else
      net.receive("holo", function() net.readEntity(function(ent)
        local holo = ent:toHologram()
        print("client", holo:getScale(), holo:getPos(), holo:getParent() == chip())
        timer.simple(0.6, function() print("later", holo:getScale()) end)
        local m = Matrix() m:setScale(Vector(2)) holo:setRenderMatrix(m)
      end) end)
    end`);
  assert.equal(chip.lastError, "");
  tick(10);
  const [holo] = find("starfall_hologram");
  const [clip] = starfall.client.run(`
    local holo = Entity(...)
    return holo.clips[1].normal.z .. " " .. holo.clips[1].origin.z .. " " .. holo.clips[1].entity:GetClass()`, "=test", holo.entIndex);
  assert.equal(clip, "1 5 starfall_processor");
  tick(50);
  assert.deepEqual(printed, ["2 3 4 true 199 false", "client 2 3 4 1 2 3 true", "later 7 7 7"]);
  // OnScaleChanged() of the original gets the new value
  assert.deepEqual(starfall.client.run("return Entity(...).HoloMatrix:GetScale().x", "=test", holo.entIndex), [7]);
  world.removeEntity(chip.id);
  tick(3);
  assert.deepEqual([find("starfall_hologram"), errors], [[], []]);
});

test("holograms of the client are only on its side", { skip }, async (t) => {
  const { world, game, starfall, add, tick, printed, errors } = await start(t);
  const count = game.entities.getAll().length;
  const chip = await add(`--@client
    local holo = hologram.create(chip():getPos() + Vector(0, 0, 10), Angle(), "models/holograms/cube.mdl", Vector(0.5))
    local child = hologram.create(holo:getPos() + Vector(5, 0, 0), Angle(), "models/holograms/cube.mdl")
    print(type(holo), holo:isValid(), holo:entIndex(), holo:getScale(), holo:getOwner() == owner(), hologram.hologramsLeft())
    child:setParent(holo)
    holo:setParent(chip())
    holo:setSize(Vector(3))
    holo:setColor(Color(1, 2, 3))
    hook.add("tick", "", function()
      if not moved then moved = true holo:setAngles(Angle(0, 90, 0)) return end
      hook.remove("tick", "")
      local pos = child:getPos() - holo:getPos()
      print(math.round(pos.x), math.round(pos.y), child:getParent() == holo, #find.byClass("starfall_hologram")) -- the original does not find its own
      holo:remove()
      timer.simple(0.1, function() print(isValid(holo), isValid(child), hologram.hologramsLeft()) end)
    end)`);
  assert.equal(chip.lastError, "");
  tick(3);
  assert.equal(game.entities.getAll().length, count + 1); // only the chip
  tick(20);
  const [first, second, third] = printed;
  assert.deepEqual(errors, []);
  assert.match(first, / true -1 0.5 0.5 0.5 true 198$/);
  assert.deepEqual([second, third], ["0 5 true 0", "false true 199"]);
  const [server] = starfall.realm.run(`local n = 0 for _, child in pairs(Entity(...):GetChildren()) do n = n + 1 end return n + #ents.FindByClass("starfall_hologram")`,
    "=test", chip.entIndex);
  assert.equal(server, 0);
  world.removeEntity(chip.id);
  tick(3);
  assert.deepEqual([game.entities.locals.size, errors], [0, []]);
});

test("holograms of the client follow entities that the server moves", { skip }, async (t) => {
  const { add, tick, game, errors } = await start(t);
  const chip = await add(`--@shared
    if SERVER then timer.simple(0.3, function() chip():setPos(chip():getPos() + Vector(100, 0, 0)) end) return end
    hologram.create(chip():getPos(), Angle(), "models/holograms/cube.mdl"):setParent(chip())`);
  tick(10);
  const [holo] = game.entities.locals.values(), before = [...holo.pos];
  tick(20);
  assert.deepEqual([chip.lastError, holo.pos, errors], ["", [before[0] + 100, before[1], before[2]], []]);
});

test("constraints hold props together until somebody takes them off", { skip }, async (t) => {
  const { world, add, tick, game, printed, errors } = await start(t);
  const chip = await add(`--@server
    local function make(x) return prop.create(Vector(x), Angle(), "models/a.mdl", true) end
    local a, b = make(0), make(50)
    local left = constraint.constraintsLeft()
    local weld = constraint.weld(a, b)
    local rope = constraint.rope(1, a, b, 0, 0, Vector(), Vector(), 50, 5)
    constraint.elastic(1, a, b, 0, 0, Vector(), Vector())
    constraint.setElasticLength(1, a, 20)
    constraint.keepupright(a, Angle())
    constraint.ballsocket(a, game.getWorld(), 0, 0, Vector())
    local types = {}
    for _, item in ipairs(constraint.getTable(a)) do types[#types + 1] = item.Type .. (item.Ent2 == b and "+" or "") end
    print(table.concat(types, " "), left - constraint.constraintsLeft(), weld:isValid())
    weld:remove()
    constraint.breakType(a, "Rope")
    timer.simple(0.1, function()
      print(weld:isValid(), rope:isValid(), #constraint.getTable(a), left - constraint.constraintsLeft())
      constraint.breakAll(a)
      print(#constraint.getTable(a), left - constraint.constraintsLeft())
      constraint.nocollide(a, b)
      print(select(2, pcall(constraint.weld, a, owner())).message)
    end)`);
  assert.equal(chip.lastError, "");
  tick(20);
  assert.deepEqual(printed.slice(0, 3), ["Weld+ Rope+ Elastic+ Keepupright Ballsocket 5 true", "false false 3 3", "0 0"]);
  assert.match(printed[3], /Can only constrain entities with physics/);
  assert.deepEqual(game.constraints.constraints.map(({ type }) => type), ["NoCollide"]);
  world.removeEntity(chip.id);
  tick(3);
  assert.deepEqual([game.constraints.constraints, errors], [[], []]);
});

for (const name of ["basic_moving_hologram", "basic_shared_holograms", "setpos_methods"]) {
  const file = new URL(`starfall/examples/${name}.lua`, EXTERNAL);
  test(`the example ${name} of StarfallEx runs`, { skip: skip || (!existsSync(file) && "the example is missing, see npm run fetch-sf") }, async (t) => {
    const { add, tick, game, errors } = await start(t);
    const chip = await add(readFileSync(file, "utf8"));
    tick(200);
    assert.deepEqual([chip.lastError, errors], ["", []]);
    assert.ok([...game.entities.getAll(), ...game.entities.locals.values()].some(({ isSpawned }) => isSpawned));
  });
}
