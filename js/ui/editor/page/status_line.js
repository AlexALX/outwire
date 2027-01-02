// js/ui/editor/page/status_line.js
// The line at the bottom: does the chip run, how much it uses, and what the compiler has found.

import { escapeHtml } from "../../common/escape_html.js";
import { drawE2Mode } from "../../common/e2_mode.js";
import { attachCopyMenu } from "../../common/copy_menu.js";

const INTERVAL = 500; // ms, chips do something at any time

/** The error itself, the styles cut off what does not fit. */
function drawError(error, name, { findErrorPlace, shortenError }) {
  const what = `Error${name && ` in ${name}`}`, action = findErrorPlace(error) ? "Click to go to this line" : "Click to show it in the console";
  return `<button type="button" class="is-error" data-hint="${escapeHtml(error)}. ${action}"><b>${escapeHtml(what)}:</b> ${escapeHtml(shortenError(error))}</button>`;
}

/**
 * @param {object} state
 * @param {import("./e2_runner.js").CodeRunner} state.runner
 * @param {string} [state.name] of what was started, "": it is what the user sees
 * @param {string} state.error why there is nothing that could run, "": there is no error
 * @param {number|null} state.compileTime ms, only shown without an error, which needs the room
 * @param {number} state.warnings how many
 * @returns {string} HTML
 */
export function drawStatus({ runner, name = "", error, compileTime, warnings }) {
  const parts = [];
  if (runner.isRunning) {
    parts.push(`<span class="is-running">Running${name && ` ${escapeHtml(name)}`}</span>`, ...runner.describeLoad().map((text) => `<span>${text}</span>`));
  } else if (runner.isStarting) parts.push(`<span>Starting${name && ` ${escapeHtml(name)}`}...</span>`);
  else if (error) parts.push(drawError(error, name, runner));
  else parts.push("<span>Stopped</span>");
  if (compileTime !== null && (runner.isRunning || !error)) parts.push(`<span>Compiled in ${compileTime < 1 ? "&lt; 1" : Math.round(compileTime)} ms</span>`);
  if (warnings) {
    parts.push(`<button type="button" class="is-warning" data-hint="Show them in the console">${warnings} ${warnings === 1 ? "warning" : "warnings"}</button>`);
  }
  return parts.join("");
}

/**
 * @param {object} options
 * @param {HTMLElement} options.el
 * @param {() => object} options.getState see drawStatus()
 * @param {(what: "error"|"warnings") => void} options.onShow
 * @param {(what: "error"|"warnings") => string} options.getText the whole text, to copy it
 * @param {import("../../common/e2_mode.js").E2Mode|null} [options.e2Mode] null: there is no choice what runs the chip
 */
export function createStatusLine({ el, getState, onShow, getText, e2Mode = null }) {
  let shownHtml = "";
  const update = () => {
    const html = drawStatus(getState()) + (e2Mode ? drawE2Mode(e2Mode) : "");
    if (html !== shownHtml) el.innerHTML = shownHtml = html;
  };
  const findProblem = (target) => {
    const button = target.closest("button:not([data-e2-mode])");
    return button && (button.classList.contains("is-warning") ? "warnings" : "error");
  };
  el.addEventListener("click", ({ target }) => {
    const what = findProblem(target);
    if (what) onShow(what);
    else if (target.closest("[data-e2-mode]")) e2Mode.choose();
  });
  attachCopyMenu(el, (target) => {
    const what = findProblem(target);
    return what && { label: what === "error" ? "Copy Error" : "Copy Warnings", text: getText(what) };
  });
  setInterval(update, INTERVAL);
  return { update };
}
