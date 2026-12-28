// js/ui/common/passed_code.js
// "Open in Editor" of the nodes page gives a code to the editor page, which takes it when it opens.

const KEY = "e2_editor_draft_v1"; // in localStorage

/**
 * @typedef {object} PassedCode
 * @property {string} code
 * @property {string} chipName what it is called without a file
 * @property {string} path of its file, "": it is from none
 * @property {boolean} isDirty the code is not saved
 */

/** It fails if the browser has no room for it. @param {PassedCode} passed */
export function passCode({ code, chipName, path, isDirty }) {
  localStorage.setItem(KEY, JSON.stringify({ code, chipName, path, isDirty }));
}

/** @returns {PassedCode|null} null: there is none. Nobody gets it twice */
export function takePassedCode() {
  try {
    const passed = JSON.parse(localStorage.getItem(KEY));
    localStorage.removeItem(KEY);
    if (typeof passed?.code !== "string") return null;
    const { code, chipName, path, isDirty } = passed;
    return { code, chipName: String(chipName || "untitled"), path: typeof path === "string" ? path : "", isDirty: Boolean(isDirty) };
  } catch {
    return null;
  }
}
