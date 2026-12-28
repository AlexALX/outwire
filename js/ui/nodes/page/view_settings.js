// js/ui/nodes/page/view_settings.js
// What the page shows and how big its text is. The browser remembers all of it, the chat does it by itself (chat_window.js).

import { readSettings, SavedSettings, TEXT_SIZES } from "../../common/saved_settings.js";

/** The page has no room for its panels beside the canvas. A finger needs more of it than a mouse. */
export const NARROW = "(max-width: 760px), (max-width: 960px) and (pointer: coarse)";

const PANELS = ["library", "map", "inspector", "status"];
const BIG_PANELS = ["library", "inspector"]; // only one of them at the same time has room on a narrow page
const SIZES = Object.keys(TEXT_SIZES);
const KIND = Object.freeze({
  storageKey: "e2nodes.view",
  defaults: {
    library: true, // the panel at the left
    map: true,
    inspector: true,
    status: true,
    names: false, // of nodes instead of their ports when the canvas is far away
    inspectorWidth: 0, // pixels, 0: the usual one, which goes with the size of the text
    uiText: "m",
    cardText: "m",
    tab: "components", // of the library
    openFolders: "" // of the parts in the library, one in each line
  },
  choices: { uiText: SIZES, cardText: SIZES, tab: ["components", "nodes"] },
  ranges: { inspectorWidth: [0, 10000] } // nodes.css says how much of it the page allows
});

/** Ready-made layouts. docked: the chat is below the canvas, see setLayout() in chat_window.js. */
export const PRESETS = Object.freeze({
  tidy: { title: "Tidy", docked: false, view: { library: false, map: false, inspector: true, status: false } },
  workshop: { title: "Workshop", docked: true, view: { library: true, map: true, inspector: true, status: true } }
});

export const readViewSettings = (text) => readSettings(text, KIND);

export class ViewSettings extends SavedSettings {
  #openPanels = null; // of a narrow page: all of them are closed there at first, and nothing of it is saved. null: the page is wide

  constructor() {
    super(KIND);
  }

  get isNarrow() {
    return Boolean(this.#openPanels);
  }

  setNarrow(isNarrow) {
    if (isNarrow === this.isNarrow) return;
    this.#openPanels = isNarrow ? new Set() : null;
    super.set({}); // everybody has to look again
  }

  get(key) {
    return this.#openPanels && PANELS.includes(key) ? this.#openPanels.has(key) : super.get(key);
  }

  set(changes) {
    if (!this.#openPanels) {
      super.set(changes);
      return;
    }
    const rest = { ...changes };
    for (const key of PANELS.filter((panel) => panel in changes)) {
      delete rest[key];
      if (!changes[key]) this.#openPanels.delete(key);
      else {
        if (BIG_PANELS.includes(key)) for (const other of BIG_PANELS) this.#openPanels.delete(other);
        this.#openPanels.add(key);
      }
    }
    super.set(rest);
  }
}
