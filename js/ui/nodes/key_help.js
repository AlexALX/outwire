// js/ui/nodes/key_help.js

/** HTML of a sentence about keys for the inspector. Touch screens have none, there the menu does the same, see .key-help in nodes.css. */
export const drawKeyHelp = (html) => `<span class="key-help">${html}</span><span class="touch-help">A long press opens the menu.</span>`;
