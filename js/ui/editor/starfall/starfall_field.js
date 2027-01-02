// js/ui/editor/starfall/starfall_field.js
// The same as ../expression2/e2_field.js for Starfall.

import { findIncludePath } from "./include_files.js";
import { highlightStarfall } from "./syntax_starfall.js";

/** A FieldLanguage of ../field/code_layer.js. */
export const STARFALL_FIELD = Object.freeze({ title: "Starfall", highlight: highlightStarfall, theme: "starfall-theme", findIncludePath });
