// js/ui/nodes/blueprints/export_circuit_modal.js
// The window "Export AdvDupe2" of the nodes page: the file that the circuit was made of, with what the user has changed since then. A circuit
// without such a file becomes a new one.

import { listDupeChanges } from "../../../circuit/dupe/dupe_export.js";
import { encodeDupe } from "../../../libs/advdupe2.js";
import { closeOnBackdrop, createDialog, drawHeader, openDialog } from "../../common/dialog.js";
import { escapeHtml } from "../../common/escape_html.js";
import { drawIcon } from "../../common/icons.js";

/** @typedef {import("../../../circuit/dupe/dupe_export.js").DupeChanges} DupeChanges */

const TITLE = "Export AdvDupe2";
const MAX_TAGS = 24; // of a group, nobody reads more of them

/** In the order of the window. isOff: it is not chosen at first */
const GROUPS = Object.freeze({
  codes: { title: "Codes of chips", note: "Changed chips start without their old variables" },
  settings: { title: "Settings", note: "Also names and the outputs Entity and Wirelink" },
  wires: { title: "Wires and plugs", note: "Between what the file has already" },
  added: { title: "New nodes", note: "With all of their wires, on a plate beside the build" },
  removed: { title: "Removed nodes", note: "They disappear from the build together with their welds" },
  memory: { title: "Data of HDDs and discs", note: "It also changes while the circuit runs", isOff: true }
});

const TEMPLATE = `
  ${drawHeader({ icon: "package", title: TITLE })}
  <div class="window-body dupe-changes"></div>
  <footer class="window-footer">
    <button type="button" data-close="">Cancel</button>
    <button type="button" class="primary" data-close="export">${drawIcon("save")}Export</button>
  </footer>`;

/** @typedef {import("../../../circuit/dupe/dupe_export.js").Change} Change */

/** Changes that say the same are only one, with their number. @param {Change[]} changes */
const countChanges = (changes) => [...Map.groupBy(changes, ({ title, note }) => `${title}\n${note}`).values()]
  .map((same) => ({ title: same[0].title, note: same[0].note, count: same.length }));

/** @param {Change[]} changes */
function drawTags(changes) {
  let tags = countChanges(changes);
  // Of many new nodes only the kinds are worth to know
  if (tags.length > MAX_TAGS && changes[0].kind) tags = countChanges(changes.map(({ kind }) => ({ title: kind, note: "" }))).sort((a, b) => b.count - a.count);
  const more = tags.slice(MAX_TAGS).reduce((sum, { count }) => sum + count, 0);
  const drawTag = ({ title, note, count }) => `<li>${escapeHtml(title)}${count > 1 ? ` <b>×${count}</b>` : ""}${note ? ` <small>${escapeHtml(note)}</small>` : ""}</li>`;
  return `<ul>${tags.slice(0, MAX_TAGS).map(drawTag).join("")}${more ? `<li><small>and ${more} more</small></li>` : ""}</ul>`;
}

/** What nobody should be surprised by in the game. @param {DupeChanges} changes */
function drawWarning({ isNew, groups: { added }, drives }) {
  const flat = isNew ? "The whole circuit will be flat (2D)" : `${added.length === 1 ? "The new node" : `The ${added.length} new nodes`} will be flat (2D)`;
  const reason = isNew ? "It does not come from an AdvDupe2 file, so nobody knows places for its parts in 3D." : "The file has no places in 3D for what you have added here.";
  return `
    <section class="dupe-warning">
      <h3>Experimental</h3>
      <p>You may get something else than you expect. Keep your original, and check the result in the game.</p>
      ${added.length ? `<p><strong>${flat}.</strong> ${reason} Everything new lies on a plate, as on this page.${drives ? " Only CD drives get their real shape." : ""}</p>` : ""}
    </section>`;
}

/** The same reason is there only once. @param {Change[]} skipped */
const drawSkipped = (skipped) => [...Map.groupBy(skipped, ({ note }) => note)]
  .map(([note, changes]) => `<p>${escapeHtml(note)}</p>${drawTags(changes.map(({ title }) => ({ title, note: "" })))}`).join("");

