// js/editor_completion.js
// Suggestions while the user types and the arguments of functions, an option of the editor in editor.js for other projects. The page also
// needs css/expression2/e2_editor_completion.css. The descriptions of Wiremod (300 KB) are only loaded with the first suggestion.
//
//   import { CodeEditor } from "./js/editor.js";
//   import { createCompletion } from "./js/editor_completion.js";
//   new CodeEditor(element, { completion: createCompletion({ isForGame: true }) }); // also functions that only the game has

import { createCompletion as create } from "./ui/editor/assist/auto_completion.js";
import { e2Assist } from "./ui/editor/expression2/e2_assist.js";

/** See ui/editor/assist/auto_completion.js for its options. @param {object} [options] */
export const createCompletion = (options) => create({ assist: e2Assist, ...options });
