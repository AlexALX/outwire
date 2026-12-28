// js/ui/tests/status_line.js
// What the page says about the last run: the line above the list, the one at the bottom and the title of the tab.

import { drawStatusIcon } from "./test_list.js";
import { formatTime } from "./test_texts.js";

function describeRun({ isRunning, progress }) {
  if (isRunning) return `Running ${progress.done} of ${progress.total}`;
  return progress ? `${progress.isStopped ? "Stopped after" : "Done in"} ${formatTime(progress.ms)}` : "Ready";
}

/**
 * The line above the list. All numbers have their place from the start, so nothing moves while the tests run.
 * @param {object} state see drawStatus()
 * @returns {string} HTML
 */
export function drawSummary({ isRunning, progress, counts: { PASS, FAIL, SKIP } }) {
  const draw = (status, text) => `<span>${drawStatusIcon(status)}${text}</span>`;
  return `
    <strong${isRunning ? ' class="is-running"' : ""}>${describeRun({ isRunning, progress })}</strong>
    ${draw("PASS", `${PASS} passed`)}
    ${FAIL ? `<button type="button" data-hint="Show only them">${drawStatusIcon("FAIL")}${FAIL} failed</button>` : draw("FAIL", "0 failed")}
    ${draw("SKIP", `${SKIP} skipped`)}`;
}

/**
 * @param {object} state
 * @param {boolean} state.isRunning
 * @param {{ done: number, total: number, ms: number, isStopped: boolean }|null} state.progress see TestRunner
 * @param {Record<string, number>} state.counts see countTests()
 * @returns {string} HTML
 */
export function drawStatus({ isRunning, progress, counts: { PASS, FAIL, SKIP } }) {
  const parts = [`<span${isRunning ? ' class="is-running"' : ""}>${describeRun({ isRunning, progress })}</span>`];
  if (PASS) parts.push(`<span class="is-passed">${PASS} passed</span>`);
  if (FAIL) parts.push(`<button type="button" data-hint="Show only them">${FAIL} failed</button>`);
  if (SKIP) parts.push(`<span>${SKIP} skipped</span>`);
  return parts.join("");
}

/** The title says it too, for those who look at something else until the tests are done. @returns {string} */
export function getPageTitle({ isRunning, progress, counts: { FAIL } }, title) {
  if (isRunning) return `${progress.done}/${progress.total} - ${title}`;
  if (!progress || progress.isStopped) return title;
  return FAIL ? `\u2717 ${FAIL} failed - ${title}` : `\u2713 ${title}`;
}