/** Has the scene a plate of its own? Not a group: it only says where new nodes stand. @param {DupeChanges} changes */
const drawSceneSwitch = ({ scene }) => (scene ? `
  <label class="window-switch">
    <span>Export with the scene <b>${scene}</b><small>What is in the scene moves to a plate of its own, which stands upright above the plate of the circuit</small></span>
    <input type="checkbox" name="scene" checked />
  </label>` : "");

const HIDE_WIRES = `
  <label class="window-switch">
    <span>Hide wires<small>All wires of the file work, but nobody sees them. Only cables stay visible</small></span>
    <input type="checkbox" name="hideWires" />
  </label>`;

/** @param {DupeChanges} changes @returns {string} HTML */
export function drawDupeChanges(changes) {
  const { isNew, groups, skipped } = changes;
  const used = Object.entries(GROUPS).filter(([id]) => groups[id].length);
  const note = isNew
    ? `A new file with ${groups.added.length} components and their wires:`
    : used.length ? "The original file stays as it is, only what you choose here gets into the new one."
      : "Nothing has changed: you get the same file as you have opened.";
  const drawGroup = ([id, { title, note: text, isOff }]) => `
    <section>
      <label class="window-switch">
        <span>${title} <b>${groups[id].length}</b><small>${text}</small></span>
        <input type="checkbox" name="group" value="${id}" ${isOff ? "" : "checked"} />
      </label>
      ${id === "added" ? drawSceneSwitch(changes) : ""}
      <details ${groups[id].length <= 12 ? "open" : ""}><summary>${drawIcon("down")}What is in it</summary>${drawTags(groups[id])}</details>
    </section>`;
  return `${drawWarning(changes)}
    ${skipped.length ? `<section class="dupe-skipped"><h3>Not in the file</h3>${drawSkipped(skipped)}</section>` : ""}
    <p>${note}</p>
    ${isNew ? drawTags(groups.added) : used.map(drawGroup).join("")}
    <section>${isNew ? drawSceneSwitch(changes) : ""}${HIDE_WIRES}</section>`;
}

/** The game only takes files that are called like that, also if the original one was JSON. */
const toDupeName = (name) => `${name.replace(/\.(?:txt|json|zip)$/i, "")}.txt`;

/**
 * @param {object} options
 * @param {import("../../../circuit/circuit_world.js").CircuitWorld} options.world
 * @param {object} options.boxes see listDupeChanges()
 * @param {(file: { fileName: string, getBytes: () => Promise<Uint8Array> }) => Promise<string|null>} options.saveFile
 */
export function createExportCircuitModal({ world, boxes, saveFile }) {
  let dialog = null;

  return {
    /** Asks what gets into the file and saves it. It fails if that does not work. @param {string} name of a new file */
    async open(name) {
      const file = world.dupeFile, changes = listDupeChanges(world, file, boxes);
      if (!dialog) {
        dialog = createDialog("window dupe-changes-modal", TITLE, TEMPLATE);
        closeOnBackdrop(dialog);
      }
      const fileName = toDupeName(file?.name || name || "circuit");
      const body = dialog.querySelector(".dupe-changes"), apply = dialog.querySelector("[data-close=export]");
      dialog.querySelector(".window-title small").textContent = fileName;
      body.innerHTML = drawDupeChanges(changes);
      body.scrollTop = 0;
      apply.disabled = changes.isNew && !changes.groups.added.length;
      const sceneInput = body.querySelector("[name=scene]"), addedInput = body.querySelector("[value=added]");
      if (sceneInput && addedInput) addedInput.onchange = () => { sceneInput.disabled = !addedInput.checked; };
      if (await openDialog(dialog) !== "export") return;
      const chosen = new Set(changes.isNew ? ["added"] : [...body.querySelectorAll("[name=group]:checked")].map(({ value }) => value));
      const options = { withScene: Boolean(sceneInput?.checked), isWireHidden: body.querySelector("[name=hideWires]").checked };
      const isChanged = chosen.size > 0 || options.isWireHidden;
      await saveFile({
        fileName,
        // Without a change it is exactly the file that the user has opened, but JSON is not what the game opens
        getBytes: async () => (isChanged || !/\.txt$/i.test(file.name) ? encodeDupe(changes.apply(chosen, options)) : file.bytes)
      });
    }
  };
}
