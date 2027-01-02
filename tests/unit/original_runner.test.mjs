// The chip of the editor page with the original code of Wiremod, and the switch between it and the E2 of this project.
import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { Wiremod } from "../../js/wiremod/wiremod.js";
import { findErrorPlace } from "../../js/ui/editor/expression2/compiler_messages.js";
import { createOriginalRunner } from "../../js/ui/editor/page/original_runner.js";
import { createSwitchedRunner } from "../../js/ui/editor/page/switched_runner.js";
import { loadLua } from "./test_starfall.mjs";
import { loadWiremod, NO_WIREMOD, PREPROCESSED } from "./test_wiremod.mjs";

const skip = NO_WIREMOD;

function createPage(t, { includes = {} } = {}) {
  const registry = createCoreRegistry(), errors = [], problems = [], chat = [], compiled = [], shown = [], ownRuns = [], included = [];
  registry.world.chat.subscribeOutput(({ text }) => chat.push(text));
  const state = { isOriginal: true, loads: 0 };
  let isOwnRunning = false;
  const own = {
    requestId: "editor:main", outputs: { tokens: { show() {} }, ast: { show() {} } },
    get isRunning() { return isOwnRunning; }, isStarting: false, chipName: "own",
    async run(code) { ownRuns.push(code); isOwnRunning = true; }, stop() { isOwnRunning = false; }
  };
  const runner = createSwitchedRunner({
    own,
    isOriginal: () => state.isOriginal,
    loadOriginal: async () => {
      state.loads += 1;
      const wiremod = new Wiremod({ world: registry.world, loadLua, loadScripts: loadWiremod, preprocessed: PREPROCESSED, onPrint: () => {}, onError: (text) => problems.push(text) });
      t.after(() => wiremod.close());
      return createOriginalRunner({
        registry, wiremod, includeCache: new Map(), isVarsShown: () => true, showVars: (vars) => shown.push(vars), onError: (text) => errors.push(text),
        loadInclude: async (path) => {
          if (!(path in includes)) throw new Error(`There is no ${path}`);
          return includes[path];
        }
      });
    }
  });
  let round = 0;
  return {
    registry, runner, errors, problems, chat, compiled, shown, ownRuns, state, included,
    run(code) {
      const id = ++round;
      return runner.run(code, { entryFile: "main.txt", isOld: () => id !== round, onIncludes: (files) => included.push(files), onCompiled: (result) => compiled.push(result) });
    },
    stop() { round += 1; runner.stop(); },
    reset() { round += 1; runner.reset(); },
    async wait(ticks = 3) {
      for (let i = 0; i < ticks; i += 1) {
        registry.world.clock.step(15);
        await new Promise(setImmediate);
      }
    }
  };
}

test("a code runs with its includes, prints and shows all its variables", { skip }, async (t) => {
  const page = createPage(t, { includes: { "lib.txt": "Lib = 7" } }), { runner } = page;
  const running = page.run('@name Test\n@outputs Out\n@persist [P S]:string N\n@strict\n#include "lib"\nlet Unused = 1\nN++\nOut = Lib\nS = "x"\nprint("hello")\ninterval(15)');
  assert.deepEqual([runner.isStarting, runner.isRunning], [true, false]);
  await running;
  assert.deepEqual([runner.isStarting, runner.isRunning, runner.chipName, page.errors, page.problems], [false, true, "Test", [], []]);
  assert.equal(page.included[0].get("lib.txt"), "Lib = 7");
  assert.equal(page.compiled.length, 1);
  assert.match(page.compiled[0].warnings.map(({ text }) => text).join("\n"), /^Line 6, Col \d+: .*Unused/m);
  assert.equal(runner.describeLoad().length, 2);
  await page.wait(40);
  assert.ok(page.chat.some((text) => /hello/.test(text)));
  const vars = page.shown.at(-1);
  assert.ok(vars.N > 5);
  assert.deepEqual([vars.Out, vars.S, vars.P], [7, "x", ""]);
  page.stop();
  assert.deepEqual([runner.isRunning, runner.chipName], [false, ""]);
});

test("errors of the code, of the first run and later ones lead to their line", { skip }, async (t) => {
  const page = createPage(t), { runner } = page;
  for (const [code, line, runs] of [["\nOut = = 1", 2, false], ["\n\nnothing()", 3, false], ["@strict\n\nerror(\"oh\")", 3, true]]) {
    const before = page.compiled.length;
    const text = await page.run(code).then(() => assert.fail(), (err) => err.message);
    assert.equal(findErrorPlace(text)?.line, line, text);
    assert.equal(page.compiled.length - before, Number(runs));
    assert.deepEqual([runner.isRunning, runner.isStarting], [false, false]);
  }
  assert.deepEqual(page.errors, []);
  await page.run('@strict\ninterval(30)\nif (clk()) {\n  error("late")\n}');
  assert.equal(runner.isRunning, true);
  await page.wait(10);
  assert.equal(page.errors.length, 1);
  assert.equal(findErrorPlace(page.errors[0]).line, 4);
  assert.equal(runner.isRunning, false);
});

test("the switch takes the other one at the next start, and back", { skip }, async (t) => {
  const page = createPage(t), { registry, runner, state } = page, { entities } = registry.world;
  const before = entities.getAll().length;
  state.isOriginal = false;
  await page.run("own");
  assert.deepEqual([state.loads, page.ownRuns, runner.chipName, entities.circuit], [0, ["own"], "own", null]);
  state.isOriginal = true;
  page.reset();
  assert.equal(runner.isRunning, false);
  const first = page.run("@name One"), second = page.run("@name Two"); // only the last one counts, also while Lua starts
  await Promise.all([first, second]);
  assert.deepEqual([state.loads, runner.chipName, entities.getAll().length], [1, "Two", before + 1]);
  assert.ok(entities.circuit);
  state.isOriginal = false;
  page.reset();
  assert.deepEqual([entities.getAll().length, entities.circuit], [before, null]);
  await page.wait();
  await page.run("own again");
  assert.equal(runner.chipName, "own");
  state.isOriginal = true;
  page.reset();
  const starting = page.run("@name Gone");
  await new Promise((resolve) => { setTimeout(resolve, 20); });
  page.reset(); // while Lua starts
  await starting.catch(() => {});
  assert.deepEqual([runner.isStarting, runner.isRunning, entities.getAll().length], [false, false, before]);
  await page.run("@name Three");
  assert.deepEqual([state.loads, runner.chipName, page.problems], [1, "Three", []]);
});
