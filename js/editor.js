// js/editor.js
// E2 code with the colors of the game for other projects, the only file that they have to import for it. It does
// not run the code, that is index.js, so it is small. The page also needs css/expression2/e2_editor.css.
//
//   import { highlightE2, CodeEditor } from "./js/editor.js";
//   document.querySelector("pre.e2-code").innerHTML = highlightE2(`print("Hello")`);
//   const editor = new CodeEditor(document.getElementById("editor"), { code: `print("Hello")` });

import { E2_FIELD } from "./ui/editor/expression2/e2_field.js";
import { CodeEditor as CodeField } from "./ui/editor/field/code_editor.js";

export { highlightE2 } from "./ui/editor/expression2/syntax_e2.js";

/** See ui/editor/field/code_editor.js for its options. */
export class CodeEditor extends CodeField {
  /** @param {HTMLElement} element @param {object} [options] */
  constructor(element, options) {
    super(element, { language: E2_FIELD, ...options });
  }
}

// What is not red, each one is { types, functions, constants }: E2_NAMES is all of Wiremod and used by default,
// E2JS_NAMES is only what this project can run. Others are made of them or are lists from a server:
//
//   highlightE2(code, E2JS_NAMES);
//   new CodeEditor(element, { names: { ...E2_NAMES, functions: [...E2_NAMES.functions, "myFunction"] } });
export { E2_NAMES, E2JS_NAMES } from "./ui/editor/expression2/e2_names.js";

// Suggestions while the user types and the window "E2 Helper" are options with files of their own, as they are as big as all of the editor:
// editor_completion.js and editor_helper.js.
