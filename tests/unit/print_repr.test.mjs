import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createChip } from "../../js/expression2/chip/chip.js";

async function capturePrint(code) {
  const registry = createCoreRegistry();
  const out = [];
  const chat = registry.world.chat;
  const original = chat.emitOutput.bind(chat);
  chat.emitOutput = (payload) => {
    out.push(payload.text);
    return original(payload);
  };
  const chip = await createChip(code, registry);
  chip.stop();
  return out;
}

test("print(...) formats values through their type's toString, like Wiremod repr()", async () => {
  const out = await capturePrint(`
print(player(1), array(1, "b"), vec(1, 2, 3), 5, "str", noentity())
`);
  assert.deepEqual(out, ["Player [1][Player]\tarray(1, \"b\")\tvec(1,2,3)\t5\tstr\t(null)"]);
});

test("print(...) of a table no longer shows [object Object]", async () => {
  const out = await capturePrint(`print(table())`);
  assert.equal(out.length, 0); // empty text is not printed, as in Wiremod
  const out2 = await capturePrint(`
T = table(2 = "x")
print(1, T)
print(1 + "\t" + T:toString())`);
  assert.ok(!out2[0].includes("[object Object]"), out2[0]);
  assert.equal(out2[0], out2[1]); // same text as table:toString()
});

test("printTable(t) prints one chat line per table line", async () => {
  const out = await capturePrint(`printTable(table("a" = 1, "b" = table("c" = "d")))`);
  assert.deepEqual(out, ["a\t=\t1", "b:", "\t\tc\t=\td"]);
});

test("printTable(r) matches GMod PrintTable + string.Explode", async () => {
  const out = await capturePrint(`
printTable(array(0.1 + 0.2, "s", vec(1, 2, 3), ang(1, 2, 3), vec2(5, 6), player(1), noentity()))`);
  assert.deepEqual(out, [
    "1\t=\t0.3",
    "2\t=\ts",
    "3\t=\t1.000000 2.000000 3.000000",
    "4\t=\t1.000 2.000 3.000",
    "5:",
    "\t\t1\t=\t5",
    "\t\t2\t=\t6",
    "6\t=\tPlayer [1][Player]",
    "7\t=\t[NULL Entity]",
    "" // the piece after the last newline is printed too
  ]);
});

test("printTable(t) skips empty lines and cancels on lines over 250 bytes", async () => {
  const long = "x".repeat(251);
  const out = await capturePrint(`printTable(table("a" = 1, "b" = "${long}", "c" = 2))`);
  assert.deepEqual(out, [
    "a\t=\t1",
    "PrintTable attempted to print too much. PrintTable was cancelled to prevent lag"
  ]);
});

test("printColor(r) joins the values of the array", async () => {
  assert.deepEqual(await capturePrint(`printColor(array("x", "y"))`), ["xy"]);
});
