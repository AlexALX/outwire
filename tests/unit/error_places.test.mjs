// What a chip says about the place where it has stopped, and about the part of its code that has used up a quota.
import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createProgram } from "../../js/expression2/base/program.js";
import { Chip } from "../../js/expression2/chip/chip.js";
import { getQuotas } from "../../js/expression2/chip/quotas.js";

/** Runs a chip until it stops, for some ticks. @returns {Promise<string>} its error without "[E2 Error] " */
async function getError(code, { lib = "", ticks = 0, convars = {} } = {}) {
  const registry = createCoreRegistry(), { world } = registry;
  getQuotas(registry);
  for (const [name, value] of Object.entries({ unlimited: 0, ...convars })) world.convars.set(`wire_expression2_${name}`, value);
  const program = await createProgram(code, registry, { loadInclude: async () => lib });
  const chip = new Chip(registry, { onError() {} });
  try {
    chip.upload(program);
  } catch {
    // It is in lastError too
  }
  for (let i = 0; i < ticks && chip.isRunning; i++) world.clock.step(15);
  const { lastError } = chip;
  chip.stop();
  return (lastError?.message ?? "none").replace("[E2 Error] ", "");
}

const getLoop = (count) => `for (I = 1, ${count}) {\n  S += I\n}\n`;

test("the tick quota names the loop that has used it, also if the chip stops somewhere else", async () => {
  assert.equal(await getError("while (1) {}"), "(1:1) tick quota exceeded, 100% of it in the loop at 1:1");
  const text = await getError(`local S = 0\n${getLoop(10000)}\n\n\n${getLoop(20000)}`);
  const [, line, share, loop] = /^\((\d+):\d+\) tick quota exceeded, (\d+)% of it in the loop at (\d+):1$/.exec(text) ?? [];
  assert.ok(Number(line) >= 9, text);
  assert.ok(Number(share) > 50 && Number(share) < 100, text);
  assert.equal(loop, "2");
});

test("the tick quota in a function says who has called it", async () => {
  const code = "@strict\nfunction number sum(N:number) {\n  local S = 0\n  for (I = 1, N) {\n    S += I\n  }\n  return S\n}\nfor (I = 1, 100000) {\n  sum(500)\n}";
  assert.match(await getError(code), /^\([45]:\d+\) tick quota exceeded, \d+% of it in the loop at 4:3 \(called from 10:3\)$/);
  const lib = "function void foo() {\n  while (1) {\n    N++\n  }\n}";
  assert.equal(await getError('#include "my/lib"\n\nfoo()', { lib: `@persist N\n${lib}` }),
    "(my/lib.txt:4:5) tick quota exceeded, 100% of it in the loop at my/lib.txt:3:3 (called from 3:1)");
});

test("the hard quota names the part that has used most of the last ticks", async () => {
  const options = { ticks: 400, convars: { quotahard: 20000 } };
  const event = `@strict\nevent chat(P:entity, M:string, T:number) {}\nevent tick() {\n  local S = 0\n  ${getLoop(6000)}}`;
  assert.match(await getError(event, options), /^\(5:3\) hard quota exceeded, \d+% of it in the loop$/);
  const lines = "  A = vec(1, 2, 3):normalized():length()\n".repeat(1700);
  assert.match(await getError(`@persist A\nfunction heavy() {\n${lines}}\nevent tick() {\n  heavy()\n}`, options), /^\(2:1\) hard quota exceeded, \d+% of it in function heavy$/);
  assert.match(await getError(`@persist A\nevent tick() {\n${lines}}`, options), /^\(2:1\) hard quota exceeded, \d+% of it in event tick$/);
  assert.match(await getError(`@persist A\nrunOnTick(1)\n${lines}`, options), /^hard quota exceeded, \d+% of it in the main code$/);
});

test("an error in a function says where it was called, the last call first", async () => {
  const check = '@strict\nfunction void check(X:number) {\n  assert(X, "X is zero")\n}\n';
  assert.equal(await getError(`${check}function void b() {\n  check(1)\n  check(0)\n}\n\nb()`), "(3:3) X is zero (called from 7:3, 10:1)");
  const deep = [1, 2, 3, 4].map((i) => `function void f${i}() { ${i === 1 ? "check(0)" : `f${i - 1}()`} }\n`).join("");
  assert.equal(await getError(`${check}${deep}f4()`), "(3:3) X is zero (called from 5:22, 6:22, 7:22, ...)");
  assert.equal(await getError(`${check}check(1)\nerror("later")`), "(6:1) later", "the function has ended");
  assert.equal(await getError(`${check}try {\n  check(0)\n} catch (E:string) {}\nerror("after")`), "(8:1) after");
  assert.equal(await getError(`${check}timer(0.01, function() {\n  check(0)\n})`, { ticks: 5 }), "(3:3) X is zero (called from 6:3)");
});

test("a statement of several lines says which call in it has failed", async () => {
  assert.equal(await getError('@strict\nfunction number bad() {\n  error("bad")\n  return 1\n}\nprint(\n  1,\n  bad()\n)'), "(3:3) bad (called from 8:3)");
  assert.equal(await getError('@strict\nlocal F = function() {\n  assert(0, "lambda")\n  return 1\n}\nif (1\n  & F()[number]) {}'), "(3:3) lambda (called from 7:5)");
  assert.equal(await getError('@strict\nlocal F = function() { return "" }\nF()[number]'), "(3:1) Expected type n from lambda, got s");
});

test("functions that call themselves without end, and errors that are not from E2, have a place too", async () => {
  const options = { convars: { unlimited: 1 } };
  assert.equal(await getError("@strict\nfunction void a(N:number) {\n  a(N + 1)\n}\na(1)", options), "(3:3) stack overflow (called from 5:1)");
  const registry = createCoreRegistry(), chip = new Chip(registry, { onError() {} });
  chip.upload(await createProgram("@strict\n\nprint(1)", registry));
  chip.context.funcs = null;
  chip.execute(() => {
    chip.context.trace = { startLine: 3, startCol: 1 };
    null.x();
  });
  assert.match(chip.lastError.message, /^\[E2 Error\] \(3:1\) Internal error: Cannot read/);
  assert.ok(chip.lastError.cause instanceof TypeError);
});
