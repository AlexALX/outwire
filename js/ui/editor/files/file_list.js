// js/ui/editor/files/file_list.js
// The list of files in the panel at the left, in their folders or as a search finds them.

import { escapeHtml } from "../../common/escape_html.js";
import { drawFolderTree } from "../../common/folder_tree.js";
import { drawIcon } from "../../common/icons.js";
import { matchesSearch } from "../../common/search.js";
import { getFileName } from "./code_files.js";

/** @typedef {import("./code_files.js").CodeFile} CodeFile */

/** The name of a file as its code says it. "": it says nothing that its path does not say. */
export function cleanName(name, path) {
  const text = String(name ?? "").trim();
  const withoutType = (file) => file.replace(/\.(txt|e2|lua)$/i, "").toLowerCase();
  const isPath = [path, getFileName(path)].some((file) => withoutType(file) === withoutType(text));
  return isPath || !/[\p{L}\d]/u.test(text) ? "" : text;
}

const pad = (number) => String(number).padStart(2, "0");

/** 2026-12-26 14:05 */
export function formatTime(time) {
  const date = new Date(time);
  if (!time || Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Whose file it is, as the page says it. "": the one of the site. @param {CodeFile["state"]} state */
export const describeState = (state) => ({
  own: "Your file",
  changed: "Changed by you",
  outdated: "Changed by you, the site has a newer original"
})[state] ?? "";

const ICONS = { site: "cube", own: "file", changed: "fileChanged", outdated: "fileOutdated" };

/** @param {CodeFile} file @param {string} note a small text behind the title */
function drawFile({ path, name, state, updatedAt }, note, { current, main }) {
  const file = escapeHtml(path), title = escapeHtml(cleanName(name, path) || getFileName(path));
  const time = formatTime(updatedAt), isMain = path === main;
  const hint = [file, describeState(state) || "Comes with the site", time && `Saved ${time}`, isMain && "The chip runs it"].filter(Boolean).join("&#10;");
  const button = `
  <button type="button" class="side-item${path === current ? " is-active" : ""}${isMain ? " is-main" : ""}" data-file="${file}" data-state="${state}" data-hint="${hint}">
    ${drawIcon(isMain ? "chip" : ICONS[state])}<span>${title}</span><small>${escapeHtml(note)}</small>
  </button>`;
  if (state === "site") return button;
  const more = state === "own" ? { action: "remove", icon: "trash", hint: "Delete it" }
    : { action: "compare", icon: "compare", hint: "Compare with the original" };
  return `
  <div class="saved-file">${button}
    <button type="button" class="saved-file-more" data-${more.action}="${file}" data-hint="${more.hint}" aria-label="${more.hint}: ${title}">${drawIcon(more.icon)}</button>
  </div>`;
}

/** What is behind the title of a file in its folder. */
const getNote = ({ name, path }) => cleanName(name, path) && getFileName(path);

const isFound = ({ path, name }, query) => matchesSearch(`${cleanName(name, path)} ${path}`, query);

/**
 * Files in their folders, or those that are searched for in one list.
 * @param {CodeFile[]} files
 * @param {{ query?: string, current?: string, main?: string, isOpen?: (folder: string) => boolean }} [state] current: path of the
 *   file in the editor, main: of the one that the chip runs, isOpen: gets the path of a folder with "/" at the end
 * @returns {string} HTML, "": nothing was found
 */
export function drawFiles(files, { query = "", current = "", main = "", isOpen = () => false } = {}) {
  if (query) {
    return files.filter((file) => isFound(file, query)).sort((a, b) => a.path.localeCompare(b.path))
      .map((file) => drawFile(file, file.path, { current, main })).join("");
  }
  // The main files of ALX PC are beside the folders with what they include, and stand before them
  return drawFolderTree(files, { drawItem: (file) => drawFile(file, getNote(file), { current, main }), isOpen });
}
