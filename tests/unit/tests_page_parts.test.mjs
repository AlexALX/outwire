// Parts of the page of the tests: its list, its filters and what it says about results.
import test from "node:test";
import assert from "node:assert/strict";
import { getTestLink, readTestLink } from "../../js/ui/common/test_link.js";
import { drawFilters } from "../../js/ui/tests/filter_panel.js";
import { drawResult } from "../../js/ui/tests/source_panel.js";
import { drawStatus, drawSummary, getPageTitle } from "../../js/ui/tests/status_line.js";
import { countTests, drawTestList, filterTests } from "../../js/ui/tests/test_list.js";
import { readManifest, TestRunner } from "../../js/ui/tests/test_runner.js";
import { describeOutcome, formatReport, getMarkedLine, shortenReason } from "../../js/ui/tests/test_texts.js";
import { readViewSettings } from "../../js/ui/tests/view_settings.js";

const ALL = { query: "", status: "", set: "" };
const makeUnitTest = (file, number, status, rest) => ({
  id: `tests/unit/${file}#${number}`, path: `tests/unit/${file}`, set: "UNIT", name: `does thing ${number}`, line: number * 10,
  status, ms: 5, directive: "", reason: "", canRun: true, ...rest
});
const E2_TESTS = readManifest("PROJECT", {
  tests: [
    { path: "tests/expression2/runtime/types/angle.txt", should: "PASS", step: "EXECUTE" },
    { path: "tests/expression2/runtime/strict.txt", should: "FAIL", step: "COMPILE" }
  ],
  lua_tests: ["tests/expression2/runtime/a.lua.txt"],
  missing_header: []
});
const FAILED = makeUnitTest("chat.test.mjs", 2, "FAIL", {
  reason: "1 !== 2", error: "1 !== 2\n    at TestContext.<anonymous> (tests/unit/chat.test.mjs:24:10)"
});
const TESTS = [
  ...E2_TESTS,
  makeUnitTest("boards.test.mjs", 1, "PASS"),
  makeUnitTest("chat.test.mjs", 1, "PASS"),
  FAILED,
  { id: "tests/unit/new.test.mjs", path: "tests/unit/new.test.mjs", set: "UNIT", name: "new.test.mjs", status: "NEW", directive: "", reason: "", canRun: true }
];
const getText = (html) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const draw = (changes = {}) => drawTestList({
  tests: TESTS, filter: ALL, missingSets: new Set(["WIREMOD"]), waiting: new Set(), folds: new Map(), activeId: "", ...changes
}).map(({ key, html }) => [key, getText(html)]);

test("a missing or damaged view gives the defaults", () => {
  const defaults = readViewSettings(null);
  assert.equal(defaults.library, true);
  assert.deepEqual(readViewSettings('{"below":1,"codeText":"xl","sourceWidth":99}'), defaults);
  assert.equal(readViewSettings('{"sourceHeight":30}').sourceHeight, 30);
});

test("the tests of a folder come together, and what cannot run says why", () => {
  assert.deepEqual(E2_TESTS.map(({ name, status, directive }) => [name, status, directive]), [
    ["a.lua.txt", "SKIP", ""], ["strict.txt", "NEW", "FAIL:COMPILE"], ["angle.txt", "NEW", "PASS:EXECUTE"]
  ]);
  assert.equal(E2_TESTS[0].canRun, false);
});

