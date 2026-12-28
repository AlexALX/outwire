import test from "node:test";
import assert from "node:assert/strict";
import { createChip } from "../../js/expression2/chip/chip.js";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { deserialize, serialize } from "../../js/wire/von.js";

const read = (text) => deserialize(text, () => null);

test("numbers without an end are written as in the game", () => {
  const text = serialize(new Map([[1, Infinity], [2, -Infinity], [3, 0.1], [4, 1e20]]));
  assert.equal(text, "ninf;-inf;0.1;1e+20;");
  assert.deepEqual([...read(text).values()], [Infinity, -Infinity, 0.1, 1e20]);
  // The first "n" of "nan" looks like the letter of the type
  assert.deepEqual([...read("n1;nan;nnan;").values()], [1, NaN, NaN]);
});

test("keys are written after the values that need none", () => {
  const table = new Map([["b", true], [2, "two"], [0.5, "half"], [1, "one"], [4, "four"]]);
  const text = serialize(table);
  assert.equal(text, "'one\"'two\"~'b\":b1n0.5:'half\"n4:'four\"");
  assert.deepEqual(read(text), table);
});

test("a table can be in a text in two places", () => {
  const table = read("{#1#n5}$1;~'key\":$1;");
  assert.equal(table.get(1).get(1), 5);
  assert.equal(table.get(2), table.get(1));
  assert.equal(table.get("key"), table.get(1));
});

test("booleans and nil are read", () => {
  assert.deepEqual([...read("b10@1").entries()], [[1, true], [2, false], [4, true]]);
});

test("damaged texts throw", () => {
  const texts = ["n1", "nx;", "n0x;", "'a", "{n1;", "?", "$1;", "v1,2;", "b2", "~'a\"'b\":n1;", "~@:n1;", "{#x#}", "n"];
  for (const text of texts) assert.throws(() => read(text), /^Error: vON: /, text);
});

test("vonError() and jsonError() tell why a text could not be read or written", async (t) => {
  t.mock.method(console, "warn", () => {});
  const chip = await createChip(`@persist [Von Json Cyclic]:string [Count Size]
Count = vonDecodeTable("~'n"):count() + vonDecode("{n1;"):count() + jsonDecode("{"):count()
Von = vonError()
Json = jsonError()
local T = table(1)
T["self", table] = T
Size = (vonEncode(T) + jsonEncode(T)):length()
Cyclic = vonError()`, createCoreRegistry());
  assert.equal(chip.lastError, null);
  const { Von, Json, Cyclic, Count, Size } = chip.vars;
  assert.match(Von, /^vON: Reached end of string/);
  assert.notEqual(Json, "");
  assert.match(Cyclic, /cyclic/);
  assert.deepEqual([Count, Size], [0, 0]);
});

test("chips do not share the tables that they read", async () => {
  const code = `@persist T:table
T = vonDecodeTable(vonEncode(table("a" = array(1), "b" = vec(1, 2, 3))))
T["a", array][2, number] = 5`;
  const registry = createCoreRegistry();
  const chips = [await createChip(code, registry), await createChip(code, registry)];
  chips[0].vars.T.s.a[3] = 7;
  assert.deepEqual(chips.map(({ vars }) => vars.T.s.a.length), [4, 3]);
});

test("JSON leaves out entities, also in the data of a ranger", async () => {
  const chip = await createChip(`@persist [Json Ranger Text]:string
Json = jsonEncode(table("chip" = entity(), "player" = owner(), "wirelink" = entity():wirelink(), "n" = 5))
Ranger = jsonEncode(table("ranger" = rangerOffset(5, vec(), vec(0, 0, 1))))
Text = jsonEncode(table("text" = "[1 2]", "infinite" = vec(inf(), 0, 0)))`, createCoreRegistry());
  const { Json, Ranger, Text } = chip.vars;
  assert.equal(Json, '{"n":5}');
  assert.equal("Entity" in JSON.parse(Ranger).ranger, false);
  assert.deepEqual(JSON.parse(Text), { text: "[1 2]", infinite: "[inf 0 0]" });
});
