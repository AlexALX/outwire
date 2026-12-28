// Runs the unit tests of tests/unit/ the way tests.html does: up to eight files at once.
// Prints only the tests that fail, or all of them with --all.
//   node scripts/run_unit_tests.mjs [--all] [parts of file names, e.g. cables touch]
import { fileURLToPath } from "node:url";
import { listUnitTests, runUnitTests } from "./unit_tests.mjs";

const root = fileURLToPath(new URL("..", import.meta.url)).replace(/[\\/]$/, "");
const args = process.argv.slice(2);
const showAll = args.includes("--all");
const parts = args.filter((arg) => arg !== "--all");

const all = await listUnitTests(root);
const files = parts.length ? all.filter((file) => parts.some((part) => file.includes(part))) : all;
const unknown = parts.filter((part) => !all.some((file) => file.includes(part)));
if (unknown.length) console.log(`No file with tests has this in its name: ${unknown.join(", ")}`);

const started = performance.now();
const counts = { PASS: 0, FAIL: 0, SKIP: 0 };
for await (const { path, line, name, status, reason, error, isDone } of runUnitTests(root, files, new AbortController().signal)) {
  if (isDone) continue;
  counts[status]++;
  if (status === "FAIL") console.log(`FAIL ${path}:${line} - ${name}\n${error.replace(/^/gm, "  ")}`);
  else if (showAll) console.log(`${status} ${path} - ${name}${reason ? ` (${reason})` : ""}`);
}
const seconds = ((performance.now() - started) / 1000).toFixed(1);
console.log(`${files.length} files: ${counts.PASS} passed, ${counts.FAIL} failed, ${counts.SKIP} skipped, ${seconds} s`);
process.exit(counts.FAIL || unknown.length ? 1 : 0);
