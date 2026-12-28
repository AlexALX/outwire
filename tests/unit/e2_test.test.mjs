import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { runE2Test } from "../../js/expression2/e2tests.js";

const BAD_CODE = 'local A = "x" * 2';
const run = (header, code) => runE2Test(`## SHOULD_${header}\n${code}`, "test.txt", createCoreRegistry());

test("a test passes when its outcome is the one of the header", async () => {
  for (const [header, code, passed, stage] of [
    ["PASS:COMPILE", "error(\"not executed\")", true, "COMPILE"],
    ["PASS:COMPILE", BAD_CODE, false, "COMPILE"],
    ["FAIL:COMPILE", BAD_CODE, true, "COMPILE"],
    ["FAIL:COMPILE", "local A = 1", false, "COMPILE"],
    ["PASS:EXECUTE", "assert(1)", true, "EXECUTE"],
    ["PASS:EXECUTE", "assert(0)", false, "EXECUTE"],
    ["PASS:EXECUTE", BAD_CODE, false, "COMPILE"],
    ["FAIL:EXECUTE", "assert(0)", true, "EXECUTE"],
    ["FAIL:EXECUTE", "assert(1)", false, "EXECUTE"],
    ["FAIL:EXECUTE", BAD_CODE, false, "COMPILE"], // it has to come to the execution
    ["PASS:EXECUTE", "exit() assert(0)", true, "EXECUTE"]
  ]) {
    const result = await run(header, code);
    assert.deepEqual([result.passed, result.stage], [passed, stage], `${header} ${code}`);
    assert.equal(result.reason === "", passed, `${header} ${code}`);
  }
});

test("the error is given even if the test wants it", async () => {
  const { error, passed } = await run("FAIL:COMPILE", BAD_CODE);
  assert.ok(passed);
  assert.match(error, /No such operator: mul/);
});

test("a script without the header does not pass", async () => {
  const { passed, reason } = await runE2Test("assert(1)", "test.txt", createCoreRegistry());
  assert.equal(passed, false);
  assert.match(reason, /SHOULD_/);
});

test("a test has no chip, like in the game", async () => {
  const registry = createCoreRegistry();
  const code = `## SHOULD_PASS:EXECUTE
assert(entity() == world())
assert(owner() == world())
assert(!entity():isValid())
timer("later", 10)
assert(getTimers():count() == 1)`;
  for (const name of ["first.txt", "second.txt"]) { // nothing is left of the first one
    assert.equal((await runE2Test(code, name, registry)).reason, "");
  }
  assert.equal(registry.world.entities.entities.size, 2); // the world and the player
});
