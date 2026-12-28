// js/ui/tests/source_panel.js
// The panel beside or below the list: the result of a test and its source.

import { attachSidePane } from "../common/side_pane.js";
import { getTestLink } from "../common/test_link.js";
import { escapeHtml } from "../common/escape_html.js";
import { highlightE2 } from "../editor/expression2/syntax_e2.js";
import { highlightJs } from "./syntax_js.js";
import { drawStatusIcon } from "./test_list.js";
import { describeResult, getMarkedLine } from "./test_texts.js";

const LINES_ABOVE = 6; // of the marked one

/** @param {import("./test_runner.js").Test} test @returns {string} HTML */
export function drawResult(test) {
  const { text, error } = describeResult(test);
  const directive = test.directive ? `<small class="test-directive">SHOULD_${test.directive}</small>` : "";
  return `
    <div class="source-verdict">${drawStatusIcon(test.status)}<span>${escapeHtml(text)}</span>${directive}</div>
    ${error != null ? `<pre class="source-error">${escapeHtml(error)}</pre>` : ""}`;
}

/**
 * @param {object} options
 * @param {HTMLElement} options.el
 * @param {import("./view_settings.js").ViewSettings} options.settings
 * @param {import("./test_runner.js").TestRunner} options.runner
 */
export function createSourcePanel({ el, settings, runner }) {
  const find = (selector) => el.querySelector(selector);
  const nameEl = find(".source-title strong"), pathEl = find(".source-title small"), resultEl = find(".source-result");
  const bodyEl = find(".source-body"), gutterEl = find(".e2-gutter"), codeEl = find(".e2-code"), markEl = find(".source-mark"), editEl = find(".source-edit");
  let id = "";
  let shown = null; // the test as it was drawn
  let code = null; // the source that was drawn, null: it is still on its way

  attachSidePane({ el, settings, width: "sourceWidth", height: "sourceHeight" });

  const drawCode = (test) => {
    const isJs = test.set === "UNIT";
    codeEl.classList.toggle("is-js", isJs);
    codeEl.innerHTML = `${isJs ? highlightJs(code) : highlightE2(code, runner.registry)}\n`;
    gutterEl.textContent = code.split("\n").map((_, i) => i + 1).join("\n");
  };

  /** @param {boolean} isOpened it goes to the line that the test is about */
  const show = async (test, isOpened) => {
    const isOtherFile = test.path !== shown?.path;
    shown = test;
    const line = getMarkedLine(test);
    nameEl.textContent = test.path.slice(test.path.lastIndexOf("/") + 1);
    pathEl.textContent = line ? `${test.path}:${line}` : test.path;
    resultEl.innerHTML = drawResult(test);
    editEl.hidden = test.set === "UNIT";
    editEl.href = editEl.hidden ? "" : getTestLink(test.path);
    markEl.hidden = true;
    if (isOtherFile) {
      code = null;
      gutterEl.textContent = codeEl.textContent = "";
    }

    let source;
    try {
      source = await runner.getSource(test.path);
    } catch (err) {
      if (shown !== test) return;
      code = null;
      gutterEl.textContent = "";
      codeEl.textContent = `The source cannot be loaded: ${err.message}`;
      return;
    }
    if (shown !== test) return;
    if (source !== code) {
      code = source;
      drawCode(test);
    }
    markEl.hidden = !line;
    markEl.dataset.status = test.status;
    markEl.style.setProperty("--line", line - 1);
    if (isOpened) {
      const height = Number.parseFloat(getComputedStyle(codeEl).lineHeight);
      bodyEl.scrollTo(0, Math.max(0, line - 1 - LINES_ABOVE) * height);
    }
  };

  /** The test may have another result, or its file another source. */
  const update = () => {
    const test = id ? runner.getTest(id) : null;
    if (test && test !== shown) show(test, false);
  };

  return {
    update,

    /** Of the opened test, "" without one. */
    get id() {
      return id;
    },

    get path() {
      return shown.path;
    },

    get code() {
      return code ?? "";
    },

    open(nextId) {
      id = nextId;
      show(runner.getTest(id), true);
    },

    close() {
      id = "";
      shown = null;
    }
  };
}
