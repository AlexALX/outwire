// Runs the E2 tests of Wiremod (external/tests/) and of the project (tests/expression2/)
// without a browser, the way tests.html does.
// Prints only the tests that fail, or all of them with --all.
//   node scripts/run_e2_tests.mjs [--all]
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createCoreRegistry } from "../js/expression2/core/init.js";
import { runE2Test } from "../js/expression2/e2tests.js";
import { makeManifest, MANIFESTS } from "./manifests.mjs";

const root = new URL("../", import.meta.url);
const showAll = process.argv.includes("--all");
const registry = createCoreRegistry();

// What the tests print themselves is of no interest here
const { log } = console;
console.log = console.warn = console.error = () => {};

let anyFailed = false;
for (const path of MANIFESTS.filter((item) => item.includes("tests/"))) {
  const folder = path.replace("manifest.json", "");
  const manifest = await makeManifest(fileURLToPath(root), path);
  if (!manifest) {
    log(`${folder}: there is no such folder, npm run fetch brings the tests of Wiremod`);
    continue;
  }
  let failed = 0;
  for (const entry of manifest.tests) {
    const source = readFileSync(new URL(entry.path, root), "utf8");
    const { passed, reason } = await runE2Test(source, entry.name, registry);
    if (!passed) {
      failed++;
      log(`FAIL ${entry.path} - ${reason.split("\n")[0]}`);
    } else if (showAll) log(`PASS ${entry.path}`);
  }
  for (const file of manifest.missing_header) log(`SKIP ${file} - no "## SHOULD_..." header`);
  log(`${folder}: ${manifest.tests.length} tests, ${failed} failed`);
  anyFailed ||= failed > 0;
}
process.exit(anyFailed ? 1 : 0);
