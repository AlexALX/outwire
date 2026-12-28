// js/ui/tests/test_list.js
// The list with all tests: E2 tests in their folders, and unit tests in their files.

import { drawIcon } from "../common/icons.js";
import { matchesSearch } from "../common/search.js";
import { escapeHtml } from "../common/escape_html.js";
import { TEST_SETS } from "./test_runner.js";
import { formatTime, shortenReason } from "./test_texts.js";

/** @typedef {import("./test_runner.js").Test} Test */
/** @typedef {{ query: string, status: string, set: string }} TestFilter status and set are "" for all of them */

export const STATUSES = Object.freeze({
  FAIL: { title: "Failed", icon: "close" },
  PASS: { title: "Passed", icon: "check" },
  SKIP: { title: "Skipped", icon: "minus" },
  NEW: { title: "Not run", icon: "circle" }
});

/** @param {Test[]} tests @param {TestFilter} filter @returns {Test[]} */
export const filterTests = (tests, { query, status, set }) => tests.filter((test) => (
  (!set || test.set === set) && (!status || test.status === status) && (!query || matchesSearch(`${test.path} ${test.name}`, query))
));

/** How many tests have which status. @param {Test[]} tests @returns {Record<string, number>} */
export function countTests(tests) {
  const counts = Object.fromEntries(Object.keys(STATUSES).map((status) => [status, 0]));
  for (const { status } of tests) counts[status] += 1;
  return counts;
}

export const drawStatusIcon = (status) => `<i class="test-status" data-status="${status}">${drawIcon(STATUSES[status].icon)}</i>`;

/** The status of several tests together. */
function getCommonStatus({ PASS, FAIL, NEW }) {
  if (FAIL) return "FAIL";
  if (NEW) return "NEW";
  return PASS ? "PASS" : "SKIP";
}

function drawCounts({ PASS, FAIL }) {
  if (!PASS && !FAIL) return "";
  return `<small class="${FAIL ? "is-failed" : "is-passed"}">${PASS} / ${PASS + FAIL}</small>`;
}

// A key says what a button does and where the focus was before the list was drawn again: "open:", "fold:" or "run:"
const drawRunButton = (place, hint) => `
  <button type="button" class="test-run" data-key="run:${escapeHtml(place)}" data-hint="${hint}" aria-label="${hint}">${drawIcon("play")}</button>`;

/** The whole path of a file. The folder is quiet, and it gives up its room first. */
const drawPath = (path) => {
  const nameStart = path.lastIndexOf("/") + 1;
  return `<span class="test-folder">${escapeHtml(path.slice(0, nameStart))}</span><span class="test-file">${escapeHtml(path.slice(nameStart))}</span>`;
};

/** @param {Test} test */
function drawTest(test, { activeId, waiting }) {
  const { id, path, set, name, status, line, directive, reason, ms, canRun } = test;
  const isUnitTest = set === "UNIT" && status !== "NEW";
  const place = `${path}${line ? `:${line}` : ""}`;
  const hint = canRun ? `${place}\nDouble click: run ${isUnitTest ? "its file" : "it"}` : place;
  const time = `<small class="test-time">${ms === undefined ? "" : formatTime(ms)}</small>`; // it has its place from the start
  return `
    <div class="test-row${id === activeId ? " is-active" : ""}${waiting.has(path) ? " is-waiting" : ""}">
      <button type="button" class="test-open" data-key="open:${escapeHtml(id)}"${canRun ? ` data-run="${escapeHtml(path)}"` : ""} data-hint="${escapeHtml(hint)}">
        ${drawStatusIcon(status)}
        ${isUnitTest ? `<span>${escapeHtml(name)}</span>` : `<span class="test-path">${drawPath(path)}</span>`}
        ${directive ? `<small class="test-directive">${directive}</small>` : ""}${time}
      </button>
      ${canRun && !isUnitTest ? drawRunButton(path, "Run only this one") : ""}
    </div>
    ${reason ? `<pre class="test-reason" data-status="${status}">${escapeHtml(shortenReason(reason))}</pre>` : ""}`;
}

/** Tests by the folder or the file that they are together in, in the order of the list. @returns {Map<string, Test[]>} */
function groupTests(tests) {
  const groups = new Map();
  for (const test of tests) {
    const place = test.set === "UNIT" ? test.path : test.path.slice(0, test.path.lastIndexOf("/") + 1);
    if (!groups.has(place)) groups.set(place, []);
    groups.get(place).push(test);
  }
  return groups;
}

/**
 * @param {string} place see groupTests()
 * @param {Test[]} tests those of it that the filter lets through
 * @param {Test[]} all
 */
function drawGroup(place, tests, all, state) {
  const [{ set, status }] = all;
  const isFile = set === "UNIT";
  if (isFile && status === "NEW") return drawTest(all[0], state);

  // Files with unit tests have so many of them that they only open for a reason
  const counts = countTests(all);
  const isOpen = state.folds.get(place) ?? (!isFile || counts.FAIL > 0 || state.isFiltered);
  return `
    <div class="test-group${state.waiting.has(place) ? " is-waiting" : ""}">
      <button type="button" class="test-fold" data-key="fold:${escapeHtml(place)}" aria-expanded="${isOpen}" data-run="${escapeHtml(place)}"
        data-hint="${escapeHtml(place)}\nDouble click: run ${isFile ? "it" : "its tests"}">
        ${drawIcon("down")}${isFile ? drawStatusIcon(getCommonStatus(counts)) : ""}<span class="test-path">${isFile ? drawPath(place) : escapeHtml(place)}</span>${drawCounts(counts)}
      </button>
      ${drawRunButton(place, isFile ? "Run this file" : "Run the tests of this folder")}
    </div>
    ${isOpen ? `<div class="test-rows">${tests.map((test) => drawTest(test, state)).join("")}</div>` : ""}`;
}

