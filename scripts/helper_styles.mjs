// The styles of the E2 Helper for other projects, see vite.config.e2.js. On our pages the window gets its look from three files, there it has
// to come alone: all of them are in one, and @scope keeps them away from the rest of the page.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const FILES = ["base.css", "window.css", "expression2/e2_editor_helper.css"];

/** @param {string} root folder of the project @returns {string} CSS that needs only the variables of e2_editor.css */
export function makeHelperStyles(root) {
  const styles = FILES.map((name) => readFileSync(join(root, "css", name), "utf8").replace(/\r\n/g, "\n").trim()).join("\n\n")
    .replace(/^:root \{/gm, ":scope {") // the page may have variables with the same names
    .replace(/^\* \{/gm, ":scope,\n* {")
    .replace(/\.(?:window|helper-modal)(?![\w-])/g, ":scope"); // in @scope a class only finds what is inside of the window
  return `@scope (.helper-modal) {\n${styles}\n}\n`;
}