test("a set that cannot be here says why", () => {
  const getUnitPart = (missing) => drawTestList({
    tests: missing.length ? E2_TESTS : TESTS, filter: ALL, missingSets: new Set(missing), waiting: new Set(), folds: new Map(), activeId: ""
  }).find(({ key }) => key === "UNIT").html;
  assert.match(getUnitPart(["UNIT"]), /switched off here.*need Node\.js.*npm run serve/s);
  assert.doesNotMatch(getUnitPart(["UNIT"]), /data-key="run:/);
  assert.doesNotMatch(getUnitPart([]), /test-set-reason/);
});

test("the list has E2 tests in folders and unit tests in files, which only open for a failure", () => {
  assert.deepEqual(draw(), [
    ["PROJECT", "Project tests/expression2/"],
    ["tests/expression2/runtime/", "tests/expression2/runtime/ tests/expression2/runtime/ a.lua.txt Browser runner skips *.lua.txt tests/expression2/runtime/ strict.txt FAIL:COMPILE"],
    ["tests/expression2/runtime/types/", "tests/expression2/runtime/types/ tests/expression2/runtime/types/ angle.txt PASS:EXECUTE"],
    ["WIREMOD", "Wiremod external/tests/ not here, run: npm run fetch"],
    ["UNIT", "Unit tests/unit/ 2 / 3"],
    ["tests/unit/boards.test.mjs", "tests/unit/ boards.test.mjs 1 / 1"],
    ["tests/unit/chat.test.mjs", "tests/unit/ chat.test.mjs 1 / 2 does thing 1 5 ms does thing 2 5 ms 1 !== 2"],
    ["tests/unit/new.test.mjs", "tests/unit/ new.test.mjs"]
  ]);
  const folds = new Map([["tests/expression2/runtime/types/", false], ["tests/unit/boards.test.mjs", true]]);
  const texts = Object.fromEntries(draw({ folds }));
  assert.equal(texts["tests/expression2/runtime/types/"], "tests/expression2/runtime/types/");
  assert.equal(texts["tests/unit/boards.test.mjs"], "tests/unit/ boards.test.mjs 1 / 1 does thing 1 5 ms");
});

test("a filter leaves out folders and sets without such tests, but counts all of a folder", () => {
  assert.deepEqual(draw({ filter: { ...ALL, status: "FAIL" } }), [
    ["UNIT", "Unit tests/unit/ 2 / 3"], ["tests/unit/chat.test.mjs", "tests/unit/ chat.test.mjs 1 / 2 does thing 2 5 ms 1 !== 2"]
  ]);
  assert.deepEqual(draw({ filter: { ...ALL, query: "ANGLE" } }).map(([key]) => key), ["PROJECT", "tests/expression2/runtime/types/"]);
  assert.deepEqual(draw({ filter: { ...ALL, query: "nothing like this" } }), []);
  assert.deepEqual(draw({ filter: { ...ALL, set: "WIREMOD" } }).map(([key]) => key), ["WIREMOD"]);
  assert.equal(filterTests(TESTS, { query: "thing 1", status: "PASS", set: "UNIT" }).length, 2);
  assert.deepEqual(countTests(TESTS), { FAIL: 1, PASS: 2, SKIP: 1, NEW: 3 });
});

test("the opened test and those that will run are marked", () => {
  const parts = drawTestList({
    tests: TESTS, filter: ALL, missingSets: new Set(), waiting: new Set(["tests/expression2/runtime/strict.txt"]), folds: new Map(), activeId: FAILED.id
  });
  const find = (name) => parts.filter(({ html }) => html.includes(name)).map(({ key }) => key);
  assert.deepEqual(find("is-active"), ["tests/unit/chat.test.mjs"]);
  assert.deepEqual(find("is-waiting"), ["tests/expression2/runtime/"]);
});

test("a double click runs the file of a test, if it can run", () => {
  const getHtml = (filter) => drawTestList({
    tests: TESTS, filter: { ...ALL, ...filter }, missingSets: new Set(), waiting: new Set(), folds: new Map(), activeId: ""
  }).map(({ html }) => html).join("");
  assert.match(getHtml({ status: "FAIL" }), /data-run="tests\/unit\/chat\.test\.mjs" data-hint="tests\/unit\/chat\.test\.mjs:20\nDouble click: run its file"/);
  assert.match(getHtml({ query: "angle" }), /data-run="tests\/expression2\/runtime\/types\/angle\.txt" data-hint=".*angle\.txt\nDouble click: run it"/);
  assert.match(getHtml({ query: "boards" }), /aria-expanded="true" data-run="tests\/unit\/boards\.test\.mjs"/);
  assert.match(getHtml({ query: "angle" }), /aria-expanded="true" data-run="tests\/expression2\/runtime\/types\/"/);
  assert.doesNotMatch(getHtml({ status: "SKIP" }), /data-run="[^"]*lua/);
});

test("a folder runs without the folders in it, a set with all of them", async (t) => {
  const paths = ["a.txt", "base/b.txt", "base/c.txt", "base/loops/d.txt"].map((file) => `tests/expression2/${file}`);
  const manifest = { tests: paths.map((path) => ({ path, should: "PASS", step: "COMPILE" })), lua_tests: [], missing_header: [] };
  t.mock.method(console, "log", () => {});
  t.mock.method(globalThis, "fetch", async (url) => {
    if (url === "./tests/expression2/manifest.json") return Response.json(manifest);
    return paths.includes(url.slice(2)) ? new Response("## SHOULD_PASS:COMPILE\nA = 1\n") : new Response("", { status: 404 });
  });
  const run = async (place) => {
    const runner = new TestRunner(() => {});
    await runner.runPlace(place);
    assert.equal(runner.error, "");
    assert.equal(runner.progress.done, runner.progress.total);
    return runner.tests.filter(({ status }) => status === "PASS").map(({ path }) => path);
  };
  assert.deepEqual(await run("tests/expression2/base/"), paths.slice(1, 3));
  assert.deepEqual(await run("tests/expression2/"), paths.slice(0, 1));
  assert.deepEqual(await run(paths[3]), paths.slice(3));
  assert.deepEqual(await run("PROJECT"), paths);
  assert.deepEqual(await run("tests/expression2/ba"), []);
});

