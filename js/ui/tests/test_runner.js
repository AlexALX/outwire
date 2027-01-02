// js/ui/tests/test_runner.js
// Knows all tests and runs them: those of E2 in the browser, and unit tests on the server, because they need Node.

import { createCoreRegistry } from "../../expression2/core/init.js";
import { runE2Test } from "../../expression2/e2tests.js";
import { createPackedFiles } from "../common/packed_files.js";

/** hint: what brings the tests of a set that are not here, reason: why they cannot be here, for those who only visit the site. */
export const TEST_SETS = Object.freeze([
  { id: "PROJECT", title: "Project", folder: "tests/expression2/", hint: "not here" },
  { id: "WIREMOD", title: "Wiremod", folder: "external/tests/", hint: "not here, run: npm run fetch" },
  {
    id: "UNIT", title: "Unit", folder: "tests/unit/", hint: "switched off here",
    reason: "Unit tests check the JavaScript code of the project itself. They need Node.js on a server, and this site is only files without one. "
      + "To run them, start a copy of the project on your computer with: npm run serve"
  }
]);

const UNIT = "UNIT";
const UNIT_TESTS_URL = "api/unit-tests";

/**
 * @typedef {object} Test
 * @property {string} id an E2 test is a file, while a file with unit tests has many of them
 * @property {string} path of the file
 * @property {string} set id of its set
 * @property {string} name
 * @property {"NEW"|"PASS"|"FAIL"|"SKIP"} status NEW: it has not run. A file with unit tests is one such test until then
 * @property {string} directive what the header of an E2 test asks for, e.g. "PASS:COMPILE"
 * @property {string} reason why it has failed or was left out
 * @property {boolean} canRun
 * @property {number} [ms]
 * @property {number} [line] of a unit test in its file
 * @property {string} [error] of a unit test, with the places in the project
 * @property {object} [outcome] of an E2 test, see runE2Test()
 */

const getFolder = (path) => path.slice(0, path.lastIndexOf("/") + 1);

const makeTest = (set, path, rest) => ({
  id: path, path, set, name: path.slice(getFolder(path).length), status: "NEW", directive: "", reason: "", canRun: true, ...rest
});

/** The tests of a manifest.json, those of a folder together. */
export function readManifest(set, { tests, lua_tests: luaTests, missing_header: withoutHeader }) {
  const skip = (reason) => (path) => makeTest(set, path, { status: "SKIP", canRun: false, reason });
  const compare = (a, b) => (a < b ? -1 : Number(a > b));
  return [
    ...tests.map(({ path, should, step }) => makeTest(set, path, { directive: `${should}:${step}` })),
    ...luaTests.map(skip("Browser runner skips *.lua.txt")),
    ...withoutHeader.map(skip('There is no "## SHOULD_..." header'))
  ].sort((a, b) => compare(getFolder(a.path), getFolder(b.path)) || compare(a.path, b.path));
}

const askServer = (options) => fetch(`./${UNIT_TESTS_URL}`, { cache: "no-store", ...options });

/** The files with unit tests. Only serve.js knows them, other servers answer with 404 or with a page. */
async function loadUnitTests() {
  const resp = await askServer().catch(() => null);
  const paths = resp?.ok ? await resp.json().catch(() => null) : null;
  return paths?.map((path) => makeTest(UNIT, path)) ?? null;
}

export class TestRunner {
  /** @type {Map<string, Test[]>} path of a file -> its tests */
  files = new Map();
  missingSets = new Set(); // ids of those that are not here
  waiting = new Set(); // paths of files that will run
  progress = null; // of the last run: { done, total, failed, ms, isStopped }, done and total are files
  error = ""; // why the tests cannot run
  #onChange;
  #hasServer;
  #sources = new Map();
  #folders = new Map(TEST_SETS.map(({ folder }) => [folder, createPackedFiles(folder)]));
  #registry = null;
  #abort = null; // while tests are running

  /**
   * @param {() => void} onChange tests, their results or the progress are other ones
   * @param {object} [options]
   * @param {boolean} [options.hasServer] false: does not ask for unit tests, as if the page came from a site without serve.js
   */
  constructor(onChange, { hasServer = true } = {}) {
    this.#onChange = onChange;
    this.#hasServer = hasServer;
  }

  get isRunning() {
    return this.#abort !== null;
  }

  /** @returns {Test[]} */
  get tests() {
    return [...this.files.values()].flat();
  }

