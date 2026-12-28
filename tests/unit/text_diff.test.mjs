// Differences between two texts, for the window that compares a file with its original.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findChanges, findWordChanges, pairLines } from "../../js/libs/text_diff.js";

const split = (text) => text.split("\n");

/** The second list, made of the first one and the changes. */
function applyChanges(before, after, changes) {
  const out = [];
  let place = 0;
  for (const change of changes) {
    assert.ok(change.removed || change.added);
    out.push(...before.slice(place, change.before));
    assert.equal(out.length, change.after);
    out.push(...after.slice(change.after, change.after + change.added));
    place = change.before + change.removed;
  }
  return [...out, ...before.slice(place)];
}

test("the same text has no changes, and an empty one is added or removed as a whole", () => {
  assert.deepEqual(findChanges(["a", "b"], ["a", "b"]), []);
  assert.deepEqual(findChanges([], ["a"]), [{ before: 0, removed: 0, after: 0, added: 1 }]);
  assert.deepEqual(findChanges(["a"], []), [{ before: 0, removed: 1, after: 0, added: 0 }]);
});

test("only what is different is a change", () => {
  assert.deepEqual(findChanges(split("a\nb\nc\nd"), split("a\nX\nc\nd\ne")), [
    { before: 1, removed: 1, after: 1, added: 1 },
    { before: 4, removed: 0, after: 4, added: 1 }
  ]);
});

test("a new function between others is one change, although all of them end in the same way", () => {
  const makeFunction = (name) => [`function ${name}() {`, "    if (A) {", "        B = 1", "    }", "}", ""];
  const before = [...makeFunction("a"), ...makeFunction("c")];
  const after = [...makeFunction("a"), ...makeFunction("b"), ...makeFunction("c")];
  assert.deepEqual(findChanges(before, after), [{ before: 6, removed: 0, after: 6, added: 6 }]);
});

test("the changes always make the second text of the first one", () => {
  let seed = 1;
  const random = (count) => {
    seed = (seed * 48271) % 2147483647;
    return seed % count;
  };
  for (let i = 0; i < 400; i++) {
    const letters = 2 + random(30);
    const before = Array.from({ length: random(40) }, () => `line ${random(letters)}`);
    const after = before.flatMap((line) => [[line], [line], [line], [], [`line ${random(letters)}`], [line, `line ${random(letters)}`]][random(6)]);
    assert.deepEqual(applyChanges(before, after, findChanges(before, after)), after);
  }
});

test("a big file is compared at once", () => {
  const before = split(readFileSync(new URL("../../js/ui/nodes/rete_adapter.js", import.meta.url), "utf8"));
  const after = before.flatMap((line, i) => (i % 97 ? [line] : [`${line} // changed`, ""]));
  const start = performance.now();
  const changes = findChanges(before, after);
  assert.ok(performance.now() - start < 500);
  assert.equal(changes.length, Math.ceil(before.length / 97));
});

test("big parts without anything that is there only once count as completely different", () => {
  const before = Array.from({ length: 9000 }, (_, i) => `${i % 5}`), after = [...before, "x", ...before].reverse();
  assert.deepEqual(findChanges(["start", ...before, "end"], ["start", ...after, "end"]), [{ before: 1, removed: 9000, after: 1, added: 18001 }]);
});

test("inside of a line only the words are marked that are different", () => {
  const before = "Speed = clamp(Speed, 0, 100)", after = "Speed = clamp(NewSpeed, 0, 250)";
  const { removed, added } = findWordChanges(before, after);
  const cut = (text, ranges) => ranges.map(([start, end]) => text.slice(start, end));
  assert.deepEqual(cut(before, removed), ["Speed", "100"]);
  assert.deepEqual(cut(after, added), ["NewSpeed", "250"]);
});

test("several new words are one mark, and spaces alone are one too", () => {
  assert.deepEqual(findWordChanges("Total = A + B", "Total = A + C D E + B").added, [[12, 20]]);
  assert.deepEqual(findWordChanges("X = 1", "    X = 1"), { removed: [], added: [[0, 4]] });
});

test("two different lines are no pair, and a pair can have new lines before it", () => {
  assert.equal(findWordChanges("print(1)", "Timer = curtime()"), null);
  assert.equal(findWordChanges("", "X = 1"), null);
  const pairs = pairLines(["Speed = 10"], ["# How fast it is", "Speed = 20"]);
  assert.deepEqual([...pairs.removed.keys()], [0]);
  assert.deepEqual([...pairs.added.keys()], [1]);
});
