// js/starfall_editor.js
// Starfall code with the colors of StarfallEx for other projects, as editor.js for E2: it loads nothing of E2, of Lua or of Starfall itself and does not run
// the code. The page also needs css/expression2/e2_editor.css and after it css/starfall/starfall_editor.css, "npm run build:starfall" makes one file of them.
//
//   import { highlightStarfall, CodeEditor } from "./js/starfall_editor.js";
//   document.querySelector("pre.e2-code.starfall-theme").innerHTML = highlightStarfall(`print("Hello")`);
//   const editor = new CodeEditor(document.getElementById("editor"), { code: `print("Hello")` });

import { CodeEditor as CodeField } from "./ui/editor/field/code_editor.js";
import { STARFALL_FIELD } from "./ui/editor/starfall/starfall_field.js";

export { highlightStarfall } from "./ui/editor/starfall/syntax_starfall.js";

/** See ui/editor/field/code_editor.js for its options. */
export class CodeEditor extends CodeField {
  /** @param {HTMLElement} element @param {object} [options] */
  constructor(element, options) {
    super(element, { language: STARFALL_FIELD, ...options });
  }
}

// Suggestions and the window "Starfall Helper" are options with files of their own: starfall_editor_completion.js and starfall_editor_helper.js.