  /** With the functions that the tests know, also for the highlighter. */
  get registry() {
    return (this.#registry ??= createCoreRegistry());
  }

  /** @returns {Test|null} */
  getTest(id) {
    const tests = this.files.get(id.split("#")[0]) ?? [];
    return tests.find((test) => test.id === id) ?? tests[0] ?? null; // the file may have other tests now
  }

  async getSource(path) {
    if (!this.#sources.has(path)) {
      const [folder, files] = [...this.#folders].find(([name]) => path.startsWith(name));
      const source = await files.loadFile(path.slice(folder.length));
      if (source === null) throw new Error("The file is missing");
      this.#sources.set(path, source.replace(/\r\n?/g, "\n"));
    }
    return this.#sources.get(path);
  }

  /** Looks which tests there are. The results of those that are still there stay. */
  async load() {
    try {
      await this.#loadFiles();
      this.error = "";
    } catch (err) {
      this.error = `The tests cannot be loaded: ${err.message}`;
    }
    this.#onChange();
  }

  runE2Tests() {
    return this.#run(([{ set }]) => set !== UNIT);
  }

  runUnitTests() {
    return this.#run(([{ set }]) => set === UNIT);
  }

  runFailed() {
    return this.#run((tests) => tests.some(({ status }) => status === "FAIL"));
  }

  /** @param {string} place path of a file, path of a folder with "/" at its end, without the folders in it, or id of a set */
  runPlace(place) {
    return this.#run(([{ path, set }]) => [path, getFolder(path), set].includes(place));
  }

  stop() {
    this.#abort?.abort();
  }

  /** The files with E2 tests of a set, null: a clone does not have those of Wiremod yet. */
  async #loadE2Tests({ id, folder }) {
    const manifest = await this.#folders.get(folder).loadList();
    return manifest && readManifest(id, manifest);
  }

  async #loadFiles() {
    const found = await Promise.all(TEST_SETS.map((set) => (set.id !== UNIT ? this.#loadE2Tests(set) : this.#hasServer ? loadUnitTests() : null)));
    const files = new Map();
    this.missingSets.clear();
    TEST_SETS.forEach(({ id }, i) => {
      if (!found[i]) this.missingSets.add(id);
      for (const test of found[i] ?? []) files.set(test.path, (test.canRun && this.files.get(test.path)) || [test]);
    });
    this.files = files;
  }

  /** Runs the files that isChosen() takes. Until their new results are there they keep the old ones. */
  async #run(isChosen) {
    if (this.isRunning) return;
    const { signal } = (this.#abort = new AbortController());
    const startedAt = performance.now();
    this.error = "";
    this.progress = { done: 0, total: 0, failed: 0, ms: 0, isStopped: false };
    this.#onChange();
    try {
      await this.#loadFiles(); // there may be new ones
      const chosen = [...this.files.values()].filter((tests) => tests[0].canRun && isChosen(tests));
      const getPaths = (isUnit) => chosen.filter(([{ set }]) => (set === UNIT) === isUnit).map(([{ path }]) => path);
      const e2Tests = getPaths(false), unitTests = getPaths(true);
      this.waiting = new Set([...e2Tests, ...unitTests]);
      this.progress.total = this.waiting.size;
      for (const path of this.waiting) this.#sources.delete(path);
      this.#onChange();
      if (e2Tests.length) await this.#runE2(e2Tests, signal);
      if (unitTests.length && !signal.aborted) await this.#runUnit(unitTests, signal);
    } catch (err) {
      if (!signal.aborted) this.error = `The tests cannot run: ${err.message}`;
    } finally {
      this.waiting.clear();
      this.progress.ms = performance.now() - startedAt;
      this.progress.isStopped = signal.aborted || this.error !== "";
      this.#abort = null;
      this.#onChange();
    }
  }

  /** A result takes the place of the old one, and those after it stay until theirs come, or all numbers would go back first. */
  #setResult(path, index, result) {
    const tests = [...this.files.get(path)];
    tests[index] = result;
    this.files.set(path, tests);
    if (result.status === "FAIL") this.progress.failed += 1;
  }

  #finishFile(path) {
    this.waiting.delete(path);
    this.progress.done += 1;
  }

  async #runE2(paths, signal) {
    this.#registry = createCoreRegistry(); // nothing of the last run is left in it
    for (const [i, path] of paths.entries()) {
      const label = `[E2Test ${i + 1}/${paths.length}] ${path}`;
      console.log(`START ${label}`); // the last line says which test has hung the browser
      await new Promise((resolve) => setTimeout(resolve, 0)); // the page draws and takes clicks between them
      if (signal.aborted) return;
      const result = await this.#runE2File(this.files.get(path)[0]);
      console.log(`END   ${label} -> ${result.status} (${result.ms ?? 0} ms)${result.reason ? ` - ${result.reason}` : ""}`);
      this.#setResult(path, 0, result);
      this.#finishFile(path);
      this.#onChange();
    }
  }

  /** @param {Test} test @returns {Promise<Test>} with its result */
  async #runE2File({ path, set, directive }) {
    try {
      const source = await this.getSource(path);
      const startedAt = performance.now();
      const outcome = await runE2Test(source, path.slice(getFolder(path).length), this.#registry);
      const ms = Math.round(performance.now() - startedAt);
      const { should, step, passed, reason } = outcome;
      return makeTest(set, path, { status: passed ? "PASS" : "FAIL", directive: should ? `${should}:${step}` : "", reason, ms, outcome });
    } catch (err) {
      console.error(err);
      return makeTest(set, path, { status: "FAIL", directive, reason: err.message });
    }
  }

  /** The server runs a few files at once and sends each result as soon as it is there. It stops when nobody listens any more. */
  async #runUnit(paths, signal) {
    const resp = await askServer({ method: "POST", body: JSON.stringify(paths), signal });
    if (!resp.ok) throw new Error(await resp.text());
    const counts = new Map(); // path -> how many of its tests have run
    const reader = resp.body.pipeThrough(new TextDecoderStream()).getReader();
    let rest = "";
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      const lines = (rest + part.value).split("\n");
      rest = lines.pop();
      for (const { isDone, ...result } of lines.map((line) => JSON.parse(line))) {
        const { path } = result, count = counts.get(path) ?? 0;
        if (isDone) {
          if (count) this.files.set(path, this.files.get(path).slice(0, count)); // it had more tests in the last run
          this.#finishFile(path);
          continue;
        }
        counts.set(path, count + 1);
        this.#setResult(path, count, makeTest(UNIT, path, { ...result, id: `${path}#${count + 1}` }));
      }
      this.#onChange();
    }
  }
}
