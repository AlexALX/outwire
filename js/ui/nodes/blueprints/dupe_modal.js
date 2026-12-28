// js/ui/nodes/blueprints/dupe_modal.js
// The window "Import AdvDupe2": what of a file of the game works here, before it becomes a circuit.

import { getHostedIds } from "../../../circuit/blueprint.js";
import { readFileCircuit } from "../../../circuit/dupe/dupe_file.js";
import { closeOnBackdrop, createDialog, drawHeader, openDialog } from "../../common/dialog.js";
import { escapeHtml } from "../../common/escape_html.js";

const TITLE = "Import AdvDupe2";
const MAX_WIRES = 5; // that are listed

const TEMPLATE = `
  ${drawHeader({ icon: "open", title: TITLE })}
  <div class="window-body dupe-summary"></div>
  <label class="window-switch dupe-props">
    <span>Props without wires <small></small></span>
    <input name="withProps" type="checkbox" />
  </label>
  <footer class="window-footer">
    <button type="button" data-close="">Cancel</button>
    <button type="button" data-close="insert" data-hint="Adds it to the circuit on the canvas">Insert</button>
    <button type="button" class="primary" data-close="open" data-hint="Instead of the circuit on the canvas">Open</button>
  </footer>`;

const DRIVE_PARTS = ["gmod_wire_cd_ray", "gmod_wire_cd_lock", "gmod_wire_hydraulic"];

/** @param {string} title @param {{ title: string, count: number }[]} items @param {string} note */
const drawGroup = (title, items, note) => (items.length ? `
  <section>
    <h3>${title}</h3>
    ${note && `<p>${note}</p>`}
    <ul>${items.map((item) => `<li>${escapeHtml(item.title)}${item.count > 1 ? ` <b>${item.count}</b>` : ""}</li>`).join("")}</ul>
  </section>` : "");

/**
 * What the window says about a dupe.
 * @param {import("../../../circuit/dupe/dupe_circuit.js").DupeSummary} summary
 * @param {{ id: string, className: string, dupeInfo?: object }[]} records of its blueprint
 * @returns {string} HTML
 */
export function drawDupeSummary({ known, foreign, wires, lostWires }, records) {
  const notes = [];
  if (known.some(({ title }) => title === "Expression 2")) notes.push("Chips start as after an upload, without the variables that they had in the game.");
  const inDrives = getHostedIds(records);
  if (records.some(({ id, className }) => DRIVE_PARTS.includes(className) && !inDrives.has(id))) {
    notes.push("Some parts of a CD drive do not make a drive that could read a disc, and they do not move here on their own. A CD Drive from the library does.");
  }
  if (lostWires.length) {
    const more = lostWires.length - MAX_WIRES;
    notes.push(`Wires of ports that do not exist here get lost: ${escapeHtml(lostWires.slice(0, MAX_WIRES).join(", "))}${more > 0 ? ` and ${more} more` : ""}.`);
  }
  notes.push("The circuit keeps the file, so that you can export it for the game again with what you change here.");
  const isEmpty = !known.length && !foreign.length;
  return `${isEmpty ? "<p>There are only props without wires in it.</p>" : ""}
    ${drawGroup("Works here", known, "")}
    ${drawGroup("Only cards", foreign, "They are not known here. Their cards keep the wires and show what is saved with them, and you can set their outputs by hand.")}
    ${isEmpty ? "" : `<p>${wires} ${wires === 1 ? "wire" : "wires"}. ${notes.join(" ")}</p>`}`;
}

/** @param {Map<string, Function>} entityClasses */
export function createDupeModal(entityClasses) {
  let dialog = null;

  return {
    /**
     * @param {object} dupe see isDupe() @param {{ name: string, bytes: Uint8Array }} dupeFile where it comes from
     * @param {string} name of the circuit
     * @returns {Promise<{ action: "open"|"insert", blueprint: object }|null>} null: cancelled
     */
    async open(dupe, dupeFile, name) {
      if (!dialog) {
        dialog = createDialog("window dupe-modal", TITLE, TEMPLATE);
        closeOnBackdrop(dialog);
      }
      const find = (selector) => dialog.querySelector(selector), box = find("[name=withProps]");
      let blueprint = null;
      const update = () => {
        const result = readFileCircuit(dupe, { ...dupeFile, withProps: box.checked }, entityClasses, name);
        ({ blueprint } = result);
        find(".dupe-summary").innerHTML = drawDupeSummary(result.summary, blueprint.entities);
        const { props } = result.summary;
        find(".dupe-props").hidden = !props;
        find(".dupe-props small").textContent = `${props} of them. They do nothing here, but E2 can find them`;
        for (const action of ["insert", "open"]) find(`[data-close=${action}]`).disabled = !blueprint.entities.length;
      };
      box.checked = false;
      box.onchange = update;
      find(".window-title small").textContent = name;
      update();
      const action = await openDialog(dialog);
      return action ? { action, blueprint } : null;
    }
  };
}
