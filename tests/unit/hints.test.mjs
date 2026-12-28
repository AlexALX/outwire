// Hints of the page: where they stand, and that nothing uses those of the browser any more.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { placeHint } from "../../js/ui/common/hints.js";

const screen = { width: 1000, height: 600 };
const size = { width: 100, height: 30 };

test("a hint stands below its element, or above it at the bottom of the screen", () => {
  const button = { left: 400, right: 440, top: 10, bottom: 40 };
  assert.deepEqual(placeHint({ x: 405, y: 20 }, button, size, screen), { left: 370, top: 48 });
  const low = { left: 400, right: 440, top: 560, bottom: 590 };
  assert.deepEqual(placeHint({ x: 405, y: 575 }, low, size, screen), { left: 370, top: 522 });
});

test("a hint stays on the screen", () => {
  assert.equal(placeHint({ x: 5, y: 20 }, { left: 0, right: 30, top: 10, bottom: 40 }, size, screen).left, 6);
  assert.equal(placeHint({ x: 995, y: 20 }, { left: 970, right: 1000, top: 10, bottom: 40 }, size, screen).left, 894);
  assert.deepEqual(placeHint({ x: 5, y: 300 }, { left: 0, right: 30, top: 290, bottom: 320 }, { width: 2000, height: 900 }, screen), { left: 6, top: 6 });
});

test("the hint of something big stands near the cursor", () => {
  const canvas = { left: 0, right: 1000, top: 0, bottom: 600 };
  assert.deepEqual(placeHint({ x: 300, y: 200 }, canvas, size, screen), { left: 250, top: 230 });
});

test("the pages have no hints of the browser", () => {
  const root = new URL("../../", import.meta.url);
  const read = (name) => readFileSync(new URL(name.replaceAll("\\", "/"), root), "utf8");
  const scripts = readdirSync(new URL("js/", root), { recursive: true }).map((name) => `js/${name}`)
    .filter((name) => name.endsWith(".js") && !/[\\/]vendor[\\/]/.test(name));
  for (const name of ["index.html", "editor.html", "nodes.html", "tests.html", ...scripts]) {
    assert.doesNotMatch(read(name), /\stitle="|\w(?<!\bdocument)\.title = |attrs: \{[^}]*\btitle:/, `${name} has a title, use data-hint`);
  }
});
