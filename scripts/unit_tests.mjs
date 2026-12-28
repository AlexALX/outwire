// Runs the unit tests of tests/unit/ for the test page. They need Node, so the page cannot do it
// by itself and asks serve.js.
import { readdir } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { join, sep } from "node:path";
import { PassThrough } from "node:stream";
import { run } from "node:test";
import { pathToFileURL } from "node:url";

const FOLDER = "tests/unit";
// Each is a process of its own. More than 8 are hardly faster (measured with 24 threads), but leave less for everything else
const FILES_AT_ONCE = Math.min(8, Math.ceil(availableParallelism() / 2));
const WHOLE_FILE = "(whole file)";

/** Paths of the files with unit tests, relative to the root of the project. */
export async function listUnitTests(root) {
  const files = await readdir(join(root, FOLDER)).catch(() => []);
  return files.filter((file) => file.endsWith(".test.mjs")).sort().map((file) => `${FOLDER}/${file}`);
}

/** What went wrong: in short, and with the places in the project. */
function describeError({ message, cause }) {
  if (!(cause instanceof Error)) return { reason: message, error: message };
  const reason = (cause.code === "ERR_ASSERTION" ? cause.message : `${cause.name}: ${cause.message}`).trimEnd();
  const places = (cause.stack ?? "").split("\n").filter((line) => /^\s+at /.test(line) && !line.includes("node:"));
  return { reason, error: [reason, ...places].join("\n") };
}

/** The same for a file that has failed outside of its tests, e.g. in an import: only its output says why. */
function describeOutput(output, { message }) {
  return { reason: output.match(/^\S*Error\b.*/m)?.[0] ?? (output.trim() || message), error: output.trim() || message };
}

/** Runs a file in a process of its own and gives the result of every test as soon as it is there. */
async function* runFile(root, path, signal) {
  let output = ""; // what it has printed as errors
  const withoutRoot = (text) => text.replaceAll(pathToFileURL(root + sep).href, "").replaceAll(root + sep, "");

  for await (const { type, data } of run({ files: [join(root, path)], cwd: root, signal })) {
    if (type === "test:stderr" || (type === "test:diagnostic" && data.file)) {
      output += `${data.message.trimEnd()}\n`;
    }
    if (type !== "test:pass" && type !== "test:fail") continue;

    const isWholeFile = data.name === data.file;
    const result = {
      path,
      line: data.line,
      name: isWholeFile ? WHOLE_FILE : data.name,
      ms: Math.round(data.details.duration_ms)
    };
    if (type === "test:fail") {
      const failure = data.details.error;
      const { reason, error } = isWholeFile ? describeOutput(output, failure) : describeError(failure);
      yield { ...result, status: "FAIL", reason: withoutRoot(reason), error: withoutRoot(error) };
    } else if (data.skip !== undefined) {
      yield { ...result, status: "SKIP", reason: typeof data.skip === "string" ? data.skip : "" };
    } else {
      yield { ...result, status: "PASS", reason: "" };
    }
  }
}

/**
 * Runs files with tests, a few at once. The results of a file come in their order and { path, isDone: true } after them,
 * but those of other files can be between them: run() of Node could run several files too, but then a slow one holds back all that come after it.
 * @param {string} root
 * @param {string[]} files paths from listUnitTests()
 * @param {AbortSignal} signal stops the tests
 */
export async function* runUnitTests(root, files, signal) {
  const results = new PassThrough({ objectMode: true });
  const waiting = files.values(); // all runners take from it
  const runNext = async () => {
    for (const path of waiting) {
      if (signal.aborted) return;
      for await (const result of runFile(root, path, signal)) results.write(result);
      results.write({ path, isDone: true });
    }
  };
  Promise.all(Array.from({ length: FILES_AT_ONCE }, runNext)).then(() => results.end(), (err) => results.destroy(err));
  yield* results;
}
