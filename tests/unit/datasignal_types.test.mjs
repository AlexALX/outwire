// dsGetType() returns the full type names of Wiremod, and the getters are named after them.
import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createChip } from "../../js/expression2/chip/chip.js";

const TYPES = [
  ["number", "5"],
  ["string", '"text"'],
  ["array", "array(1)"],
  ["table", "table(1)"],
  ["vector", "vec(1,2,3)"],
  ["angle", "ang(1,2,3)"],
  ["entity", "entity()"],
  ["vector2", "vec2(1,2)"],
  ["vector4", "vec4(1,2,3,4)"],
  ["matrix2", "matrix2(1,2,3,4)"],
  ["matrix", "identity()"],
  ["matrix4", "matrix4()"],
  ["quaternion", "quat(1,2,3,4)"],
  ["complex", "1+2i"]
];

test("dsGetType() returns the name of the sent type", async () => {
  const registry = createCoreRegistry();
  const getters = TYPES.map(([name], i) => {
    const getter = `dsGet${name[0].toUpperCase()}${name.slice(1)}`;
    return `if (dsClkName()=="s${i}") { local Value = ${getter}() }`;
  });
  const receiver = await createChip(`@name Receiver
@persist Got:string
if (first()) { dsJoinGroup("types") }
if (dsClk()) {
  Got += dsClkName() + "=" + dsGetType() + " "
  ${getters.join("\n  ")}
}`, registry);
  const sender = await createChip(`@name Sender
@inputs Fire
if (~Fire & Fire) {
  ${TYPES.map(([, value], i) => `dsSend("s${i}", "types", ${value})`).join("\n  ")}
}`, registry);

  sender.ports.setInput("Fire", 1);
  registry.world.clock.step(15);
  assert.equal(receiver.vars.Got.trim(), TYPES.map(([name], i) => `s${i}=${name}`).join(" "));
});
