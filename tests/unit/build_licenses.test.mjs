// Which licenses go with the builds for other projects.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { pickLicenses } from "../../scripts/build_licenses.mjs";

const ROOT = new URL("../../", import.meta.url);
const README = readFileSync(new URL("licenses/README.md", ROOT), "utf8");

test("a build only gets the licenses of its parts", () => {
  const starfall = pickLicenses(README, ["js/starfall_editor.js", "js/ui/common/dialog.js", "js/ui/editor/field/code_editor.js", "js/ui/editor/starfall/starfall_docs.js"]);
  assert.deepEqual(starfall.texts, ["StarfallEx.txt"]);
  assert.match(starfall.readme, /CC BY-NC-SA[^]*\| Part \|[^]*StarfallEx/);
  assert.doesNotMatch(starfall.readme, /Wiremod|Rete|external\/starfallex/);

  const e2 = pickLicenses(README, ["js/index.js", "js/expression2/core/math.js", "js/wire/von.js", "js/ui/editor/expression2/e2_docs.js"]);
  assert.deepEqual(e2.texts, ["Apache-2.0.txt", "vON.txt"]);
  assert.doesNotMatch(e2.readme, /StarfallEx|Babel|GeneralUser/);
});

test("the list of parts has paths and licenses that are there", () => {
  const rows = README.split(/\r?\n/).filter((line) => /^\| \[?\w/.test(line)).slice(1);
  assert.ok(rows.length > 10);
  for (const row of rows) {
    const [, , where, , license] = row.split("|");
    const paths = Array.from(where.matchAll(/`([^`]+)`/g), ([, path]) => path), [, text] = /\]\(([^)]+)\)/.exec(license);
    assert.ok(paths.length && existsSync(new URL(`licenses/${text}`, ROOT)), row);
    // What "npm run fetch" brings may be missing
    for (const path of paths.filter((name) => /^(?:js|css)\//.test(name))) assert.ok(existsSync(new URL(path, ROOT)), path);
  }
});
