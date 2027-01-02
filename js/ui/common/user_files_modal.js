// js/ui/common/user_files_modal.js
// Window "Files and Sounds": what the browser keeps for chips, see js/platform/user_files.js. The user adds files here that fileLoad() and
// soundPlay() find, and gets back what chips have written.

import { DATA_TYPES, MAX_LOAD_KB, SOUND_TYPES } from "../../libs/files.js";
import { createZip } from "../../libs/zip.js";
import { createActionMenu } from "./action_menu.js";
import { askConfirm, askText } from "./ask_modal.js";
import { attachContextMenu } from "./context_menu.js";
import { closeOnBackdrop, createDialog, drawHeader, formatSize, openDialog, pickFiles } from "./dialog.js";
import { escapeHtml } from "./escape_html.js";
import { drawFolderTree, getFolders, getPathEnd, watchFolders } from "./folder_tree.js";
import { drawIcon } from "./icons.js";
import { addLocalNote } from "./local_note.js";
import { pickSaveTarget, saveBlob } from "./save_file.js";
import { showFile } from "./user_file_preview.js";
import { cleanPath, fromDrop, fromFiles, KINDS, preparePicked } from "./user_files_input.js";

const TITLE = "Files and Sounds";
const MAX_LOAD = MAX_LOAD_KB * 1024;
const MAX_LISTED = 5;
const TEXTS = {
  files: {
    title: "E2 files", types: DATA_TYPES, archive: "e2files.zip",
    note: "What fileLoad() reads and chips write, like the folder data/e2files of the game.",
    empty: "No files yet. Drop files, folders or a .zip here."
  },
  starfall: {
    title: "Starfall files", types: DATA_TYPES, archive: "sf_filedata.zip",
    note: "What file.read() reads in Starfall chips and what they write, like the folder data/sf_filedata of the game.",
    empty: "No files yet. Drop files, folders or a .zip here."
  },
  sounds: {
    title: "Sounds", types: SOUND_TYPES, archive: "sound.zip",
    note: "What soundPlay() plays, like the folder sound of the game: its music goes to music/. The sounds of Wiremod are built in.",
    empty: "No sounds yet. Drop .wav, .mp3 or .ogg files, folders or a .zip here."
  }
};

/** Where the files of a list can go too: chips of E2 and of Starfall do not see the files of each other, as in the game. */
const OTHER_KIND = { files: "starfall", starfall: "files" };

const TEMPLATE = `
  ${drawHeader({ icon: "folder", title: TITLE, note: "For the chips in this browser" })}
  <div class="user-files-top">
    <div class="segments" role="group" aria-label="What the list shows">
      ${Object.entries(TEXTS).map(([kind, { title }]) => `<button type="button" data-kind-tab="${kind}">${title} <small></small></button>`).join("")}
    </div>
    <p class="window-note" data-about-kind></p>
    <p class="leave-warning">Blueprints do <strong>not</strong> contain these files: whoever gets a circuit from you has to add them too.</p>
  </div>
  <div class="user-files-list"></div>
  <footer class="window-footer">
    <span class="window-message" role="status"></span>
    <button type="button" class="ghost" data-action="saveAll" data-hint="All of this list as a .zip file">${drawIcon("save")}Download All</button>
    <button type="button" data-action="addFolder">Add Folder</button>
    <button type="button" class="primary" data-action="add">Add Files</button>
  </footer>`;

const drawButton = (action, icon, label) => `<button type="button" class="ghost window-square" data-action="${action}" data-hint="${label}" aria-label="${label}">${drawIcon(icon)}</button>`;

function drawFile({ path, fullPath, size, isUnsaved }, isTooBig) {
  const problem = isUnsaved ? "The browser has no room for it: it is lost when the page is closed"
    : isTooBig ? `fileLoad() only reads files up to ${MAX_LOAD_KB / 1024} MB` : "";
  return `
    <div class="user-file" data-path="${escapeHtml(fullPath)}">
      <button type="button" class="ghost" data-action="show" data-hint="${escapeHtml(path)}"><span>${escapeHtml(getPathEnd(path))}</span></button>
      <small${problem ? ` class="is-problem" data-hint="${problem}"` : ""}>${formatSize(size)}</small>
      ${drawButton("rename", "edit", "Rename or move")}${drawButton("save", "save", "Download")}${drawButton("remove", "trash", "Delete")}
    </div>`;
}

