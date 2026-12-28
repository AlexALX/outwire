// js/ui/editor/page/view_settings.js
// What the page of the editor shows and how big its text is.

import { readSettings, SavedSettings, TEXT_SIZES } from "../../common/saved_settings.js";
import { SIDE_RANGE } from "../../common/side_pane.js";

const SIZES = Object.keys(TEXT_SIZES);
const KIND = Object.freeze({
  storageKey: "e2editor.view",
  defaults: {
    library: true, // the panel at the left
    output: true, // the panel with the console, the chat and the rest
    below: false, // it is below the code and not beside it
    status: true,
    uiText: "m",
    codeText: "m",
    tab: "all", // of the library
    outputTab: "console",
    outputWidth: 40, // percent of the page while it is beside the code
    outputHeight: 38 // and while it is below it
  },
  choices: { uiText: SIZES, codeText: SIZES, tab: ["all", "saved"], outputTab: ["console", "chat", "vars", "tokens", "ast"] },
  ranges: { outputWidth: SIDE_RANGE, outputHeight: SIDE_RANGE }
});

export const readViewSettings = (text) => readSettings(text, KIND);

export class ViewSettings extends SavedSettings {
  constructor() {
    super(KIND);
  }
}
