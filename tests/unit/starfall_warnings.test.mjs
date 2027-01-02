// Warnings for codes of Starfall that run, but not as in the game.
import test from "node:test";
import assert from "node:assert/strict";
import { findLimitWarnings } from "../../js/ui/editor/starfall/limit_warnings.js";
import { loadStarfallReference } from "../../js/ui/editor/starfall/starfall_reference.js";
import { createStarfallChips } from "../../js/ui/nodes/windows/starfall_chips.js";

const reference = await loadStarfallReference();
const find = (files, main = "main.txt") => findLimitWarnings(typeof files === "string" ? { [main]: files } : files, main, reference);
/** "2:5 name" */
const list = (files) => find(files).map(({ text, place: { file, line, column } }) => `${file && `${file} `}${line}:${column} ${/Col \d+: (.*?): /.exec(text)[1]}`);

test("functions, methods and hooks that do nothing here", () => {
  const code = `--@shared
local p = prop.create(Vector(), Angle(), "models/a.mdl")
p:setFriction(1) p:getPos() -- p:setElasticity(1)
chip():getPhysicsObject():wake()
hook.add("GravGunPunt", "x", function() end)
hook.add("think", "prop.create()", function() concmd("say") end)
concmd "a"`;
  assert.deepEqual(list(code), ["2:11 prop.create()", "3:3 Entity:setFriction()", "4:27 PhysObj:wake()", '5:11 hook "GravGunPunt"', "6:47 concmd(), 2 times"]);
  assert.match(find(code)[1].text, /^Line 3, Col 3: Entity:setFriction\(\): Changes nothing here/);
  assert.deepEqual(list('hook.add("gravgunpunt", "x", f)'), ['1:11 hook "GravGunPunt"']); // the original does not look at the case either
  assert.deepEqual(list("bass.loadURL('x', '', f)"), ["1:1 bass.loadURL()"]);
  assert.match(find("bass.loadURL('x', '', f)")[0].text, /Only the game has it/);
});

test("names of the user are no functions of Starfall", () => {
  assert.deepEqual(list("local prop = {}\nfunction prop.create() end\nprop.create()"), []);
  assert.deepEqual(list("local my = {}\nfunction my:setFriction() end\nmy:setFriction() other:setFriction()"), []);
  assert.deepEqual(list("my.prop.create() x.concmd() local concmd = 1 return { concmd = 2 }"), []);
  assert.deepEqual(list("local prop = prop\nprop.create()"), ["2:1 prop.create()"]);
  assert.deepEqual(list("unknown:setFriction()"), ["1:9 Entity:setFriction()"]); // nothing else has such a method
  assert.deepEqual(list("::wake:: unknown:getPos()"), []);
});

test("included files say their name, those that are no code are left out", () => {
  const files = {
    "pc/main.txt": "--@include lib.txt\n--@includedata data.txt\nx:mine()", "pc/lib.txt": "\nconcmd('a')", "pc/data.txt": "concmd('a')",
    "b.txt": "function t:wake() end", "c.txt": "y:wake()"
  };
  const warnings = findLimitWarnings(files, "pc/main.txt", reference);
  assert.deepEqual(warnings.map(({ place }) => place), [{ file: "pc/lib.txt", line: 2, column: 1 }]);
  assert.match(warnings[0].text, /^pc\/lib\.txt: Line 2, Col 1: concmd\(\): /);
});

test("the window of a chip gets them from a check and for the running code", async () => {
  const starfall = { start: async () => {}, check: () => "" };
  const kind = createStarfallChips({ starfall, files: { list: () => [] } });
  const code = "--@include lib.txt\nconcmd('a')", read = async (path) => (path === "lib.txt" ? "concmd('b')" : null);
  const found = await kind.check(code, "main", read, () => false);
  assert.deepEqual(found.map(({ place }) => place.file), ["", "lib.txt"]);
  assert.deepEqual(await kind.getWarnings({ files: { main: code, "lib.txt": "concmd('b')" }, mainFile: "main" }), found);
});
