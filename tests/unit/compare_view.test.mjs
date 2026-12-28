// The list with the lines of two versions of a code, for the window "Compare with the Original".
import test from "node:test";
import assert from "node:assert/strict";
import { CompareView, markRanges } from "../../js/ui/editor/compare/compare_view.js";

/** "+12 text" for each line, "[[...]]" is marked, and "..." for lines behind a button. */
const read = (html) => [...html.matchAll(/<div class="compare-line"(?: data-kind="(\w+)")?><i data-number="(\d+)"><\/i><code>(.*?)<\/code><\/div>|<button.*?<\/button>/g)]
  .map(([, kind, number, code]) => (number === undefined ? "..."
    : `${{ added: "+", removed: "-" }[kind] ?? " "}${number} ${code.replace(/<mark>/g, "[[").replace(/<\/mark>/g, "]]").replace(/<[^>]*>/g, "")}`));

const LINES = Array.from({ length: 30 }, (_, i) => `A${i + 1} = ${i + 1}`);

test("a mark goes through the elements of the highlighter and counts characters as the text has them", () => {
  assert.equal(markRanges("<b>ab</b>cd", [[1, 3]]), "<b>a<mark>b</mark></b><mark>c</mark>d");
  assert.equal(markRanges("&lt;a&gt;b", [[0, 1], [2, 3]]), "<mark>&lt;</mark>a<mark>&gt;</mark>b");
  assert.equal(markRanges("ab", [[1, 2]]), "a<mark>b</mark>");
  assert.equal(markRanges("ab", []), "ab");
  assert.equal(markRanges("ab", undefined), "ab");
});

test("only a few lines around a change are shown, the others come with a button", () => {
  const after = [...LINES];
  after[14] = "A15 = 99";
  const view = new CompareView(LINES.join("\n"), after.join("\n"));
  assert.deepEqual([view.added, view.removed, view.digits], [1, 1, 2]);
  const html = view.draw();
  assert.deepEqual(read(html), [
    "...", " 12 A12 = 12", " 13 A13 = 13", " 14 A14 = 14", "-15 A15 = [[15]]", "+15 A15 = [[99]]", " 16 A16 = 16", " 17 A17 = 17", " 18 A18 = 18", "..."
  ]);
  const [, from, to] = html.match(/data-from="(\d+)" data-to="(\d+)"/);
  assert.match(html, /11 lines without changes/);
  assert.deepEqual(read(view.drawSame(Number(from), Number(to))), LINES.slice(0, 11).map((line, i) => ` ${i + 1} ${line}`));
  assert.match(html, /data-from="18" data-to="30"/);
});

test("lines have the numbers of their own version, and no button stands for a few of them", () => {
  const before = LINES.slice(0, 12), after = ["# new", ...before.slice(0, 9), ...before.slice(10)];
  assert.deepEqual(read(new CompareView(before.join("\n"), after.join("\n")).draw()), [
    "+1 # new", ...before.slice(0, 9).map((line, i) => ` ${i + 2} ${line}`), "-10 A10 = 10", " 11 A11 = 11", " 12 A12 = 12"
  ]);
});

test("if the original has changed too, each change says whose it is", () => {
  const older = LINES.join("\n"), site = [...LINES], mine = [...LINES];
  site[2] = "A3 = 33";
  mine[8] = "A9 = 99";
  site[14] = "A15 = 1500";
  mine[14] = "A15 = 0.15";
  site.splice(20, 0, "# new on the site");
  mine.splice(26, 1);
  const getAuthors = (view) => [...view.draw().matchAll(/data-author="(\w+)"/g)].map(([, author]) => author);
  const view = new CompareView(site.join("\n"), mine.join("\n"), undefined, older);
  assert.deepEqual(getAuthors(view), ["site", "user", "both", "site", "user"]);
  assert.deepEqual([view.added, view.removed], [3, 5]);
  assert.deepEqual(getAuthors(new CompareView(site.join("\n"), mine.join("\n"))), []);
  assert.deepEqual(getAuthors(new CompareView(site.join("\n"), older, undefined, older)), ["site", "site", "site"]);
  assert.match(new CompareView("X = 2", "X = 2", undefined, "X = 1").draw(), /no difference/); // both have done the same
});

test("the text of a code is no HTML, and the same code has nothing to show", () => {
  assert.deepEqual(read(new CompareView("X = 1", '# <img src="x">').draw()), ["-1 X = 1", "+1 # &lt;img src=&quot;x&quot;&gt;"]);
  assert.match(new CompareView("X = 1", "X = 1").draw(), /no difference/);
});
