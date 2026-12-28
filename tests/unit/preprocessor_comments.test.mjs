// Where comments begin and end: what is left of the code keeps its columns.
import test from "node:test";
import assert from "node:assert/strict";
import { preprocess } from "../../js/expression2/base/preprocessor.js";

test("]# ends a comment only if there is one", async () => {
  const lines = {
    "X = A[1, number]#text": "X = A[1, number]",
    "X = A[1, number]#[ text ]# + 1": "X = A[1, number]           + 1",
    "X = 1 #[ a ]# + #[ b ]# 2": "X = 1         +         2",
    'X = "a]#b" + "#[c]#"': 'X = "a]#b" + "#[c]#"',
    'X = "a" #[ " ]# + "b"': 'X = "a"         + "b"',
    "#[]#X = 1": "    X = 1"
  };
  for (const [line, code] of Object.entries(lines)) assert.equal((await preprocess(line)).source.trimEnd(), code, line);
  assert.deepEqual((await preprocess('#[ one "\nA[1]\ntwo ]# X = 1')).source.split("\n").map((line) => line.trim()), ["", "", "X = 1"]);
});
