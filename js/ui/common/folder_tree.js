// js/ui/common/folder_tree.js
// Lists with folders: what is in them only has a path such as "a/b/name", folders are what stands before a "/" there. A folder is written
// with "/" at its end.

import { escapeHtml } from "./escape_html.js";
import { drawIcon } from "./icons.js";

/** The folders around something: "a/b/c.txt" -> ["a/", "a/b/"]. */
export function getFolders(path) {
  const names = path.split("/").slice(0, -1);
  return names.map((_name, index) => `${names.slice(0, index + 1).join("/")}/`);
}

/** The last part of a path. */
export const getPathEnd = (path) => path.split("/").pop();

/** What the user has typed as a path: no spaces around the names in it, and none of them is empty or something like "..". */
export const cleanFolderPath = (text) =>
  String(text ?? "").replace(/\s+/g, " ").split("/").map((name) => name.trim()).filter((name) => /[^.]/.test(name)).join("/");

const createFolder = () => ({ items: [], folders: new Map(), count: 0 });

/**
 * @template {{ path: string }} T
 * @param {T[]} items
 * @param {{ drawItem: (item: T) => string, isOpen: (folder: string) => boolean, prefix?: string, drawButtons?: (folder: string) => string }} options
 *   prefix: before all folders, for a list with several trees. drawButtons: what is at the end of the line of a folder
 * @returns {string} HTML with a <details data-folder> for each folder. What is beside folders stands before them, both are sorted by name
 */
export function drawFolderTree(items, { drawItem, isOpen, prefix = "", drawButtons = () => "" }) {
  const root = createFolder();
  for (const item of items) {
    let folder = root;
    for (const name of item.path.split("/").slice(0, -1)) {
      if (!folder.folders.has(name)) folder.folders.set(name, createFolder());
      folder = folder.folders.get(name);
      folder.count += 1;
    }
    folder.items.push(item);
  }
  const draw = (folder, path) => {
    const drawn = folder.items.sort((a, b) => a.path.localeCompare(b.path)).map(drawItem);
    for (const [name, child] of [...folder.folders].sort(([a], [b]) => a.localeCompare(b))) {
      const childPath = `${path}${name}/`;
      drawn.push(`
      <details data-folder="${escapeHtml(childPath)}"${isOpen(childPath) ? " open" : ""}>
        <summary>${drawIcon("down")}<span>${escapeHtml(name)}</span><small>${child.count}</small>${drawButtons(childPath)}</summary>
        <div>${draw(child, childPath)}</div>
      </details>`);
    }
    return drawn.join("");
  };
  return draw(root, prefix);
}

/**
 * Tells when the user opens or closes a folder of a list.
 * @param {HTMLElement} list
 * @param {(folder: string) => boolean} isOpen as the list was drawn
 * @param {(folder: string, isOpen: boolean) => void} onToggle
 */
export function watchFolders(list, isOpen, onToggle) {
  // "toggle" does not bubble, and it also comes after an open folder was drawn
  list.addEventListener("toggle", ({ target }) => {
    const { folder } = target.dataset;
    if (folder !== undefined && target.open !== isOpen(folder)) onToggle(folder, target.open);
  }, true);
}
