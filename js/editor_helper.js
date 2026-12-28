// js/editor_helper.js
// The E2 Helper, a window with all functions, events and constants, an option of the editor in editor.js for other projects. The page also
// needs e2_editor_helper.css, which "npm run build:e2" makes of css/base.css, css/window.css and css/expression2/e2_editor_helper.css.
//
//   import { CodeEditor } from "./js/editor.js";
//   import { createE2Helper } from "./js/editor_helper.js";
//   const helper = createE2Helper({ isForGame: true, hasCompletion: false });
//   const editor = new CodeEditor(element, { helper }); // F1 and Ctrl+Q
//   button.addEventListener("click", () => helper.open(editor));
//
// With suggestions the window also has the switch for them: createCompletion(helper.completion), without hasCompletion.

export { createE2Helper } from "./ui/editor/assist/e2_helper.js";
