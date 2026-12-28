// js/ui/editor/files/updates_modal.js
// Window "Newer Originals": files of the site that the user has changed, and that the site has another version of since then. For each of
// them the user takes the new one or keeps the own one. Nothing is put together by itself: a program can break from that unnoticed.

import { askConfirm } from "../../common/ask_modal.js";
import { closeOnBackdrop, createDialog, drawHeader, openDialog } from "../../common/dialog.js";
import { drawIcon } from "../../common/icons.js";
import { getFileName } from "./code_files.js";
import { formatTime } from "./file_list.js";
import { listNames } from "./file_questions.js";
import { escapeHtml } from "../../common/escape_html.js";

/** Files that wait for a decision. @param {import("./code_files.js").CodeFiles} files */
export const listUpdates = (files) => files.list().filter(({ state }) => state === "outdated").sort((a, b) => a.path.localeCompare(b.path));

/**
 * @param {import("./code_files.js").CodeFiles} files
 * @param {string[]} paths
 * @param {"take"|"keep"} action take: the changes of the user are lost
 * @returns {Promise<{ text: string, isError: boolean }>} what is said about it. What the site does not give stays as it is
 */
export async function settleUpdates(files, paths, action) {
  let count = 0;
  const isOne = paths.length === 1, name = isOne ? `"${paths[0]}"` : `${paths.length} files`;
  for (const path of paths) {
    try {
      const versions = await files.getVersions(path); // fails without the site: then nothing may be deleted
      if (versions && action === "take") await files.remove(path);
      else if (versions) await files.acceptOriginal(path, versions.original);
      count += 1;
    } catch (err) {
      return { text: `${count} of ${paths.length} files are done, then "${path}": ${err?.message || err}`, isError: true };
    }
  }
  return { text: action === "take" ? `${name} ${isOne ? "is" : "are"} from the site again` : `Kept your changes in ${name}`, isError: false };
}

const TITLE = "Newer Originals";
const TEMPLATE = `
  ${drawHeader({ icon: "fileOutdated", title: TITLE, note: "The site has got new versions of files that you have changed" })}
  <div class="pick-bar">
    <span class="window-note"></span>
    <button type="button" class="ghost" data-action="all"></button>
  </div>
  <div class="pick-list"></div>
  <footer class="window-footer">
    <span class="window-message" role="alert"></span>
    <button type="button" data-close="">Later</button>
    <button type="button" data-action="keep" data-hint="Your files stay as they are, and these originals do not count as newer ones any more">Keep Mine</button>
    <button type="button" class="primary" data-action="take" data-hint="Your changes in these files are deleted">${drawIcon("back")}Take the New Ones</button>
  </footer>`;

const drawFile = ({ path, updatedAt }, isChecked) => `
  <div class="pick-file">
    <label data-hint="${escapeHtml(path)}">
      <input type="checkbox" value="${escapeHtml(path)}" ${isChecked ? "checked" : ""} />
      ${drawIcon("file")}<span>${escapeHtml(getFileName(path))}</span><small>${escapeHtml(path.split("/").slice(0, -1).join("/"))}</small>
    </label>
    <small class="pick-time">saved ${formatTime(updatedAt)}</small>
    <button type="button" data-compare="${escapeHtml(path)}" data-hint="What you have changed, and what the site has">${drawIcon("compare")}Compare</button>
  </div>`;

/**
 * @param {object} options
 * @param {import("./code_files.js").CodeFiles} options.files
 * @param {(path: string) => void} options.compareFile
 * @param {(text: string) => void} options.showNote what was done
 */
export function createUpdatesModal({ files, compareFile, showNote }) {
  const dialog = createDialog("window pick-modal updates-modal", TITLE, TEMPLATE);
  closeOnBackdrop(dialog);
  const find = (selector) => dialog.querySelector(selector), listEl = find(".pick-list"), messageEl = find(".window-message");
  const allBtn = find("[data-action=all]"), buttons = [find("[data-action=keep]"), find("[data-action=take]")];
  let unchecked = new Set(); // paths
  let isBusy = false;

  const getBoxes = () => [...listEl.querySelectorAll("input")];
  const getChosen = () => getBoxes().filter((box) => box.checked).map((box) => box.value);
  const update = () => {
    const boxes = getBoxes(), count = getChosen().length;
    unchecked = new Set(boxes.filter((box) => !box.checked).map((box) => box.value));
    allBtn.textContent = count === boxes.length ? "Select None" : "Select All";
    find(".window-note").textContent = `${count} of ${boxes.length} files are selected.`;
    for (const btn of buttons) btn.disabled = count === 0 || isBusy;
  };

  /** Files can go away one by one, by the window with their differences too. */
  function draw() {
    const list = listUpdates(files), { scrollTop } = listEl;
    if (!list.length) return dialog.close("");
    listEl.innerHTML = list.map((file) => drawFile(file, !unchecked.has(file.path))).join("");
    listEl.scrollTop = scrollTop;
    update();
  }

  async function settle(action) {
    const paths = getChosen();
    if (action === "take" && !await askConfirm({
      title: paths.length === 1 ? "Delete Your Changes?" : `Delete Your Changes in ${paths.length} Files?`,
      text: `The files of the site are used again: ${listNames(paths)}.`, apply: "Delete Changes", icon: "back", isDanger: true
    })) return;
    isBusy = true;
    messageEl.textContent = "";
    update();
    const { text, isError } = await settleUpdates(files, paths, action);
    isBusy = false;
    if (isError) messageEl.textContent = text;
    else showNote(text);
    if (dialog.open) update();
  }

  listEl.addEventListener("change", update);
  allBtn.addEventListener("click", () => {
    const isAll = getBoxes().every((box) => box.checked);
    for (const box of getBoxes()) box.checked = !isAll;
    update();
  });
  listEl.addEventListener("click", (e) => {
    const path = e.target.closest("[data-compare]")?.dataset.compare;
    if (path) compareFile(path);
  });
  for (const btn of buttons) btn.addEventListener("click", () => settle(btn.dataset.action));
  files.subscribe(() => {
    if (dialog.open) draw();
  });

  return {
    open() {
      if (!listUpdates(files).length) return;
      unchecked.clear();
      messageEl.textContent = "";
      const closed = openDialog(dialog);
      draw();
      return closed;
    }
  };
}
