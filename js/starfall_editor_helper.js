// js/starfall_editor_helper.js
// The Starfall Helper, a window with all functions, methods, hooks and directives, an option of the editor in starfall_editor.js for other projects. The
// page also needs starfall_editor_helper.css, which "npm run build:starfall" makes, see scripts/helper_styles.mjs.
//
//   import { CodeEditor } from "./js/starfall_editor.js";
//   import { createStarfallHelper } from "./js/starfall_editor_helper.js";
//   const helper = createStarfallHelper({ isForGame: true, hasCompletion: false });
//   const editor = new CodeEditor(element, { helper }); // F1 and Ctrl+Q
//   button.addEventListener("click", () => helper.open(editor));
//
// With suggestions the window also has the switch for them: createCompletion(helper.completion), without hasCompletion.

export { createStarfallHelper } from "./ui/editor/assist/starfall_helper.js";
