import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { readProgram } from "../../js/expression2/base/program.js";
import { createChip } from "../../js/expression2/chip/chip.js";
import { getDupeVars } from "../../js/expression2/chip/dupe.js";
import { formatPortValue } from "../../js/ui/nodes/canvas/port_value.js";
import { createTestCircuit } from "./test_circuit.mjs";

/** An option of createChip() and readProgram(): the include files are `files` ({ name: code }). */
const withFiles = (files) => ({ loadInclude: async (_key, _entry, path) => files[path.replace(/\.txt$/i, "")] });

test("included wirelink ports are initialized and wirelink() exposes the E2 chip", async () => {
  const { registry, spawnChip, step, world } = createTestCircuit({
    "reader.txt": '#include "ports"\n',
    "ports.txt": `
@inputs DS:wirelink
@outputs DS_Out:wirelink E2Processor:wirelink
if (first()) {
  E2Processor = wirelink()
}
if (~DS) {
  DS_Out = DS
}
event tick() {}
`
  });
  const chip = await spawnChip('#include "reader"\n');
  const { vars } = chip.chip;
  assert.equal(vars.DS, null);
  assert.equal(vars.DS_Out, null);

  // A wirelink is the entity itself
  assert.equal(vars.E2Processor, chip);
  assert.equal(formatPortValue(chip), `gmod_wire_expression2 [${chip.entIndex}]`);
  assert.equal(chip.outputs.get("DS_Out").value, null);

  const display = await world.spawnEntity("gmod_wire_consolescreen");
  chip.setInput("DS", display, world);
  step();
  assert.equal(vars.DS_Out, display);
  assert.equal(chip.outputs.get("DS_Out").value, display);
  const readWirelinkOutput = registry.__e2.getOperator("indexget", "xwl,s,xwl")?.fn;
  assert.equal(readWirelinkOutput?.(chip.chip.context, chip, "DS_Out"), display);
});

test("@persist variables of include files exist in all code of the chip", async () => {
  const registry = createCoreRegistry();
  const files = { outer: '#include "inner"', inner: '@persist Count Name:string\nName += "x"' };
  // The code above #include uses them too, and reset() gives them their first values again
  const chip = await createChip(`@outputs Seen:string
function show() { Seen = Count + ":" + Name:length() }
show()
#include "outer"
if (first()) { timer("reset", 100) }
if (clk("reset")) { reset() }
Count++
`, registry, withFiles(files));
  assert.equal(chip.vars.Seen, "0:0");
  chip.vars.Name = "changed";
  registry.world.clock.step(100);
  registry.world.clock.step(15);
  assert.equal(chip.vars.Seen, "0:0");
  assert.equal(chip.vars.Count, 1);
  assert.equal(chip.vars.Name, "x");
  const saved = getDupeVars(chip);
  assert.equal(saved.Count, 1);
  assert.equal(saved.Name, "x");
});

test("a variable of an include file cannot have another type than in the chip", async () => {
  const files = { inc: "\n@persist Value:string" };
  await assert.rejects(
    createChip('@persist Value\n#include "inc"', createCoreRegistry(), withFiles(files)),
    /inc\.txt:2: Directive \(@persist\) contains multiple definitions of the same variable with differing types/
  );
});

test("@strict of an include file makes the whole chip strict", async () => {
  const files = { outer: '#include "inner"', inner: "@strict", plain: "X = 1" };
  const isStrict = async (source) =>
    (await readProgram(source, createCoreRegistry(), withFiles(files))).meta.strict;
  assert.equal(await isStrict('#include "outer"'), true);
  assert.equal(await isStrict('#include "plain"'), false);
});

test("exit() and an error in an event end only this handler, not those of other files", async () => {
  const registry = createCoreRegistry();
  const run = async (inc) => {
    const errors = [];
    const chip = await createChip(`@persist Own Ticks
#include "inc"
event tick() { Own++ }`, registry, {
      loadInclude: async () => `event tick() { Ticks++ ${inc} Ticks += 100 }`,
      onError: (err) => errors.push(err.message)
    });
    registry.world.clock.step(15);
    registry.world.clock.step(15);
    return { chip, errors };
  };
  const exited = await run("if (1) { exit() }");
  assert.deepEqual([exited.chip.vars.Ticks, exited.chip.vars.Own, exited.errors], [2, 2, []]);

  const failed = await run('error("broken")');
  assert.equal(failed.chip.vars.Ticks, 1);
  assert.equal(failed.chip.vars.Own, 1, "the other handlers of this event still run, then the chip has ended");
  assert.equal(failed.errors.length, 1);
});
