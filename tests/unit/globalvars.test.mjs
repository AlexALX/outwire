// Global tables that chips share (globalvars.lua)
import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createChip } from "../../js/expression2/chip/chip.js";

function createChips() {
  const registry = createCoreRegistry();
  return (code, ownerId = "local") => createChip(code, registry, { ownerId });
}

test("chips of a player share a table, others have their own", async () => {
  const run = createChips();
  await run(`G = gTable("a") G["x", number] = 5 G[7, string] = "seven" G["x", vector] = vec(1, 2, 3)
S = gTable("a", 1) S["x", number] = 9`);
  const read = `@outputs X Seven:string V:vector Shared Count
G = gTable("a") X = G["x", number] Seven = G["7", string] V = G["x", vector] Count = G:count()
Shared = gTable("a", 1)["x", number]`;
  const own = await run(read);
  assert.deepEqual([own.vars.X, own.vars.Seven, own.vars.Shared, own.vars.Count], [5, "seven", 9, 3]);
  assert.deepEqual([own.vars.V.x, own.vars.V.y, own.vars.V.z], [1, 2, 3]);
  const foreign = await run(read, "STEAM_0:1:5");
  assert.deepEqual([foreign.vars.X, foreign.vars.Seven, foreign.vars.Shared, foreign.vars.Count], [0, "", 9, 0]);
});

test("values of every type can be removed", async () => {
  const run = createChips();
  const chip = await run(`@outputs Text:string
G = gTable("a")
G["n", number] = 5 G["v", vector] = vec(1, 2, 3) G["v2", vector2] = vec2(4, 5) G["e", entity] = entity()
G["w", wirelink] = entity():wirelink() G["n2", number] = 6
Text += G:removeNumber("n") + ";" + G:removeNumber("n") + ";" + G:removeVector2("v2"):toString() + ";" + G:count()
gRemoveAllVectors() Text += ";" + G:count()
gRemoveAllNumbers("a") Text += ";" + G:count()
gRemoveAll() Text += ";" + G:count()`);
  assert.equal(chip.vars.Text, "5;0;[4,5];4;3;2;0");
});

test("foreach goes through the values of one type until another one comes", async () => {
  const run = createChips();
  const chip = await run(`@outputs Text:string
G = gTable("a") G["a", number] = 1 G["b", number] = 2 G["c", string] = "three" G["d", number] = 4
foreach (K:string, V:number = G) { Text += K + "=" + V + ";" }
foreach (K:string, V:string = G) { Text += K + V }`);
  assert.equal(chip.vars.Text, "na=1;nb=2;", "keys have the id of the type in front, as in the original");
});

test("gTableSafe is for chips with the same code", async () => {
  const run = createChips();
  const code = `@outputs Count\nG = gTableSafe(0) G["count", number] = G["count", number] + 1 Count = G["count", number]`;
  await run(code);
  assert.equal((await run(code)).vars.Count, 2);
  assert.equal((await run(`${code} # other`)).vars.Count, 1);
});
