// E2 arrays start at index 1, index 0 of the JS array is an unused slot. Functions of the
// core that return an array or take one must follow it.
import test from "node:test";
import assert from "node:assert/strict";
import { createTestCircuit } from "./test_circuit.mjs";

test("wirelink and entity functions use 1-based arrays", async () => {
  const { world, step } = createTestCircuit();
  const memory = await world.spawnEntity("gmod_wire_dhdd", { config: { wirelinkOutput: true } });
  const chip = await world.spawnEntity("gmod_wire_expression2", {
    config: {
      code: `@name Arrays
@inputs M:wirelink
@outputs Cells:string Read:string Ports:string Sent:string
if (~M & M) {
  M:writeArraySimple(10, array(1,2,3))
  Cells = M[9] + "," + M[10] + "," + M[11] + "," + M[12] + "," + M[13]
  local R = M:readArray(10, 3)
  Read = R:count() + " " + R[1,number] + R[2,number] + R[3,number]
  local End = M:writeArray(20, array(5,"hi",6,"x"))
  Cells += " " + M[20] + "," + M[22] + "," + M[24] + " " + M:readString(M[21]) + M:readString(M[23]) + " " + End
  local Self = wirelink()
  Ports = Self:inputs():count() + Self:inputs()[1,string] + " " + Self:outputs():count() + Self:outputs()[1,string]
  local E = entities()
  Sent = (E:count() > 0) + " " + E[E:count(),entity]:isValid() + " " + dsSendDirect("sig", array(entity()), 1)
}`
    }
  });
  await chip.compile(world);
  world.connect(memory.id, "Wirelink", chip.id, "M");
  world.propagateWires();
  for (let i = 0; i < 3; i += 1) {
    step();
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.equal(chip.lastError, "");
  const read = (port) => chip.outputs.get(port).value;
  assert.equal(read("Read"), "3 123");
  // 4 cells, the closing 0, then "hi" and "x" with their zeros
  assert.equal(read("Cells"), "0,1,2,3,0 5,6,0 hix 30");
  assert.equal(read("Ports"), "1M 4Cells");
  assert.equal(read("Sent"), "1 1 1");
});
