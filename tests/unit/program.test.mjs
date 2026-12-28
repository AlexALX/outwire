// From a code to a program: what createProgram() gives beside the script.
import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createProgram } from "../../js/expression2/base/program.js";
import { createChip } from "../../js/expression2/chip/chip.js";

const getWarnings = async (code, files = {}) => {
  const program = await createProgram(code, createCoreRegistry(), { loadInclude: (key) => files[key] });
  return program.warnings.map(({ message, trace }) => `${trace.startLine}: ${message}`);
};

test("a program has the warnings of all stages", async () => {
  assert.deepEqual(await getWarnings("@name Fine\n@inputs A\n@outputs B\nB = A"), []);
  assert.deepEqual(await getWarnings("@inputs A:normal\n@outputs B\n#warning Old\nif (0) {}\nB = $A Unused = 1"), [
    "1: Variable type [normal] is deprecated",
    "3: Old",
    "5: Delta operator ($) is deprecated. Recommended to handle variable differences yourself.",
    "5: Unused variable: Unused"
  ]);
});

test("warnings of an include file are only counted", async () => {
  const files = { "lib.txt": "#warning Not shown\nlocal A = 1\nlocal B = 2" };
  assert.deepEqual(await getWarnings('\n#include "lib"', files), ["2: include 'lib' has 2 warning(s)."]);
});

test("a function that is added after the first program works in new programs and chips", async () => {
  const registry = createCoreRegistry();
  const code = "@name Late\n@outputs A\nA = lateFunction(20)";
  await assert.rejects(createProgram(code, registry), /No such function: lateFunction\(n\)/);

  registry.__e2.defineFunction({ signature: "lateFunction(n)", ret: "n", cost: 1 }, (state, [n]) => n + 1);
  assert.equal((await createChip(code, registry)).vars.A, 21);

  const other = createCoreRegistry();
  await assert.rejects(createProgram(code, other), /No such function/, "other registries do not get it");
});

test("functions of a script stay in its chip", async () => {
  const registry = createCoreRegistry();
  const first = await createChip("@name A\n@outputs A\nfunction number mine() { return 5 }\nA = mine()", registry);
  assert.equal(first.vars.A, 5);
  await assert.rejects(createProgram("@name B\n@outputs A\nA = mine()", registry), /No such function/);
});
