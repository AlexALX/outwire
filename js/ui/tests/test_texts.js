// js/ui/tests/test_texts.js
// What the page says about the result of a test.

const MAX_REASON_LINES = 12; // in the list, the panel with the source has all of them

/** What happened to an E2 test and what its header asks for, in one sentence. */
export function describeOutcome({ should, step, stage, error, passed }) {
  let happened;
  if (error != null) happened = stage === "COMPILE" ? "Compile error" : "Compiled, then an error in the execution";
  else if (stage === "COMPILE") happened = "Compiled without errors";
  else happened = "Compiled and executed without errors";
  if (passed) return `${happened}, as expected`;

  const expected = {
    "PASS:COMPILE": "it should compile",
    "FAIL:COMPILE": "it should not compile",
    "PASS:EXECUTE": "it should compile and run without errors",
    "FAIL:EXECUTE": "it should compile and then fail in the execution"
  };
  return `${happened}, but ${expected[`${should}:${step}`]}`;
}

/**
 * What stands above the source of a test: a sentence and the error.
 * @param {import("./test_runner.js").Test} test
 * @returns {{ text: string, error: string|null }}
 */
export function describeResult({ set, status, name, reason, error, outcome }) {
  if (status === "NEW") return { text: "Not run yet", error: null };
  if (set === "UNIT") return { text: name, error: error ?? (reason || null) };
  if (!outcome?.stage) return { text: reason, error: null };
  return { text: describeOutcome(outcome), error: outcome.error };
}

/**
 * The line of the source that a test is about: that of its error, or else where a unit test starts. 0: none
 * @param {import("./test_runner.js").Test} test
 */
export function getMarkedLine({ set, path, line = 0, error, outcome }) {
  if (set === "UNIT") return Number.parseInt((error ?? "").split(`${path}:`)[1], 10) || line;
  const [, ...found] = /Line (\d+), Col|\((\d+):\d+\)|^\[Compiler Error\] .+?:(\d+):\d+: /.exec(outcome?.error ?? "") ?? [];
  return Number(found.find(Boolean) ?? 0);
}

export function shortenReason(reason) {
  const lines = reason.trimEnd().split("\n");
  return lines.length > MAX_REASON_LINES ? [...lines.slice(0, MAX_REASON_LINES), "..."].join("\n") : lines.join("\n");
}

/** All failures as a text to copy. @param {import("./test_runner.js").Test[]} tests */
export function formatReport(tests) {
  return tests.filter(({ status }) => status === "FAIL").map(({ set, path, line, name, directive, reason }) => (
    set === "UNIT" ? `[FAIL] ${path}:${line} (${name}): ${reason}` : `[FAIL] ${path} (${directive || "-"}): ${reason}`
  )).join("\n") || "No failures";
}

export const formatTime = (ms) => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);
