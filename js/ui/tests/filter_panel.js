// js/ui/tests/filter_panel.js
// The panel at the left: which tests the list shows.

import { countTests, drawStatusIcon, filterTests, STATUSES } from "./test_list.js";
import { TEST_SETS } from "./test_runner.js";

const drawItem = ({ key, value, title, count, icon = "" }, chosen) => `
  <button type="button" class="side-item${value === chosen ? " is-active" : ""}" data-filter="${key}" data-value="${value}" aria-pressed="${value === chosen}">
    ${icon}<span>${title}</span><small>${count}</small>
  </button>`;

/**
 * @param {import("./test_runner.js").Test[]} tests
 * @param {import("./test_list.js").TestFilter} filter
 * @returns {string} HTML
 */
export function drawFilters(tests, filter) {
  const ofSet = filterTests(tests, { ...filter, status: "", query: "" });
  const counts = countTests(ofSet);
  const statuses = Object.entries(STATUSES).map(([value, { title }]) => (
    { key: "status", value, title, count: counts[value], icon: drawStatusIcon(value) }
  ));
  const sets = TEST_SETS.map(({ id, title }) => ({ key: "set", value: id, title, count: tests.filter(({ set }) => set === id).length }));
  const draw = (items, chosen) => items.map((item) => drawItem(item, chosen)).join("");
  return `
    <h4>Tests</h4>${draw([{ key: "set", value: "", title: "All sets", count: tests.length }, ...sets], filter.set)}
    <h4>Status</h4>${draw([{ key: "status", value: "", title: "Any", count: ofSet.length }, ...statuses], filter.status)}`;
}

/**
 * @param {object} options
 * @param {HTMLElement} options.el
 * @param {import("./test_list.js").TestFilter} options.filter the panel changes it
 * @param {() => import("./test_runner.js").Test[]} options.getTests
 * @param {() => void} options.onChange
 * @param {() => void} options.onLeave the keyboard goes on to the list
 */
export function createFilterPanel({ el, filter, getTests, onChange, onLeave }) {
  const input = el.querySelector("input"), list = el.querySelector(".side-list");
  let shownHtml = "";

  const update = () => {
    const html = drawFilters(getTests(), filter);
    if (html === shownHtml) return;
    const { filter: key, value } = list.contains(document.activeElement) ? document.activeElement.dataset : {};
    list.innerHTML = shownHtml = html;
    if (key) list.querySelector(`[data-filter="${key}"][data-value="${value}"]`).focus({ preventScroll: true });
  };
  const set = (changes) => {
    Object.assign(filter, changes);
    update();
    onChange();
  };

  input.oninput = () => set({ query: input.value.trim() });
  input.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowDown" && e.key !== "Enter") return;
    e.preventDefault();
    onLeave();
  });
  list.addEventListener("click", (e) => {
    const { filter: key, value } = e.target.closest("button")?.dataset ?? {};
    if (key) set({ [key]: value });
  });

  return {
    update,

    /** All tests with this status, whatever was searched before. */
    showStatus(status) {
      input.value = "";
      set({ query: "", set: "", status });
    }
  };
}
