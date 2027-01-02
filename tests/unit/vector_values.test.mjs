import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createChip } from "../../js/expression2/chip/chip.js";
import { WireEntity } from "../../js/wire/wire_entity.js";

test("forces are taken from vectors and angles", async () => {
  const registry = createCoreRegistry();
  const code = "applyForce(vec(20, 40, 60)) applyAngForce(ang(20, 40, 60))";
  const { entity } = await createChip(code, registry);
  assert.deepEqual(entity.vel, [20, 40, 60]);
  assert.deepEqual(entity.angVel, [1, 2, 3]);
});

/** Runs the code of a chip at 10,20,30 that is turned by 90 degrees, returns its output Text. */
async function run(code) {
  const registry = createCoreRegistry();
  const { vars } = await createChip(`@outputs Text:string\n${code}`, registry, {
    entity: registry.world.entities.add(new WireEntity({
      className: "gmod_wire_expression2",
      pos: [10, 20, 30],
      angles: [0, 90, 0]
    }))
  });
  return vars.Text;
}

test("vectors and angles of entities can be kept in arrays and tables", async () => {
  for (const [type, value, expected] of [
    ["vector", "entity():pos()", "vec(10,20,30)"],
    ["vector", "round(entity():toWorld(vec(5, 0, 0)))", "vec(10,25,30)"],
    ["vector", "entity():boxMax()", "vec(8,8,8)"],
    ["vector", "owner():shootPos()", "vec(0,0,64)"],
    ["vector4", "entity():getColor4()", "[255,255,255,255]"],
    ["angle", "entity():angles()", "ang(0,90,0)"]
  ]) {
    for (const create of ["array()", "table()"]) {
      const text = await run(`local R = ${create}
R[1, ${type}] = ${value}
Text = R[1, ${type}]:toString()`);
      assert.equal(text, expected, `${value} in ${create}`);
    }
    assert.equal(await run(`Text = array(${value})[1, ${type}]:toString()`), expected, `array(${value})`);
    assert.equal(await run(`Text = table("a" = ${value})["a", ${type}]:toString()`), expected, `table(${value})`);
  }
});

test("vectors are turned by the angles of an entity", async () => {
  assert.equal(await run("Text = round(vec(1, 0, 0):rotate(entity():angles())):toString()"), "vec(0,1,0)");
  assert.equal(
    await run("Text = round(toWorld(vec(1, 0, 0), ang(), vec(5, 5, 5), entity():angles())):toString()"),
    "vec(5,6,5)"
  );
});

test("the color of an entity is set by a vector", async () => {
  const code = `entity():setColor(vec(10, 20, 30), 40)
Text = entity():getColor4():toString() + entity():getColor4():w()`;
  assert.equal(await run(code), "[10,20,30,40]40");
});

test("changed() compares entities", async () => {
  const text = await run(`function number check(E:entity) { return changed(E) }
Text = "" + check(noentity()) + check(entity()) + check(entity()) + check(owner()) + check(noentity())`);
  assert.equal(text, "11011");
});
