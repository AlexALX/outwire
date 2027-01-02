// js/starfall_editor_completion.js
// Suggestions while the user types and the arguments of functions, an option of the editor in starfall_editor.js for other projects. The page also
// needs css/expression2/e2_editor_completion.css. The descriptions of StarfallEx (460 KB) are only loaded with the first suggestion.
//
//   import { CodeEditor } from "./js/starfall_editor.js";
//   import { createCompletion } from "./js/starfall_editor_completion.js";
//   new CodeEditor(element, { completion: createCompletion({ isForGame: true }) }); // also functions that only the game has

import { createCompletion as create } from "./ui/editor/assist/auto_completion.js";
import { starfallAssist } from "./ui/editor/starfall/starfall_assist.js";

/** See ui/editor/assist/auto_completion.js for its options. @param {object} [options] */
export const createCompletion = (options) => create({ assist: starfallAssist, ...options });
