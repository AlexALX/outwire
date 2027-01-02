// js/ui/common/e2_mode.js
// What runs E2: the code of this project, or the original code of Wiremod, see js/wiremod/. The nodes page has one switch for its whole circuit with the screens and the
// CD parts, the editor page one for its chip. The browser remembers both. Blueprints do not know about it, they work in both ways.

import { closeOnBackdrop, createDialog, drawHeader, openDialog } from "./dialog.js";
import { SavedSettings } from "./saved_settings.js";

/**
 * What a page says about it.
 * @typedef {object} E2ModeKind
 * @property {string} storageKey in localStorage
 * @property {string} title of the window @property {string} note below it
 * @property {string} legend @property {string} original what the original code does here
 * @property {string[]} warnings @property {string} restart what a change does @property {string} button
 * @property {string} switchNote in the menu "View"
 * @property {{ own: string, original: string }} hints of the button in the status line
 */

/** @type {E2ModeKind} */
export const CIRCUIT_MODE = Object.freeze({
  storageKey: "e2nodes.e2",
  title: "What Runs the Circuit",
  note: "For the whole circuit",
  legend: "Chips and Components",
  original: `The unchanged Lua code of Wiremod, to check how a circuit behaves in the game. It runs all E2 chips, and
    EGP Screens, EGP HUDs, Wire, Text, Digital and Console Screens, CD Disks, CD Locks, CD Rays, Constant Values, Buttons, Indicators,
    Two-way Radios, DHDDs, Plugs, Sockets, Keyboards, Data Transferers and Satellite Dishes. Everything else stays as it is.`,
  warnings: [
    "<strong>The original code is about 10 times slower.</strong> Big chips take seconds to start, and a busy circuit can slow down the page.",
    `Screens get only as much data in a second as in the game, so big pictures need a while. Functions of the
      game that Outwire does not have, such as those for weapons, stop a chip with an error.`
  ],
  restart: `All of them start again: E2 chips lose their variables, and EGP Screens are cleared. Settings, discs and hard
      drives stay as they are.`,
  button: "Restart Circuit",
  switchNote: "Its Lua code runs E2 chips, screens and some components, about 10 times slower",
  hints: {
    own: "The code of this project runs all chips and components",
    original: "The Lua code of Wiremod runs the E2 chips, the screens, the parts of CD drives and many other components, about 10 times slower"
  }
});

/** @type {E2ModeKind} */
export const CHIP_MODE = Object.freeze({
  storageKey: "e2editor.e2",
  title: "What Runs the Chip",
  note: "For all codes on this page",
  legend: "Compiler and Functions",
  original: "The unchanged Lua code of Wiremod with its compiler, to check how a code behaves in the game.",
  warnings: [
    "<strong>The original code is about 10 times slower.</strong> Lua takes more than a second to start, and big chips take seconds too.",
    "Functions of the game that Outwire does not have, such as those for weapons, stop a chip with an error."
  ],
  restart: "The chip starts again and loses its variables. Your codes and files stay as they are.",
  button: "Apply",
  switchNote: "Its Lua code compiles and runs the chip, about 10 times slower",
  hints: {
    own: "The compiler and the functions of this project run the chip",
    original: "The Lua code of Wiremod compiles and runs the chip, about 10 times slower"
  }
});

const drawWindow = ({ title, note, legend, original, warnings, restart, button }) => `
  ${drawHeader({ icon: "chip", title, note })}
  <form class="window-form" id="e2ModeForm" method="dialog">
    <fieldset>
      <legend>${legend}</legend>
      <label class="window-choice">
        <input type="radio" name="mode" value="own" />
        <span>Outwire<small>The code of this project, made for the browser. Fast.</small></span>
      </label>
      <label class="window-choice">
        <input type="radio" name="mode" value="original" />
        <span>Original Wiremod (slow)<small>${original}</small></span>
      </label>
    </fieldset>
    <p class="window-note" data-tone="warn" data-no-lua><strong>This browser cannot run the original code:</strong> it has no support of WebAssembly with
      exceptions, or it is switched off. Newer browsers have it.</p>
    ${warnings.map((text) => `<p class="window-note" data-tone="warn" data-with-lua>${text}</p>`).join("")}
    <p class="window-note" data-with-lua>${restart}</p>
  </form>
  <footer class="window-footer">
    <button type="button" data-close="">Cancel</button>
    <button type="submit" class="primary" form="e2ModeForm" value="apply">${button}</button>
  </footer>`;

