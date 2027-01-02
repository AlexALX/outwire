// js/ui/tests_page.js
// The page of the tests: puts together what runs them and what shows them.

import { attachAbout } from "./common/about_modal.js";
import { copyText } from "./common/dialog.js";
import { attachHints } from "./common/hints.js";
import { fillIcons } from "./common/icons.js";
import { getPlainKey } from "./common/keyboard_shortcuts.js";
import { isBuiltSite } from "./common/packed_files.js";
import { NARROW } from "./common/side_pane.js";
import { attachToolbarOverflow } from "./common/toolbar_overflow.js";
import { createViewMenu } from "./common/view_menu.js";
import { createFilterPanel } from "./tests/filter_panel.js";
import { createSourcePanel } from "./tests/source_panel.js";
import { drawStatus, drawSummary, getPageTitle } from "./tests/status_line.js";
import { countTests, createTestList } from "./tests/test_list.js";
import { TEST_SETS, TestRunner } from "./tests/test_runner.js";
import { formatReport } from "./tests/test_texts.js";
import { ViewSettings } from "./tests/view_settings.js";

document.getElementById("load-note").remove();
document.querySelector(".page").classList.remove("is-loading"); // the browser draws it after this script

const SHOWN = ["library", "below", "status"]; // switches that page.css knows as data-...
const SWITCHES = [
  { id: "library", title: "Search and filters", key: "L" },
  { id: "below", title: "Source below the list", note: "Or else it is beside it" },
  { id: "status", title: "Status line" }
];
const TITLE = document.title;

const find = (id) => document.getElementById(id);
fillIcons(document.body);
attachHints();
attachAbout("tests");

const settings = new ViewSettings();
const filter = { query: "", status: "", set: "" }; // see TestFilter
// tests.html?nounit shows the page as visitors of the published site see it
const runner = new TestRunner(onChange, { hasServer: !isBuiltSite() && !new URLSearchParams(location.search).has("nounit") });
const narrow = window.matchMedia(NARROW);
let frame = 0; // of the next drawing

const source = createSourcePanel({ el: find("source"), settings, runner });
const list = createTestList({
  el: find("tests"),
  getState: () => ({ tests: runner.tests, filter, missingSets: runner.missingSets, waiting: runner.waiting, activeId: source.id }),
  onOpen: (id) => {
    source.open(id);
    updateSide();
  },
  onRun: (place) => runner.runPlace(place)
});
const filters = createFilterPanel({
  el: find("library"),
  filter,
  getTests: () => runner.tests,
  onChange: list.reset,
  onLeave: () => {
    leaveLibrary();
    list.focus();
  }
});

/** The panel lies on the list if there is no room for both. */
function leaveLibrary() {
  if (narrow.matches) settings.set({ library: false });
}

function updateSide() {
  document.body.dataset.side = String(Boolean(source.id));
  list.update();
}

function closeSource() {
  source.close();
  updateSide();
}

/** Results can come faster than the browser draws. */
function onChange() {
  frame ||= requestAnimationFrame(update);
  document.title = getPageTitle({ isRunning: runner.isRunning, progress: runner.progress, counts: countTests(runner.tests) }, TITLE); // also in the background
}

function update() {
  frame = 0;
  const { isRunning, progress, error, missingSets } = runner;
  const counts = countTests(runner.tests);
  document.body.dataset.busy = String(isRunning);
  find("runBtn").disabled = isRunning;
  find("runUnitBtn").disabled = isRunning || missingSets.has("UNIT");
  find("runUnitBtn").dataset.hint = missingSets.has("UNIT")
    ? `Switched off here\n${TEST_SETS.find(({ id }) => id === "UNIT").reason}` : "Run all unit tests on the server";
  find("runFailedBtn").disabled = isRunning || !counts.FAIL;
  find("stopBtn").disabled = !isRunning;

  find("progress").classList.toggle("has-failed", Boolean(progress?.failed));
  find("progress").firstElementChild.style.width = progress?.total ? `${(progress.done / progress.total) * 100}%` : "0";
  find("error").hidden = !error;
  find("error").textContent = error;
  find("summary").innerHTML = drawSummary({ isRunning, progress, counts });
  find("statusInfo").innerHTML = drawStatus({ isRunning, progress, counts });
  filters.update();
  list.update();
  source.update();
}

leaveLibrary();
settings.watch(() => {
  const { dataset } = document.body;
  for (const key of SHOWN) dataset[key] = String(settings.get(key));
  dataset.uiText = settings.get("uiText");
  dataset.codeText = settings.get("codeText");
  find("toggleLibraryBtn").setAttribute("aria-pressed", dataset.library);
});
const menu = createViewMenu({
  button: find("viewMenuBtn"), settings, switches: SWITCHES, texts: { uiText: "Interface text", codeText: "Code text" }
});
const toolbar = document.querySelector(".toolbar");
toolbar.after(menu.el); // the next one after its button for the keyboard
attachToolbarOverflow(toolbar);

find("toggleLibraryBtn").onclick = () => settings.toggle("library");
find("library").onclick = (e) => {
  if (e.target.closest("[data-filter]")) leaveLibrary();
};
find("runBtn").onclick = () => runner.runE2Tests();
find("runUnitBtn").onclick = () => runner.runUnitTests();
find("runFailedBtn").onclick = () => runner.runFailed();
find("stopBtn").onclick = () => runner.stop();
find("copyReportBtn").onclick = (e) => copyText(formatReport(runner.tests), e.currentTarget);
find("runSourceBtn").onclick = () => runner.runPlace(source.path);
find("copySourceBtn").onclick = (e) => copyText(source.code, e.currentTarget);
find("moveSourceBtn").onclick = () => settings.toggle("below");
find("closeSourceBtn").onclick = closeSource;
find("summary").onclick = find("statusInfo").onclick = (e) => {
  if (e.target.closest("button")) filters.showStatus("FAIL");
};

document.addEventListener("keydown", (e) => {
  if (e.defaultPrevented || e.repeat || document.querySelector("dialog[open]")) return;
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") runner.runE2Tests();
  else if (e.key === "Escape" && source.id) closeSource();
  else if (getPlainKey(e, document.activeElement) === "l") settings.toggle("library");
  else return;
  e.preventDefault();
});

updateSide();
update();
runner.load();
