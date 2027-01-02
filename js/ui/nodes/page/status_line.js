// js/ui/nodes/page/status_line.js
// The line at the bottom of the page: whether the ticks run, how much is in the circuit, and chips with errors.

import { drawE2Mode } from "../../common/e2_mode.js";
import { escapeHtml } from "../../common/escape_html.js";

const INTERVAL = 500; // ms, chips fail at any time

const USUAL_TIP = "Right click: menu. Tab: add. F: show everything";
const BOARD_TIP = "Delete: only the board. Shift+Delete: with all that is on it";

const count = (number, name) => `<span>${number} ${name}${number === 1 ? "" : "s"}</span>`;

/**
 * @param {object} options
 * @param {HTMLElement} options.el
 * @param {object} options.view ReteWorldView
 * @param {object} options.clock of the world
 * @param {import("./view_settings.js").ViewSettings} options.settings
 * @param {(id: string) => void} options.showNode
 * @param {import("../../common/e2_mode.js").E2Mode} options.e2Mode
 */
export function createStatusLine({ el, view, clock, settings, showNode, e2Mode }) {
  let shownHtml = "";

  const update = () => {
    if (!settings.get("status")) return;
    const { world, selectedIds } = view;
    const chips = [...world.entities.values()].filter((entity) => entity.constructor.capabilities?.codeEditor);
    const broken = chips.filter(({ lastError }) => lastError);
    const html = `
      <span class="${clock.isRunning ? "is-running" : "is-paused"}">${clock.isRunning ? "Running" : "Paused"}</span>
      ${count(view.getCanvasEntities().length, "node")}${count(world.wires.size, "wire")}${count(chips.length, "chip")}
      ${broken.length ? `<button type="button" data-node="${escapeHtml(broken[0].id)}" data-hint="Show the chip">
        ${broken.length} ${broken.length === 1 ? "error" : "errors"}</button>` : ""}
      ${drawE2Mode(e2Mode)}
      ${selectedIds.size ? `<span>${selectedIds.size} selected</span>` : ""}
      <span class="status-line-tip">${view.getSelectedBoards().length ? BOARD_TIP : USUAL_TIP}</span>`;
    if (html !== shownHtml) el.innerHTML = shownHtml = html;
  };

  el.onclick = (e) => {
    if (e.target.closest("[data-e2-mode]")) e2Mode.choose();
    const { node } = e.target.closest("[data-node]")?.dataset ?? {};
    if (node) showNode(node);
  };
  setInterval(update, INTERVAL);
  settings.watch(update);
  e2Mode.watch(update);

  return { update };
}
