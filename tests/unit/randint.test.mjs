import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createChip } from "../../js/expression2/chip/chip.js";

// Runs an E2 expression with Math.random() fixed to the given value
async function evalWithRandom(expression, randomValue) {
  const original = Math.random;
  Math.random = () => randomValue;
  try {
    const chip = await createChip(`@persist R\nR = ${expression}\n`, createCoreRegistry());
    return chip.vars.R;
  } finally {
    Math.random = original;
  }
}

const LOWEST = 0;
const HIGHEST = 1 - 2 ** -53;

test("randint(n) returns integers from 1 to n", async () => {
  assert.equal(await evalWithRandom("randint(6)", LOWEST), 1);
  assert.equal(await evalWithRandom("randint(6)", 0.5), 4);
  assert.equal(await evalWithRandom("randint(6)", HIGHEST), 6);
  assert.equal(await evalWithRandom("randint(0xFFFFFFFF)", HIGHEST), 0xFFFFFFFF);
});

test("randint(n,n) returns integers and includes both bounds", async () => {
  assert.equal(await evalWithRandom("randint(0, 1)", LOWEST), 0);
  assert.equal(await evalWithRandom("randint(0, 1)", HIGHEST), 1);
  assert.equal(await evalWithRandom("randint(3, 12)", 0.55), 8);
  assert.equal(await evalWithRandom("randint(-5, 5)", LOWEST), -5);
  assert.equal(await evalWithRandom("randint(-5, 5)", HIGHEST), 5);
  assert.equal(await evalWithRandom("randint(7, 7)", 0.5), 7);
});

test("randint(n,n) accepts the bounds in any order", async () => {
  assert.equal(await evalWithRandom("randint(12, 3)", LOWEST), 3);
  assert.equal(await evalWithRandom("randint(12, 3)", HIGHEST), 12);
});

test("random(n,n) still returns floating-point numbers", async () => {
  assert.equal(await evalWithRandom("random(1, 2)", 0.25), 1.25);
});