/** The server with unit tests: every run takes the next list of results, and each of them comes alone. */
function mockUnitTests(t, paths, runs) {
  const nextRuns = runs.values();
  t.mock.method(globalThis, "fetch", async (url, { method }) => {
    if (url !== "./api/unit-tests") return new Response("", { status: 404 });
    if (method !== "POST") return Response.json(paths);
    const { readable, writable } = new TransformStream();
    const writer = writable.getWriter(), encoder = new TextEncoder();
    (async () => {
      for (const result of nextRuns.next().value) await writer.write(encoder.encode(`${JSON.stringify(result)}\n`));
      await writer.close();
    })();
    return new Response(readable);
  });
}

test("results of unit files can come mixed, and a file counts when all of it is done", async (t) => {
  const [a, b] = ["tests/unit/a.test.mjs", "tests/unit/b.test.mjs"];
  mockUnitTests(t, [a, b], [[
    { path: a, line: 1, name: "a1", ms: 1, status: "PASS", reason: "" }, { path: b, line: 1, name: "b1", ms: 1, status: "FAIL", reason: "ups", error: "ups" },
    { path: b, isDone: true }, { path: a, line: 2, name: "a2", ms: 1, status: "PASS", reason: "" }, { path: a, isDone: true }
  ]]);
  const steps = [];
  const runner = new TestRunner(() => steps.push(`${runner.progress?.done} ${[...runner.waiting].map((path) => path.at(11))}`));
  await runner.runUnitTests();
  assert.deepEqual([...new Set(steps)], ["0 ", "0 a,b", "1 a", "2 "]);
  assert.deepEqual(runner.tests.map(({ id, name, status }) => [id, name, status]), [
    [`${a}#1`, "a1", "PASS"], [`${a}#2`, "a2", "PASS"], [`${b}#1`, "b1", "FAIL"]
  ]);
  assert.deepEqual([runner.error, runner.progress.failed, runner.progress.total], ["", 1, 2]);
});

test("without a server the unit tests are missing, and nobody asks for them", async (t) => {
  const asked = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    asked.push(url);
    return url === "./api/unit-tests" ? Response.json(["tests/unit/a.test.mjs"]) : new Response("", { status: 404 });
  });
  const missing = async (options) => {
    const runner = new TestRunner(() => {}, options);
    await runner.load();
    return runner.missingSets.has("UNIT");
  };
  assert.equal(await missing(), false);
  asked.length = 0;
  assert.equal(await missing({ hasServer: false }), true);
  assert.ok(!asked.includes("./api/unit-tests"));
});

test("the numbers do not go back while unit tests run once more", async (t) => {
  const path = "tests/unit/a.test.mjs";
  const makeRun = (...statuses) => [
    ...statuses.map((status, i) => ({ path, line: i + 1, name: `a${i + 1}`, ms: 1, status, reason: "" })), { path, isDone: true }
  ];
  mockUnitTests(t, [path], [makeRun("PASS", "PASS", "FAIL"), makeRun("PASS", "PASS", "PASS", "PASS"), makeRun("PASS", "FAIL"), makeRun()]);
  let steps = [];
  const runner = new TestRunner(() => {
    const { PASS, FAIL, NEW } = countTests(runner.tests), step = `${PASS} ${FAIL} ${NEW}`;
    if (steps.at(-1) !== step) steps.push(step);
  });
  const run = async () => {
    steps = [];
    await runner.runUnitTests();
    assert.equal(runner.error, "");
    return steps;
  };
  assert.deepEqual(await run(), ["0 0 0", "0 0 1", "1 0 0", "2 0 0", "2 1 0"]);
  assert.deepEqual(await run(), ["2 1 0", "3 0 0", "4 0 0"]);
  assert.deepEqual(await run(), ["4 0 0", "3 1 0", "1 1 0"], "the file has fewer tests now");
  assert.deepEqual(await run(), ["1 1 0"], "nothing has come");
});

