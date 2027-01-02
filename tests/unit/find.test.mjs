// The library "find" of E2, ours and the original one, which needs `npm run fetch-wire`.
import test from "node:test";
import assert from "node:assert/strict";
import { createLuaCircuit, NO_WIREMOD } from "./test_wiremod.mjs";

const SETUP = `
    if (first()) {
      propSpawnEffect(0)
      for (I = 1, 3) { propSpawn("models/hunter/plates/plate1x1.mdl", vec(I * 100, 0, 1000), 1) }
      propSpawn("models/props_c17/oildrum001.mdl", vec(0, 300, 1000), 1)
    }`;

/** Runs code with the props of SETUP in both of them: what it prints and what it costs has to be the same. */
function testBoth(name, code, expected) {
  test(name, { skip: NO_WIREMOD }, async (t) => {
    for (const isLua of [false, true]) {
      const { registry, chip, step, chat, problems } = createLuaCircuit(t, { isLua });
      registry.world.players.createPlayer({ name: "Guest", steamId: "STEAM_0:1:5" });
      await chip(SETUP);
      step(10);
      const searcher = await chip(code);
      step(20);
      assert.deepEqual([searcher.lastError ?? "", chat.map((text) => text.trim()), problems], ["", expected, []], isLua ? "original" : "ours");
    }
  });
}

testBoth("searches by place, class, model and player", `
    local N = vec(0, 0, 1000)
    print(findInSphere(N, 150), findInBox(vec(250, 50, 1010), vec(90, -50, 990)))
    print(findInCone(N, vec(1, 0, 0), 1000, 10), findResult(1):pos()[1], findResult(4):isValid(), findCount())
    print(findByClass("prop_*"), findByClass("PROP_PHYSICS"), findByClass("prop"), findByModel("models/props_c17/*"))
    print(findPlayerByName("gue"):name(), findPlayerBySteamID("STEAM_0:1:5"):name(), findCanQuery(), findMax())`,
["1\t2", "3\t300\t0\t7", "4\t4\t0\t1", "Guest\tGuest\t1\t10"]);

testBoth("the lists of what is found or not", `
    findExcludePlayerProps(owner():name()) # does nothing in the original
    findExcludeModel("plate1x1")
    print(findByClass("prop_*"))
    findAllowModel("plate1x1") findIncludeClass("physics") findIncludePlayer("Guest")
    print(findInSphere(vec(), 50000))
    findDisallowClass("physics")
    print(findInSphere(vec(), 50000) + " " + find():name())
    findClearWhiteList() findExcludePlayerProps(owner()) findExcludePlayerProps("Guest")
    print(findByClass("*") + " " + find():name())
    findClearBlackList() findIncludeEntities(array(noentity()))
    print(findByClass("prop_*"))
    findIncludeModel("nothing-like.this")
    print(findByClass("prop_*"))`,
["1", "5", "1 Guest", "1 Guest", "4", "0"]);

testBoth("sorting and clipping", `
    findByClass("prop_physics")
    print(findSortByDistance(vec(310, 0, 1000)), find():pos()[1], findClosest(vec(0, 290, 1000)):pos()[2], findToArray():count())
    print(findClipToModel("plate"), findClipFromSphere(vec(100, 0, 1000), 50), findClipToBox(vec(500, 50, 2000), vec(250, -50, 0)), find():pos()[1])
    findByClass("prop_*")
    print(findClipToRegion(vec(150, 0, 0), vec(1, 0, 0)), findClipFromEntity(findResult(1)), findClipToEntity(noentity()), findClipToPlayerProps(owner()))
    print(findClipToClass("PROP"), findClipToEntities(array(owner())), findClipFromName("x"), findCount())`,
["4\t300\t300\t4", "3\t2\t1\t300", "2\t1\t-1\t1", "1\t0\t0\t8"]);

test("searches come back with the time, and too many are an error with @strict", async (t) => {
  for (const isLua of NO_WIREMOD ? [false] : [false, true]) {
    const { chip, step, chat } = createLuaCircuit(t, { isLua });
    const own = await chip(`@strict
    interval(1000)
    try { for (I = 1, 20) { findByClass("prop_*") } } catch (E:string) { print(E, findCount()) }`);
    step(70);
    const message = "You cannot send a new find request yet!\t0";
    assert.deepEqual([own.lastError ?? "", ...chat.map((text) => text.trim())], ["", message, message]);
  }
});

test("removed entities leave the lists", async (t) => {
  for (const isLua of NO_WIREMOD ? [false] : [false, true]) {
    const { chip, step, chat } = createLuaCircuit(t, { isLua });
    await chip(SETUP);
    step(10);
    await chip(`if (first()) { findByClass("prop_*") findResult(1):propDelete() timer("later", 100) } else { print(findToArray():count(), find():isValid()) }`);
    step(20);
    assert.deepEqual(chat.map((text) => text.trim()), ["3\t1"]);
  }
});
