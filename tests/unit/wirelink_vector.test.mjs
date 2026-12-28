import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createChip } from "../../js/expression2/chip/chip.js";
import { makeVec } from "../../js/world/vector.js";
import { WireEntity } from "../../js/wire/wire_entity.js";

/** Something with 16 cells and the ports X, Y and Z. */
class Device extends WireEntity {
  constructor() {
    super();
    this.memory = new Float64Array(16);
    for (const [i, name] of ["X", "Y", "Z"].entries()) {
      this.defineInput(name, "n");
      this.defineOutput(name, "n", 4 + i);
    }
    this.defineOutput("Pos", "v", makeVec(4, 5, 6));
  }

  readCell(address) {
    return this.memory[address];
  }

  writeCell(address, value) {
    this.memory[address] = value;
    return true;
  }
}

/** Runs code of a chip with a wirelink W to a device. */
async function runWithDevice(body) {
  const registry = createCoreRegistry();
  const device = registry.world.entities.add(new Device());
  const chip = await createChip(`@inputs W:wirelink
@outputs Text:string
if (->W) { ${body} }`, registry);
  chip.ports.setInput("W", device);
  return { device, env: chip.vars, inputs: [...device.inputs.values()].map((port) => port.value) };
}

test("a vector is written to three cells and read back", async () => {
  for (const index of ["W[1]", "W[1, vector]"]) {
    const { device, env } = await runWithDevice(`${index} = vec(1.5, -2, 3) Text = W[1, vector]:toString()`);
    assert.deepEqual([...device.memory.slice(0, 5)], [0, 1.5, -2, 3, 0], index);
    assert.equal(env.Text, "vec(1.5,-2,3)");
  }
});

test("a vector that was read by a wirelink can be written by it", async () => {
  const { device } = await runWithDevice("W[1] = vec(7, 8, 9) W[4] = W[1, vector]");
  assert.deepEqual([...device.memory.slice(0, 8)], [0, 7, 8, 9, 7, 8, 9, 0]);
});

test("setXyz sets the inputs X, Y and Z", async () => {
  assert.deepEqual((await runWithDevice("W:setXyz(vec(1, 2.5, -3))")).inputs, [1, 2.5, -3]);
  assert.deepEqual((await runWithDevice("W:setXyz(W:xyz() * 2)")).inputs, [8, 10, 12]);
});

test("a vector that was read by a wirelink can be kept in an array and a table", async () => {
  for (const read of ["W[1, vector]", "W:xyz()", 'W["Pos", vector]']) {
    for (const store of ["array()", "table()"]) {
      const { env } = await runWithDevice(`W[1] = vec(4, 5, 6) local R = ${store}
R[1, vector] = ${read} Text = R[1, vector]:toString()`);
      assert.equal(env.Text, "vec(4,5,6)", `${read} in ${store}`);
    }
  }
});

test("a port that is not there reads as a zero vector", async () => {
  const { env } = await runWithDevice('Text = W["None", vector]:toString()');
  assert.equal(env.Text, "vec(0,0,0)");
});