test("the filters count the tests of the chosen set", () => {
  assert.equal(getText(drawFilters(TESTS, ALL)), "Tests All sets 7 Project 3 Wiremod 0 Unit 4 Status Any 7 Failed 1 Passed 2 Skipped 1 Not run 3");
  const html = drawFilters(TESTS, { ...ALL, set: "PROJECT", query: "angle" });
  assert.equal(getText(html), "Tests All sets 7 Project 3 Wiremod 0 Unit 4 Status Any 3 Failed 0 Passed 0 Skipped 1 Not run 2");
  assert.match(html, /is-active" data-filter="set" data-value="PROJECT"/);
});

test("a result says what has happened and what should have happened", () => {
  const outcome = { should: "FAIL", step: "EXECUTE", stage: "COMPILE", error: "<ups>", passed: false };
  assert.equal(describeOutcome(outcome), "Compile error, but it should compile and then fail in the execution");
  assert.equal(describeOutcome({ ...outcome, stage: "EXECUTE", passed: true }), "Compiled, then an error in the execution, as expected");
  assert.equal(describeOutcome({ ...outcome, should: "PASS", step: "COMPILE", error: null, passed: true }), "Compiled without errors, as expected");
  assert.equal(getText(drawResult({ ...E2_TESTS[1], status: "FAIL", outcome })),
    "Compile error, but it should compile and then fail in the execution SHOULD_FAIL:COMPILE &lt;ups&gt;");
  assert.equal(getText(drawResult(E2_TESTS[1])), "Not run yet SHOULD_FAIL:COMPILE");
  assert.match(getText(drawResult(FAILED)), /^does thing 2 1 !== 2 at TestContext/);
});

test("the source is marked where the error is, or where the test starts", () => {
  assert.equal(getMarkedLine(FAILED), 24);
  assert.equal(getMarkedLine(TESTS[3]), 10);
  assert.equal(getMarkedLine(E2_TESTS[1]), 0);
  const getLine = (error) => getMarkedLine({ ...E2_TESTS[1], outcome: { error } });
  assert.equal(getLine("[Parser Error] Line 2, Col 9: Unexpected token found (Add)"), 2);
  assert.equal(getLine("[E2 Error] (3:1) assert failed"), 3);
  assert.equal(getLine("[Compiler Error] tests/expression2/runtime/strict.txt:14:1: No such function: foo(n)"), 14);
  assert.equal(getLine(null), 0);
});

test("the report has all failures, the list only the first lines of each", () => {
  assert.equal(formatReport(TESTS), "[FAIL] tests/unit/chat.test.mjs:20 (does thing 2): 1 !== 2");
  assert.equal(formatReport([{ ...E2_TESTS[1], status: "FAIL", reason: "ups" }]), "[FAIL] tests/expression2/runtime/strict.txt (FAIL:COMPILE): ups");
  assert.equal(formatReport([]), "No failures");
  assert.equal(shortenReason("a\nb\n"), "a\nb");
  assert.equal(shortenReason(Array(20).fill("x").join("\n")).split("\n").length, 13);
});

test("only E2 tests can be opened in the editor", () => {
  const read = (path) => readTestLink(new URL(getTestLink(path), "http://localhost/tests.html").hash);
  for (const path of ["tests/expression2/runtime/types/angle.txt", "external/tests/a_b-c.d.txt"]) assert.equal(read(path), path);
  for (const path of [
    "", "tests/unit/chat.test.mjs", "tests/expression2/../../a.txt", "tests/expression2/.hidden/a.txt", "/tests/expression2/a.txt",
    "https://example.com/tests/expression2/a.txt", "samples/expression2/a.txt", "tests/expression2//a.txt", "tests/expression2/a.txt?b.txt"
  ]) assert.equal(read(path), "", path);
  assert.equal(readTestLink(""), "");
  assert.equal(readTestLink("#test"), "");
});

test("the status line and the title follow a run", () => {
  const counts = { PASS: 0, FAIL: 0, SKIP: 1, NEW: 5 };
  const progress = { done: 3, total: 9, failed: 1, ms: 2140, isStopped: false };
  const say = (state) => [getText(drawStatus(state)), getPageTitle(state, "E2 Tests")];
  assert.deepEqual(say({ isRunning: false, progress: null, counts }), ["Ready 1 skipped", "E2 Tests"]);
  assert.deepEqual(say({ isRunning: true, progress, counts: { ...counts, PASS: 2, FAIL: 1 } }),
    ["Running 3 of 9 2 passed 1 failed 1 skipped", "3/9 - E2 Tests"]);
  assert.equal(getText(drawSummary({ isRunning: true, progress, counts })), "Running 3 of 9 0 passed 0 failed 1 skipped");
  assert.doesNotMatch(drawSummary({ isRunning: true, progress, counts }), /<button/);
  assert.match(drawSummary({ isRunning: false, progress: null, counts: { ...counts, FAIL: 2 } }), /Ready.*<button.*2 failed<\/button>/s);
  assert.deepEqual(say({ isRunning: false, progress, counts: { ...counts, PASS: 8, FAIL: 1 } }),
    ["Done in 2.1 s 8 passed 1 failed 1 skipped", "\u2717 1 failed - E2 Tests"]);
  assert.deepEqual(say({ isRunning: false, progress, counts: { ...counts, PASS: 9 } }), ["Done in 2.1 s 9 passed 1 skipped", "\u2713 E2 Tests"]);
  assert.deepEqual(say({ isRunning: false, progress: { ...progress, ms: 90, isStopped: true }, counts }), ["Stopped after 90 ms 1 skipped", "E2 Tests"]);
});
