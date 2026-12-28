// js/ui/editor/page/status_line.js
// The line at the bottom: does the chip run, how much it uses, and what the compiler has found.

import { describeLoad } from "../../../expression2/chip/quotas.js";
import { findErrorPlace, shortenError } from "../expression2/compiler_messages.js";
import { escapeHtml } from "../../common/escape_html.js";
import { attachCopyMenu } from "../../common/copy_menu.js";

const INTERVAL = 500; // ms, chips do something at any time

/** The error itself, the styles cut off what does not fit. */
function drawError(error, name) {
  const what = `Error${name && ` in ${name}`}`, action = findErrorPlace(error) ? "Click to go to this line" : "Click to show it in the console";
  return `<button type="button" class="is-error" data-hint="${escapeHtml(error)}. ${action}"><b>${escapeHtml(what)}:</b> ${escapeHtml(shortenError(error))}</button>`;
}

/**
 * @param {object} state
 * @param {import("../../../expression2/chip/chip.js").Chip} state.chip
 * @param {string} [state.name] of what was started, "": it is what the user sees
 * @param {string} state.error why there is nothing that could run, "": there is no error
 * @param {number|null} state.compileTime ms, only shown without an error, which needs the room
 * @param {number} state.warnings how many
 * @returns {string} HTML
 */
export function drawStatus({ chip, name = "", error, compileTime, warnings }) {
  const parts = [];
  if (chip.isRunning) {
    const { ops, cpu } = describeLoad(chip.context);
    parts.push(`<span class="is-running">Running${name && ` ${escapeHtml(name)}`}</span>`, `<span>${ops}</span>`, `<span>${cpu}</span>`);
  } else if (error) parts.push(drawError(error, name));
  else parts.push("<span>Stopped</span>");
  if (compileTime !== null && (chip.isRunning || !error)) parts.push(`<span>Compiled in ${compileTime < 1 ? "&lt; 1" : Math.round(compileTime)} ms</span>`);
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
 */
export function createStatusLine({ el, getState, onShow, getText }) {
  let shownHtml = "";
  const update = () => {
    const html = drawStatus(getState());
    if (html !== shownHtml) el.innerHTML = shownHtml = html;
  };
  const findProblem = (target) => {
    const button = target.closest("button");
    return button && (button.classList.contains("is-warning") ? "warnings" : "error");
  };
  el.addEventListener("click", ({ target }) => {
    const what = findProblem(target);
    if (what) onShow(what);
  });
  attachCopyMenu(el, (target) => {
    const what = findProblem(target);
    return what && { label: what === "error" ? "Copy Error" : "Copy Warnings", text: getText(what) };
  });
  setInterval(update, INTERVAL);
  return { update };
}
