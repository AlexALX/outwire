// js/ui/common/passed_code.js
// "Open in Editor" of the nodes page gives a code to the editor page, which takes it when it opens. That page is for one language at a time.

const NAME = "language"; // in the address
/** By the folders of the languages, see CodeLanguage. key: in localStorage */
const PAGES = {
  expression2: { address: "./editor.html", key: "e2_editor_draft_v1" },
  starfall: { address: `./editor.html?${NAME}=starfall`, key: "starfall_editor_draft_v1" }
};

/** The address of the editor page for a language. @param {string} folder of the language */
export const getEditorPage = (folder) => PAGES[folder].address;

/** The folder of the language that an address of the editor page asks for. @param {string} search of the address, with its "?" */
export const readEditorPage = (search) => (new URLSearchParams(search).get(NAME) === "starfall" ? "starfall" : "expression2");

/**
 * @typedef {object} PassedCode
 * @property {string} code
 * @property {string} chipName what it is called without a file
 * @property {string} path of its file, "": it is from none
 * @property {boolean} isDirty the code is not saved
 */

/** It fails if the browser has no room for it. @param {PassedCode} passed @param {string} folder of its language */
export function passCode({ code, chipName, path, isDirty }, folder) {
  localStorage.setItem(PAGES[folder].key, JSON.stringify({ code, chipName, path, isDirty }));
}

/** @param {string} folder of the language @returns {PassedCode|null} null: there is none. Nobody gets it twice */
export function takePassedCode(folder) {
  const { key } = PAGES[folder];
  try {
    const passed = JSON.parse(localStorage.getItem(key));
    localStorage.removeItem(key);
    if (typeof passed?.code !== "string") return null;
    const { code, chipName, path, isDirty } = passed;
    return { code, chipName: String(chipName || "untitled"), path: typeof path === "string" ? path : "", isDirty: Boolean(isDirty) };
  } catch {
    return null;
  }
}
