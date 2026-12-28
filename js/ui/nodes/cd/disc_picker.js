// js/ui/nodes/cd/disc_picker.js
// Window "Insert Disc" of a drive in the scene: discs of the circuit, those with data and blank ones. A click puts one of them in.

import { ALX_DISC_TYPES } from "../../../libs/alx_pc/drives.js";
import { getDiscGeometry } from "../../../libs/cd/disc.js";
import { closeOnBackdrop, createDialog, drawHeader, openDialog } from "../../common/dialog.js";
import { escapeHtml } from "../../common/escape_html.js";
import { BLANK_DISC, drawDiscEntry } from "./disc_entries.js";
import { loadDisc, loadDiscList } from "./disc_loader.js";

const TEMPLATE = `
  ${drawHeader({ icon: "disc", title: "Insert Disc", tone: "memory" })}
  <div class="window-body cd-library disc-picker-list"></div>
  <footer class="window-footer">
    <span class="window-message" role="status"></span>
    <button type="button" data-close="">Cancel</button>
  </footer>
`;

/** @typedef {{ disc: object }|{ name: string, settings: object, memory: Map<string, number[]>|null }} PickedDisc disc: one of the circuit, or else a new one */

/** @param {{ library: import("./saved_library.js").SavedLibrary }} page */
export function createDiscPicker({ library }) {
  let ui = null;
  let siteDiscs = []; // see loadDiscList()
  let state = null; // { discs, findMisfit, picked, isLoading } of the window that is open

  /** Titles and entries of all groups. */
  const getGroups = () => [
    ["In the circuit", state.discs],
    ["My discs", library.get("discs").map((entry) => ({ ...entry, key: `my:${entry.name}` }))],
    ["ALX PC", siteDiscs],
    ["Blank discs", [BLANK_DISC, ...ALX_DISC_TYPES, ...library.get("templates")]]
  ].filter(([, entries]) => entries.length);

  const show = () => {
    ui.list.innerHTML = getGroups().map(([title, entries], group) => `<h3>${title}</h3>` + entries.map((entry, index) => (
      drawDiscEntry(entry, { item: `${group}:${index}`, problem: state.findMisfit(getDiscGeometry(entry.settings).radius) })
    )).join("")).join("");
    if (state.isLoading) for (const button of ui.list.querySelectorAll("button")) button.disabled = true;
  };

  const showMessage = (text, { isError = false } = {}) => {
    ui.message.textContent = text;
    ui.message.classList.toggle("is-info", !isError);
  };

  const pick = async ({ name, settings, disc, key, file }) => {
    const target = state;
    if (disc || !key) {
      target.picked = disc ? { disc } : { name, settings, memory: null };
      ui.dialog.close("apply");
      return;
    }
    target.isLoading = true;
    show();
    showMessage(`Loading ${name}...`);
    let memory = null, error = "";
    try {
      memory = file ? (await loadDisc(file)).memory : await library.loadDiscData(name);
    } catch (err) {
      error = err?.message || String(err);
    }
    if (state !== target) return; // the window was closed
    if (memory) {
      target.picked = { name, settings, memory };
      ui.dialog.close("apply");
      return;
    }
    target.isLoading = false;
    show();
    showMessage(error, { isError: true });
  };

  const build = () => {
    const dialog = createDialog("window disc-picker", "Insert Disc", TEMPLATE);
    ui = {
      dialog,
      drive: dialog.querySelector(".window-title small"),
      list: dialog.querySelector(".disc-picker-list"),
      message: dialog.querySelector(".window-message")
    };
    closeOnBackdrop(dialog);
    ui.list.addEventListener("click", ({ target }) => {
      const { item } = target.closest("[data-item]")?.dataset ?? {};
      if (!item) return;
      const [group, index] = item.split(":").map(Number);
      pick(getGroups()[group][1][index]);
    });
    library.subscribe(() => {
      if (state) show();
    });
  };

  const updateSiteDiscs = async () => {
    try {
      siteDiscs = (await loadDiscList()).map((entry) => ({ ...entry, key: `site:${entry.file}` }));
    } catch (err) {
      console.warn("No list of discs with data:", err);
      return;
    }
    if (state && !state.isLoading) show();
  };

  return {
    /**
     * @param {object} options
     * @param {string} options.driveName
     * @param {import("./disc_entries.js").DiscEntry[]} options.discs of the circuit, each with its entity as `disc`
     * @param {(radius: number) => string} options.findMisfit why the drive cannot take a disc, ""
     * @returns {Promise<PickedDisc|null>} null: cancelled
     */
    async open({ driveName, discs, findMisfit }) {
      if (!ui) build();
      const own = { discs, findMisfit, picked: null, isLoading: false };
      state = own;
      ui.drive.innerHTML = escapeHtml(driveName);
      showMessage("");
      show();
      const closed = openDialog(ui.dialog);
      ui.list.scrollTop = 0;
      updateSiteDiscs();
      await closed;
      state = null;
      return own.picked;
    }
  };
}
