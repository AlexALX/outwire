// js/ui/editor/files/file_questions.js
// What both editors ask about files: where to save a code, and whether one may go away.

import { askConfirm, askText } from "../../common/ask_modal.js";
import { cleanPath, suggestPath } from "./code_files.js";

/** @typedef {import("./code_files.js").CodeFiles} CodeFiles */

/**
 * Asks where to save a code, and once more if there is something already.
 * @param {CodeFiles} files
 * @param {string} suggested path
 * @returns {Promise<string>} "": nowhere
 */
export async function askForPath(files, suggested) {
  const text = await askText({
    title: "Save File", label: files.language.includeHint, value: suggested.replace(/\.txt$/i, ""), apply: "Save", icon: "disk"
  });
  const path = cleanPath(text, files.language.completePath);
  const file = path && files.find(path);
  if (!file) return path;
  const isOriginal = file.state === "site";
  const isSure = await askConfirm({
    title: "Replace File?",
    text: isOriginal
      ? `"${file.path}" is a file of the site. Yours will be used instead of it, also by codes that include it. You can go back to the original at any time.`
      : `There is a file "${file.path}" already, it will be replaced.`,
    apply: "Replace", icon: "disk", isDanger: !isOriginal
  });
  return isSure ? file.path : "";
}

/**
 * Asks to save files that the code of a chip includes: it reads them as they are saved.
 * @param {string[]} names @param {string} action what comes after it, "Run" or "Upload" @returns {Promise<boolean>}
 */
export const askToSaveIncludes = (names, action) => askConfirm({
  title: names.length === 1 ? "Save the File First?" : `Save ${names.length} Files First?`,
  text: `Changes in ${names.map((name) => `"${name}"`).join(", ")} are not saved. A chip reads the files that it includes as they are saved.`,
  apply: `Save and ${action}`,
  icon: "disk"
});

/** Names for a question, not more than anybody would read. */
export function listNames(names, max = 8) {
  const shown = names.slice(0, max).map((name) => `"${name}"`).join(", ");
  return names.length > max ? `${shown} and ${names.length - max} more` : shown;
}

/**
 * Saves codes that come from somewhere else under their paths, instead of the files here.
 * @param {CodeFiles} files
 * @param {import("./foreign_files.js").ForeignFile[]} chosen
 * @param {{ suggested?: string, onSaved?: (path: string, file: import("./foreign_files.js").ForeignFile) => void }} [options] suggested: path
 *   for a code that has none, those from an AdvDupe2 file are called as their chip
 * @returns {Promise<{ text: string, isError: boolean }|null>} what is said about it, null: the user has changed their mind
 */
export async function saveForeignFiles(files, chosen, { suggested = "", onSaved = () => {} } = {}) {
  const own = chosen.filter(({ path, state }) => state !== "same" && path && ![undefined, "site"].includes(files.find(path)?.state));
  if (own.length && !await askConfirm({
    title: own.length === 1 ? "Replace Your File?" : `Replace ${own.length} of Your Files?`,
    text: `Yours will be lost: ${listNames(own.map(({ path }) => path))}.`, apply: "Replace", icon: "disk", isDanger: true
  })) return null;
  const saved = [];
  try {
    for (const file of chosen) {
      const path = file.path || await askForPath(files, file.label ? suggestPath(file.label) : suggested);
      if (!path) continue;
      await files.save(path, file.code);
      saved.push(path);
      onSaved(path, file);
    }
  } catch (err) {
    return { text: `Saved ${saved.length} of ${chosen.length} files: ${err?.message || err}`, isError: true };
  }
  if (!saved.length) return null;
  return { text: saved.length === 1 ? `Saved "${saved[0]}"` : `Saved ${saved.length} files in this browser`, isError: false };
}

/** Removes a file of the user if they are sure. @param {CodeFiles} files @returns {Promise<string>} what was done, "": nothing */
export async function removeFile(files, path) {
  const file = files.find(path);
  if (!file || file.state === "site") return "";
  const isOwn = file.state === "own";
  const isSure = await askConfirm(isOwn
    ? { title: "Delete File?", text: `"${file.path}" will be deleted from this browser.`, apply: "Delete", icon: "trash", isDanger: true }
    : { title: "Back to the Original?", text: `Your changes in "${file.path}" will be deleted, and the file of the site is used again.`, apply: "Delete Changes", icon: "back", isDanger: true });
  if (!isSure) return "";
  await files.remove(file.path);
  return isOwn ? `Deleted "${file.path}" from this browser` : `"${file.path}" is the file of the site again`;
}
