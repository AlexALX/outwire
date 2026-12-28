// writeArray() and writeTable() of wirelinks with values that are lists themselves
import test from "node:test";
import assert from "node:assert/strict";
import { createTestCircuit } from "./test_circuit.mjs";

/** Runs \`code\` with the wirelink M of an empty memory, returns its first cells and Result. */
async function runWithMemory(code, count) {
  const { world, spawnChip } = createTestCircuit();
  const memory = await world.spawnEntity("gmod_wire_dhdd", { config: { wirelinkOutput: true } });
  const chip = await spawnChip(`@name Chip\n@outputs Result Cells:string
M = entity(${memory.entIndex}):wirelink()\n${code}
for (I = 0, ${count - 1}) { Cells += M[I] + " " }`);
  assert.equal(chip.lastError, "");
  return [chip.chip.vars.Result, chip.chip.vars.Cells.trim()];
}

test("writeArray puts vectors and texts behind the list", async () => {
  // 3 cells and a 0, the vector with a 0, the text with a 0
  assert.deepEqual(await runWithMemory(`Result = M:writeArray(0, array(7, vec(1, 2, 3), "A"))`, 11), [
    10,
    "7 4 8 0 1 2 3 0 65 0 0"
  ]);
});

test("writeTable writes lists in lists, the same one only once", async () => {
  const code = `local List = table(5, 6) List["name", string] = "x"
Result = M:writeTable(0, table(List, array(9), List, vec2(1, 2)))`;
  const [end, cells] = await runWithMemory(code, 12);
  // Tables of E2 are Lua tables without numeric keys, so only their closing 0 is there
  assert.equal(cells, "5 6 5 8 0 0 9 0 1 2 0 0");
  assert.equal(end, 11);
});

test("writeArraySimple and writeTableSimple only write numbers and count them", async () => {
  assert.deepEqual(await runWithMemory(`Result = M:writeArraySimple(1, array(1, "no", 3))`, 5), [2, "0 1 0 3 0"]);
  const code = `local List = table(4, vec(), 6) List["a", number] = 7 Result = M:writeTableSimple(0, List)`;
  assert.deepEqual(await runWithMemory(code, 4), [2, "4 0 6 0"]);
});