const drawFolderButtons = () => `<span class="user-files-folder">${drawButton("addTo", "plus", "Add files to this folder")}${drawButton("removeFolder", "trash", "Delete the folder")}</span>`;

const countFiles = (count) => `${count} file${count === 1 ? "" : "s"}`;
const listNames = (paths) => paths.slice(0, MAX_LISTED).map((path) => `"${getPathEnd(path)}"`).join(", ") + (paths.length > MAX_LISTED ? ` and ${paths.length - MAX_LISTED} more` : "");
const describeError = (err) => (err?.name === "QuotaExceededError" ? "The browser has no more room for this site." : String(err?.message || err));

/**
 * @param {object} userFiles UserFiles of js/platform/user_files.js
 * @param {() => string[]} [getKinds] the lists that it shows
 * @param {() => string[]} [getTargets] the lists that files can be copied to, also if it does not show them
 */
export function createUserFilesModal(userFiles, getKinds = () => ["files", "sounds"], getTargets = getKinds) {
  let ui = null;
  let kind = "files";
  let isBusy = false;
  const openFolders = new Set(); // with the root before them

  const listFiles = (of = kind) => {
    const { root } = KINDS[of];
    return userFiles.list(root).map((file) => ({ ...file, path: file.path.slice(root.length), fullPath: file.path }));
  };

  /** @param {string} text @param {""|"ok"|"warn"|"error"} [tone] */
  function showMessage(text, tone = "") {
    ui.message.textContent = text;
    if (tone === "error") delete ui.message.dataset.tone;
    else ui.message.dataset.tone = tone;
  }

  function draw() {
    const kinds = getKinds();
    if (!kinds.includes(kind)) [kind] = kinds; // the page for Starfall does not have the first one
    const files = listFiles(), { scrollTop } = ui.list, { root } = KINDS[kind];
    for (const tab of ui.tabs) {
      tab.hidden = !kinds.includes(tab.dataset.kindTab);
      tab.setAttribute("aria-pressed", String(tab.dataset.kindTab === kind));
      tab.querySelector("small").textContent = listFiles(tab.dataset.kindTab).length || "";
    }
    ui.note.textContent = TEXTS[kind].note;
    ui.list.innerHTML = files.length ? drawFolderTree(files, {
      drawItem: (file) => drawFile(file, kind === "files" && file.size > MAX_LOAD),
      isOpen: (folder) => openFolders.has(folder),
      prefix: root,
      drawButtons: drawFolderButtons
    }) : `<p class="user-files-empty">${TEXTS[kind].empty}</p>`;
    ui.list.scrollTop = scrollTop;
    for (const button of ui.dialog.querySelectorAll("[data-action]")) button.disabled = isBusy;
    if (!files.length) ui.saveAll.disabled = true;
  }

  /** Only one thing after another, and its error is shown. */
  async function run(action) {
    if (isBusy) return;
    isBusy = true;
    showMessage("");
    draw();
    try {
      await action();
    } catch (err) {
      showMessage(describeError(err), "error");
    }
    isBusy = false;
    draw();
  }

  /** @param {string[]} paths of new files @returns {Promise<boolean>} whether they may replace those that are there */
  async function askReplace(paths) {
    const known = paths.filter((path) => userFiles.find(path));
    return !known.length || askConfirm({
      title: known.length === 1 ? "Replace the File?" : `Replace ${known.length} Files?`, text: `Here already: ${listNames(known)}.`, apply: "Replace", isDanger: true
    });
  }

  /** @param {import("./user_files_input.js").PickedFile[]} picked @param {string} [folder] of UserFiles */
  const add = (picked, folder = KINDS[kind].root) => run(async () => {
    showMessage("Reading...");
    const { files, refused } = await preparePicked(picked, { kind, folder: folder.slice(KINDS[kind].root.length) });
    if (!await askReplace(files.map(({ path }) => path))) {
      showMessage("");
      return;
    }
    await userFiles.add(files, (done) => showMessage(`Added ${done} of ${files.length}...`));
    if (folder !== KINDS[kind].root) openFolders.add(folder);
    const added = files.length ? `Added ${countFiles(files.length)}.` : "";
    const skipped = refused.length ? `Left out, as files of this type are not allowed here: ${listNames(refused)}.` : "";
    showMessage([added, skipped].filter(Boolean).join(" "), refused.length ? "warn" : "ok");
  });

  /** Not in run(): not every browser says that its window was closed without a file. */
  async function pickAndAdd(folder, options) {
    const accept = options ? "" : [...TEXTS[kind].types, "zip"].map((type) => `.${type}`).join(",");
    const picked = fromFiles(await pickFiles(accept, options));
    if (picked.length) await add(picked, folder);
  }

  async function show(path) {
    let bytes = null;
    await run(async () => { bytes = await readFile(path); });
    if (bytes) await showFile({ name: getPathEnd(path), bytes });
  }

  const askRemove = (paths, title, text) => run(async () => {
    if (!await askConfirm({ title, text, apply: "Delete", icon: "trash", isDanger: true })) return;
    await userFiles.remove(paths);
  });

  async function readFile(path) {
    const bytes = await userFiles.readBytes(path);
    if (!bytes) throw new Error(`"${path}" is not there any more`);
    return bytes;
  }

  const rename = (path) => run(async () => {
    const { root, isAllowed } = KINDS[kind];
    const answer = await askText({ title: "Rename or Move", label: "Path, with \u201c/\u201d between folders", value: path.slice(root.length), apply: "Rename" });
    if (answer === null) return;
    const name = cleanPath(answer);
    if (!name || !isAllowed(name)) throw new Error(`"${answer}" cannot be used: it needs a type at its end that is allowed here, such as .${TEXTS[kind].types[0]}`);
    if (root + name !== path) await userFiles.rename(path, root + name);
  });

  /**
   * Copies or moves a file, or all files of a folder, to the same place in the other list.
   * @param {string} path of UserFiles, that of a folder has "/" at its end
   */
  const transfer = (path, isMove) => run(async () => {
    const { root } = KINDS[kind], other = OTHER_KIND[kind], toOther = (from) => KINDS[other].root + from.slice(root.length);
    const files = path.endsWith("/") ? userFiles.list(path) : [userFiles.find(path)].filter(Boolean);
    if (!files.length) throw new Error(`"${path}" is not there any more`);
    if (!await askReplace(files.map((file) => toOther(file.path)))) return;
    await userFiles.add(files.map((file) => ({ path: toOther(file.path), size: file.size, read: () => readFile(file.path) })),
      (done) => showMessage(`${isMove ? "Moved" : "Copied"} ${done} of ${files.length}...`));
    // A chip may have written more into one of them meanwhile, that is not in the copy
    const changed = files.filter((file) => (userFiles.find(file.path)?.updatedAt ?? file.updatedAt) !== file.updatedAt).map((file) => file.path);
    if (isMove) await userFiles.remove(files.map((file) => file.path).filter((from) => !changed.includes(from)));
    for (const folder of getFolders(path.slice(root.length))) openFolders.add(KINDS[other].root + folder);
    const what = files.length === 1 ? `"${getPathEnd(files[0].path)}"` : countFiles(files.length);
    const where = getKinds().includes(other) ? "" : `, which the editor for ${other === "starfall" ? "Starfall" : "E2"} shows`;
    const left = isMove && changed.length ? ` Still here too, as a chip has just written them: ${listNames(changed)}.` : "";
    showMessage(`${isMove ? "Moved" : "Copied"} ${what} to "${TEXTS[other].title}"${where}.${left}`, left ? "warn" : "ok");
  });

  const copyText = (text) => run(async () => {
    await navigator.clipboard.writeText(text).catch(() => { throw new Error("The browser does not allow to copy"); });
    showMessage(`Copied "${text}".`, "ok");
  });

  /** The lines of the menu for a file or a folder. */
  function getMenuItems({ path: fullPath, folder }) {
    const items = [], other = OTHER_KIND[kind], from = fullPath ?? folder;
    if (fullPath) {
      const path = fullPath.slice(KINDS[kind].root.length), name = getPathEnd(path); // the path is what fileLoad() and soundPlay() get
      items.push({ title: "Copy Name", icon: "copy", run: () => copyText(name) });
      if (path !== name) items.push({ title: "Copy Path", icon: "copy", run: () => copyText(path) });
    }
    if (from && getTargets().includes(other)) {
      const title = other === "starfall" ? "Starfall Files" : "E2 Files";
      items.push(null,
        { title: `Copy to ${title}`, icon: "file", run: () => transfer(from, false) },
        { title: `Move to ${title}`, icon: "forward", run: () => transfer(from, true) });
    }
    return items;
  }

  /** The window of the browser needs the click, so it comes before anything is read. */
  const download = (fileName, getBytes) => run(async () => {
    const target = await pickSaveTarget({ fileName, id: "e2-file" });
    if (target === null) return;
    showMessage("Reading...");
    await saveBlob(new Blob([await getBytes()], { type: "application/octet-stream" }), fileName, target);
    showMessage("");
  });

  const packAll = async () => {
    const files = [];
    for (const { path, fullPath, updatedAt } of listFiles()) files.push({ path, content: await readFile(fullPath), date: new Date(updatedAt) });
    return createZip(files);
  };

  const actions = {
    add: () => pickAndAdd(),
    addFolder: () => pickAndAdd(undefined, { isFolder: true }),
    addTo: ({ folder }) => pickAndAdd(folder),
    saveAll: () => download(TEXTS[kind].archive, packAll),
    show: ({ path }) => show(path),
    rename: ({ path }) => rename(path),
    save: ({ path }) => download(getPathEnd(path), () => readFile(path)),
    remove: ({ path }) => askRemove([path], "Delete the File?", `"${getPathEnd(path)}" is deleted from this browser.`),
    removeFolder: ({ folder }) => {
      const paths = userFiles.list(folder).map(({ path }) => path);
      askRemove(paths, "Delete the Folder?", `"${folder.slice(0, -1).split("/").pop()}" is deleted from this browser with ${countFiles(paths.length)}.`);
    }
  };

  function build() {
    const dialog = createDialog("window user-files-modal", TITLE, TEMPLATE);
    addLocalNote(dialog.querySelector(".leave-warning"), "beforebegin");
    closeOnBackdrop(dialog);
    const find = (selector) => dialog.querySelector(selector);
    ui = {
      dialog, list: find(".user-files-list"), message: find(".window-message"), note: find("[data-about-kind]"),
      tabs: dialog.querySelectorAll("[data-kind-tab]"), saveAll: find("[data-action=saveAll]")
    };
    find("[data-action=addFolder]").hidden = !("webkitdirectory" in document.createElement("input"));
    for (const tab of ui.tabs) tab.onclick = () => {
      if (isBusy) return;
      kind = tab.dataset.kindTab;
      ui.list.scrollTop = 0;
      showMessage("");
      draw();
    };
    watchFolders(ui.list, (folder) => openFolders.has(folder), (folder, isOpen) => (isOpen ? openFolders.add(folder) : openFolders.delete(folder)));
    dialog.addEventListener("click", (e) => {
      const action = e.target.closest("[data-action]")?.dataset.action;
      if (!action) return;
      e.preventDefault(); // a button of a folder does not open it
      actions[action]({ path: e.target.closest("[data-path]")?.dataset.path, folder: e.target.closest("[data-folder]")?.dataset.folder });
    });

    const menu = createActionMenu();
    dialog.append(menu.el);
    attachContextMenu(ui.list, (target, place) => {
      const { path, folder } = target.closest("[data-path], summary")?.closest("[data-path], [data-folder]")?.dataset ?? {};
      const items = isBusy ? [] : getMenuItems({ path, folder });
      if (items.length) menu.open(items, place);
      return items.length > 0;
    });
    dialog.addEventListener("close", () => menu.close());

    const isFiles = (e) => e.dataTransfer?.types.includes("Files");
    dialog.addEventListener("dragover", (e) => {
      if (!isFiles(e)) return;
      e.preventDefault();
      dialog.classList.add("is-dropping");
    });
    dialog.addEventListener("dragleave", (e) => {
      if (!dialog.contains(e.relatedTarget)) dialog.classList.remove("is-dropping");
    });
    dialog.addEventListener("drop", (e) => {
      if (!isFiles(e)) return;
      e.preventDefault();
      dialog.classList.remove("is-dropping");
      if (isBusy) return;
      const folder = e.target.closest("[data-folder]")?.dataset.folder;
      fromDrop(e.dataTransfer).then((picked) => picked.length && add(picked, folder), (err) => showMessage(describeError(err), "error"));
    });
    userFiles.subscribe(() => {
      if (dialog.open) draw();
    });
  }

  return {
    async open() {
      if (!ui) build();
      if (!isBusy) showMessage("");
      const closed = openDialog(ui.dialog);
      draw();
      await userFiles.ready;
      draw();
      return closed;
    }
  };
}
