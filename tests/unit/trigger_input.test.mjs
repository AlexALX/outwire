import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createChip } from "../../js/expression2/chip/chip.js";

// Mirrors Wiremod's ENT:TriggerInput: "event input" runs first, then the main code
// runs with triggerinput set, but only when @trigger allows that input.

test("without @trigger every input change runs the main code", async () => {
  const chip = await createChip(`
@inputs A B
@persist Runs
Runs++
`, createCoreRegistry());
  chip.ports.setInput("A", 1);
  chip.ports.setInput("B", 1);
  assert.equal(chip.vars.Runs, 3);
});

test("@trigger none never runs the main code on input changes, but event input still runs", async () => {
  const chip = await createChip(`
@inputs A
@persist Runs Events
@trigger none
Runs++
event input(Name:string) { Events++ }
`, createCoreRegistry());
  chip.ports.setInput("A", 1);
  chip.ports.setInput("A", 2);
  assert.equal(chip.vars.Runs, 1);
  assert.equal(chip.vars.Events, 2);
});

test("@trigger with names runs the main code only for the listed inputs", async () => {
  const chip = await createChip(`
@inputs A B C
@persist Runs
@trigger A C
Runs++
`, createCoreRegistry());
  chip.ports.setInput("A", 1);
  chip.ports.setInput("B", 1);
  chip.ports.setInput("C", 1);
  assert.equal(chip.vars.Runs, 3);
});

test("event input runs before the main code and without triggerinput", async () => {
  const chip = await createChip(`
@inputs A
@persist Order:string EventClk MainClk MainTrg MainName:string
event input(Name:string) {
  Order += "e"
  EventClk = inputClk()
}
if (!first()) {
  Order += "m"
  MainClk = inputClk()
  MainTrg = ~A
  MainName = inputClkName()
}
`, createCoreRegistry());
  chip.ports.setInput("A", 5);
  assert.equal(chip.vars.Order, "em");
  assert.equal(chip.vars.EventClk, 0);
  assert.equal(chip.vars.MainClk, 1);
  assert.equal(chip.vars.MainTrg, 1);
  assert.equal(chip.vars.MainName, "A");
});

test("~Input is 0 in executions not caused by that input", async () => {
  const registry = createCoreRegistry();
  const chip = await createChip(`
@inputs A B
@persist TrgA TrgB TimerTrg TimerClk
@trigger B
if (first()) { timer("t", 100) }
if (clk("t")) {
  TimerTrg = ~A
  TimerClk = inputClk()
} elseif (!first()) {
  TrgA = ~A
  TrgB = ~B
}
`, registry);
  chip.ports.setInput("A", 1); // @trigger B: main code does not run
  chip.ports.setInput("B", 1);
  assert.equal(chip.vars.TrgA, 0);
  assert.equal(chip.vars.TrgB, 1);
  registry.world.clock.step(150);
  assert.equal(chip.vars.TimerTrg, 0);
  assert.equal(chip.vars.TimerClk, 0);
});

test("$Input holds the difference to the previous input value", async () => {
  const chip = await createChip(`
@inputs A
@persist D
D = $A
`, createCoreRegistry());
  chip.ports.setInput("A", 5);
  chip.ports.setInput("A", 8);
  assert.equal(chip.vars.D, 3);
});

test("inputs keep their values through reset(), and $Input is 0 when a chip starts", async () => {
  const registry = createCoreRegistry();
  const chip = await createChip(`
@inputs A
@outputs AtStart
@trigger none
if (first()) { AtStart = $A }
event input(Name:string) { if (A == 7) { reset() } }`, registry, { inputs: { A: 3 } });
  assert.deepEqual([chip.vars.A, chip.vars.AtStart], [3, 0]);
  chip.ports.setInput("A", 7);
  chip.vars.AtStart = -1;
  registry.world.clock.step(15);
  assert.deepEqual([chip.vars.A, chip.vars.AtStart], [7, 0]);
});

test("a chip gets a copy of an array", async () => {
  const list = [undefined, 1, 2];
  const chip = await createChip("@inputs List:array\nList[1, number] = 9", createCoreRegistry(), { inputs: { List: list } });
  chip.ports.setInput("List", list);
  assert.deepEqual([list[1], chip.vars.List[1]], [1, 9]);
});

test("a chip re-triggering its own input stops at the stack quota", async () => {
  const chip = await createChip(`
@inputs A
@persist Runs
if (!first()) {
  Runs++
  W = wirelink()
  W["A", number] = A + 1
}
`, createCoreRegistry());
  assert.doesNotThrow(() => chip.ports.setInput("A", 1));
  assert.equal(chip.entity.error, true);
  assert.match(chip.entity.errorMessage, /stack quota exceeded/);
  assert.ok(chip.vars.Runs <= 150);
});

test("an error in a triggered chip does not break the chip that wrote its input", async () => {
  const registry = createCoreRegistry();
  const reported = [];
  const target = await createChip(`
@inputs A
if (A == 2) { error("target failed") }
`, registry, { onError: (err) => reported.push(err.message) });
  const writer = await createChip(`
@inputs Target:wirelink
@persist Done
if (!first()) {
  Target["A", number] = 2
  Done = 1
}
`, registry);

  writer.ports.setInput("Target", target.entity);
  assert.equal(writer.entity.error, false);
  assert.equal(writer.vars.Done, 1);
  assert.equal(target.entity.error, true);
  assert.equal(reported.length, 1);
  assert.match(reported[0], /target failed/);
});