/** @param {E2ModeKind} kind @param {boolean} canRun can this browser run the original code? @returns {Promise<boolean|null>} null: nothing changes */
async function askMode(kind, isOriginal, canRun) {
  const dialog = createDialog("window e2-mode-modal", kind.title, drawWindow(kind));
  closeOnBackdrop(dialog);
  const { mode } = dialog.querySelector("form").elements, apply = dialog.querySelector("[value=apply]");
  const update = () => { apply.disabled = (mode.value === "original") === isOriginal; };
  dialog.querySelector("[value=original]").disabled = !canRun;
  for (const note of dialog.querySelectorAll(canRun ? "[data-no-lua]" : "[data-with-lua]")) note.remove();
  mode.value = isOriginal ? "original" : "own";
  dialog.addEventListener("change", update);
  update();
  const closed = openDialog(dialog);
  dialog.querySelector(":checked").focus();
  const isApplied = (await closed) === "apply", isChosen = mode.value === "original";
  dialog.remove();
  return isApplied && isChosen !== isOriginal ? isChosen : null;
}

/** The button of a status line that says what runs. Only a site with the original code has something to choose. @param {E2Mode} mode @returns {string} HTML */
export function drawE2Mode({ kind, isThere, isOriginal }) {
  const name = isOriginal ? "Original Wiremod" : "Outwire", hint = kind.hints[isOriginal ? "original" : "own"];
  if (!isThere && !isOriginal) return `<span data-hint="${hint}">${name}</span>`;
  return `<button type="button" data-e2-mode="${isOriginal ? "original" : "own"}" data-hint="${hint}&#10;Click to change it">${name}</button>`;
}

/** Its switch in a menu "View". @param {E2Mode} mode @returns {import("./view_menu.js").MenuSwitch} */
export const getE2Switch = ({ kind }) => ({ id: "originalE2", title: "Original Wiremod (slow)", note: kind.switchNote });

/** The switch is only there if the site has the original code. @param {ReturnType<import("./view_menu.js").createViewMenu>} menu @param {E2Mode} mode */
export function attachE2Switch({ el, update }, mode) {
  const button = el.querySelector("[data-switch=originalE2]");
  mode.watch(() => {
    button.hidden = !mode.isThere;
    if (!mode.canRun) button.querySelector("small").textContent = "This browser cannot run it: no WebAssembly with exceptions";
    update();
  });
}

export class E2Mode {
  #settings;
  #listeners = new Set();
  #setOriginal;
  /** Does this site have the original code? Without it nothing of the choice is shown. */
  isThere = false;
  /** Can this browser run it? If not the window with the choice says why. */
  canRun;
  isOriginal;

  /**
   * @param {object} options
   * @param {E2ModeKind} options.kind
   * @param {boolean} options.canRun see canRunLua()
   * @param {(isOriginal: boolean) => Promise<void>} options.setOriginal restarts all that it runs
   */
  constructor({ kind, canRun, setOriginal }) {
    this.kind = kind;
    this.#settings = new SavedSettings({ storageKey: kind.storageKey, defaults: { isOriginal: false } });
    this.canRun = canRun;
    this.isOriginal = canRun && this.#settings.get("isOriginal"); // chips can come before it is known whether the files are there
    this.#setOriginal = setOriginal;
  }

  /** It is known now whether the site has the files. */
  async setThere(isThere) {
    this.isThere = isThere;
    if (!isThere && this.isOriginal) await this.#change(false); // the setting stays, the files may come back
    this.#tell();
  }

  /** Opens the window with the choice. */
  async choose() {
    const isOriginal = await askMode(this.kind, this.isOriginal, this.canRun);
    if (isOriginal === null) return;
    this.#settings.set({ isOriginal });
    await this.#change(isOriginal);
  }

  async #change(isOriginal) {
    this.isOriginal = isOriginal;
    this.#tell();
    await this.#setOriginal(isOriginal);
  }

  /** @param {() => void} listener called after every change, and once now */
  watch(listener) {
    this.#listeners.add(listener);
    listener();
  }

  #tell() {
    for (const listener of this.#listeners) listener();
  }
}
