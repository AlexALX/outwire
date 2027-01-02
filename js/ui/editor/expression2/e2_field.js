// js/ui/editor/expression2/e2_field.js
// What a text field for E2 has to know, without the files around it. ../starfall/starfall_field.js is the same for Starfall.

import { findIncludePath } from "./include_files.js";
import { highlightE2 } from "./syntax_e2.js";

/** A FieldLanguage of ../field/code_layer.js. */
export const E2_FIELD = Object.freeze({ title: "E2", highlight: highlightE2, theme: "", findIncludePath });