/**
 * The list in parts, so that only those that are different have to be drawn again.
 * @param {object} state
 * @param {Test[]} state.tests
 * @param {TestFilter} state.filter
 * @param {Set<string>} state.missingSets ids of sets that are not here
 * @param {Set<string>} state.waiting paths of files that will run
 * @param {Map<string, boolean>} state.folds groups that the user has opened or closed
 * @param {string} state.activeId of the test whose source can be seen
 * @returns {{ key: string, html: string }[]}
 */
export function drawTestList({ tests, filter, missingSets, waiting, folds, activeId }) {
  const isFiltered = Boolean(filter.query || filter.status);
  const state = { waiting, folds, activeId, isFiltered };
  const shown = groupTests(filterTests(tests, filter)), all = groupTests(tests);
  const parts = [];
  for (const { id, title, folder, hint, reason } of TEST_SETS) {
    if (filter.set && filter.set !== id) continue;
    const isMissing = missingSets.has(id);
    const groups = [...shown].filter(([place]) => place.startsWith(folder));
    if (!groups.length && (isFiltered || !isMissing)) continue;
    const counts = countTests(tests.filter((test) => test.set === id));
    parts.push({
      key: id,
      html: `
        <div class="test-set">
          <h2>${title}</h2><small>${folder}</small>${isMissing ? `<small class="is-missing">${hint}</small>` : drawCounts(counts)}
          ${isMissing ? "" : drawRunButton(id, `Run all of ${folder}`)}
        </div>${isMissing && reason ? `<p class="test-set-reason">${reason}</p>` : ""}`
    });
    for (const [place, some] of groups) parts.push({ key: place, html: drawGroup(place, some, all.get(place), state) });
  }
  return parts;
}

/**
 * @param {object} options
 * @param {HTMLElement} options.el
 * @param {() => object} options.getState see drawTestList(), without folds
 * @param {(id: string) => void} options.onOpen
 * @param {(place: string) => void} options.onRun see runPlace() of TestRunner
 */
export function createTestList({ el, getState, onOpen, onRun }) {
  const folds = new Map();
  const shown = new Map(); // key of a part -> its element and HTML
  const find = (key) => el.querySelector(`[data-key="${CSS.escape(key)}"]`);

  const update = () => {
    const parts = drawTestList({ ...getState(), folds });
    const focused = el.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    const keys = new Set(parts.map(({ key }) => key));
    for (const [key, part] of shown) {
      if (keys.has(key)) continue;
      part.el.remove();
      shown.delete(key);
    }
    parts.forEach(({ key, html }, i) => {
      const part = shown.get(key) ?? { el: document.createElement("section"), html: null };
      if (part.html !== html) part.el.innerHTML = part.html = html;
      shown.set(key, part);
      if (el.children[i] !== part.el) el.insertBefore(part.el, el.children[i] ?? null);
    });
    el.classList.toggle("is-empty", !parts.length);
    if (focused && document.activeElement?.dataset.key !== focused) find(focused)?.focus({ preventScroll: true });
  };

  const getTop = (btn) => btn.getBoundingClientRect().top;

  /** @param {number} [top] where the button stays on the screen, although the list gets shorter or longer */
  const toggle = (btn, top = getTop(btn)) => {
    const { key } = btn.dataset;
    folds.set(key.slice("fold:".length), btn.getAttribute("aria-expanded") !== "true");
    update();
    el.scrollTop += getTop(find(key)) - top;
  };

  // The second click of a double click is for the same button as the first one, which may have moved the list below the mouse.
  // There is no "dblclick" for a button that the first click has drawn again.
  let clicked = null;
  document.addEventListener("click", (e) => {
    if (e.detail === 1) clicked = null;
  }, true);
  el.addEventListener("click", (e) => {
    const isSecond = e.detail === 2 && clicked !== null;
    const btn = isSecond ? find(clicked.key) : e.target.closest("[data-key]");
    if (!btn) return;
    const { key, run } = btn.dataset;
    if (!isSecond) clicked = { key, top: getTop(btn) };
    const [, action, value] = /^(\w+):(.*)$/s.exec(key);
    if (action === "fold") toggle(btn, clicked.top);
    if (action === "open") onOpen(value);
    if (action === "run") onRun(value);
    if (isSecond && run) onRun(run);
  });

  // The arrows go through the list as through a tree
  el.addEventListener("keydown", (e) => {
    const row = e.target.closest(".test-fold, .test-open");
    if (!row || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    const isFold = row.matches(".test-fold"), isOpen = row.getAttribute("aria-expanded") === "true";
    const rows = [...el.querySelectorAll(".test-fold, .test-open")];
    let next = null;
    if (e.key === "ArrowDown") next = rows[rows.indexOf(row) + 1];
    else if (e.key === "ArrowUp") next = rows[rows.indexOf(row) - 1];
    else if (e.key === "ArrowLeft" && !(isFold && isOpen)) next = isFold ? null : row.closest("section").querySelector(".test-fold");
    else if (isFold && e.key === (isOpen ? "ArrowLeft" : "ArrowRight")) toggle(row);
    else return;
    e.preventDefault();
    if (!next) return;
    next.focus();
    if (getState().activeId && next.matches(".test-open")) onOpen(next.dataset.key.slice("open:".length));
  });

  return {
    update,

    /** Another filter shows other tests, so what the user has opened and closed does not count any more. */
    reset() {
      folds.clear();
      update();
      el.scrollTop = 0;
    },

    focus() {
      el.querySelector(".test-fold, .test-open")?.focus();
    }
  };
}
