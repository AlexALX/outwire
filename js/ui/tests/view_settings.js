// js/ui/tests/view_settings.js
// What the page of the tests shows and how big its text is.

import { readSettings, SavedSettings, TEXT_SIZES } from "../common/saved_settings.js";
import { SIDE_RANGE } from "../common/side_pane.js";

const SIZES = Object.keys(TEXT_SIZES);
const KIND = Object.freeze({
  storageKey: "e2tests.view",
  defaults: {
    library: true, // the panel at the left, with the search
    below: false, // the source of a test is below the list and not beside it
    status: true,
    uiText: "m",
    codeText: "m",
    sourceWidth: 45, // percent of the page while it is beside the list
    sourceHeight: 50 // and while it is below it
  },
  choices: { uiText: SIZES, codeText: SIZES },
  ranges: { sourceWidth: SIDE_RANGE, sourceHeight: SIDE_RANGE }
});

export const readViewSettings = (text) => readSettings(text, KIND);

export class ViewSettings extends SavedSettings {
  constructor() {
    super(KIND);
  }
}
