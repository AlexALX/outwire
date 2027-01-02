// js/ui/editor/files/import_files.js
// The button "Import" of both editors: a .txt file opens in a tab, and of a .zip file or of the chips in an AdvDupe2 file the user
// chooses what to save or to open.

import { decodeDupe, isDupeFile } from "../../../libs/advdupe2.js";
import { isZip, readZip } from "../../../libs/zip.js";
import { E2_LANGUAGE } from "../languages/e2_language.js";
import { getFileName } from "./code_files.js";
import { getDupeNote, listDupedCodes } from "./dupe_codes.js";
import { saveForeignFiles } from "./file_questions.js";
import { cleanForeignPath, compareWithFiles } from "./foreign_files.js";
import { createPickFilesModal } from "./pick_files_modal.js";

/**
 * All codes in a zip file. It fails if one of them is damaged.
 * @param {Uint8Array} bytes @param {import("../languages/e2_language.js").CodeLanguage} language
 * @returns {Promise<{ path: string, code: string }[]>} no two with the same path
 */
export async function readZippedCodes(bytes, language = E2_LANGUAGE) {
  const found = readZip(bytes).filter(({ path }) => /[^/]\.(txt|e2|lua)$/i.test(path) && !path.startsWith("__MACOSX/")); // macOS adds copies
  const decoder = new TextDecoder();
  const list = await Promise.all(found.map(async ({ path, read }) => ({ path: cleanForeignPath(path, language), code: decoder.decode(await read()) })));
  return [...new Map(list.map((file) => [file.path.toLowerCase(), file])).values()];
}

/**
 * @param {object} options
 * @param {import("./code_files.js").CodeFiles} options.files
 * @param {import("../tabs/editor_tabs.js").EditorTabs} options.tabs
 * @param {object} options.names see highlightE2()
 * @param {(note: string, open: () => Promise<boolean>) => Promise<unknown>} options.openTab shows something in a tab, and then the note
 * @param {(text: string) => void} options.showNote
 * @param {(text: string) => void} options.showError
 * @param {import("./kept_dupe.js").KeptDupe} options.keptDupe gets the AdvDupe2 file, so that it can be exported again
 */
export function createFileImport({ files, tabs, names, openTab, showNote, showError, keptDupe }) {
  const modals = {};

  /** Opens the main files of chips. What they include stays closed, it would be too many tabs. @param {string[]} paths */
  async function openMains(paths) {
    if (paths.length) await openTab("", () => tabs.openFiles(paths.toReversed())); // the first one is shown
  }

  /** Opens codes that are from no file. Those that are the same as here are opened as the files that they are. */
  async function openForeign(chosen, name, { source, label }) {
    const same = chosen.filter(({ state }) => state === "same").map(({ path }) => path).toReversed();
    const codes = chosen.filter(({ state }) => state !== "same").toReversed().map(({ path, code, label: codeLabel }) => ({
      title: `${path ? getFileName(path) : codeLabel} (${label})`, origin: path, note: getDupeNote(codeLabel ?? path, name), code, isDirty: true
    }));
    const steps = [...(same.length ? [() => tabs.openFiles(same)] : []), ...(codes.length ? [() => tabs.openCodes(codes)] : [])];
    if (chosen[0].state === "same") steps.reverse(); // the first one is shown
    await openTab(codes.length ? `These are codes from the ${source}. They are from no file until you save them` : "", async () => {
      let isShown = false;
      for (const open of steps) isShown = await open();
      return isShown;
    });
  }

  /**
   * Asks which codes the user wants to have, if some are not the same as here.
   * @param {string} name of the imported file
   * @param {{ path: string, code: string, isMain?: boolean, chips?: string[], label?: string }[]} codes
   * @param {{ source: string, label: string, saveNote?: string }} kind label: what tabs with these codes have in their titles
   * @returns {Promise<{ list: import("./foreign_files.js").ForeignFile[], saved: Map<object, string> }|null>} saved: those of the list that are
   *   files now, with their paths. null: the user wants none of them
   */
  async function importCodes(name, codes, { source, label, saveNote }) {
    await files.loadList().catch(() => {}); // without the site there are only the files of the user
    const list = await compareWithFiles(codes, files);
    if (list.every(({ state }) => state === "same")) {
      await openMains(list.filter(({ isMain }) => isMain).map(({ path }) => path));
      showNote(`There is nothing to import from "${name}": ${list.length === 1 ? "you have the same file" : `you have the same ${list.length} files`} here`);
      return { list, saved: new Map() };
    }
    modals[source] ??= createPickFilesModal({ names, language: files.language, title: "Import", icon: "open", source, mainAction: "save", saveNote });
    const { action, chosen } = await modals[source].open(name, list) ?? {};
    if (action === "save") {
      const others = chosen.filter(({ state }) => state !== "same");
      const saved = new Map();
      const { text, isError } = others.length
        ? await saveForeignFiles(files, others, { onSaved: (path, file) => saved.set(file, path) }) ?? {}
        : { text: "Nothing is saved: what you have chosen is the same here", isError: false };
      if (!text) return null;
      const getPath = (file) => saved.get(file) ?? (file.state === "same" ? file.path : "");
      if (!isError) await openMains(chosen.filter((file) => file.isMain && getPath(file)).map(getPath));
      (isError ? showError : showNote)(text);
      return { list, saved };
    }
    if (action !== "open") return null;
    await openForeign(chosen, name, { source, label });
    return { list, saved: new Map() };
  }

  async function importZip(name, bytes) {
    const codes = await readZippedCodes(bytes, files.language);
    if (!codes.length) throw new Error("there are no .txt files in it");
    await importCodes(name, codes, { source: "zip file", label: "zip" });
  }

  async function importDupe(name, bytes) {
    const dupe = decodeDupe(bytes), { language } = files, codes = listDupedCodes(dupe, language);
    if (!codes.length) throw new Error(`there are no ${language.title} chips with a code in this AdvDupe2 file`);
    const imported = await importCodes(name, codes, { source: "AdvDupe2 file", label: "AdvDupe2", saveNote: "Those of the chips are opened in tabs too" });
    if (!imported) return;
    const { list, saved } = imported, known = {};
    for (const file of list) if (file.path && file.state !== "unknown") known[file.path.toLowerCase()] = file.local;
    for (const [file, path] of saved) known[path.toLowerCase()] = file.code;
    const { current } = keptDupe, isSameDupe = current?.name === name && current.bytes.length === bytes.length && bytes.every((byte, i) => byte === current.bytes[i]);
    const paths = { ...(isSameDupe ? current.paths : {}), ...Object.fromEntries([...saved].filter(([file]) => !file.path).map(([file, path]) => [file.label, path])) };
    await keptDupe.keep({ name, bytes, chips: language.dupes.listChips(dupe).length, paths, known });
  }

  return {
    /** @param {File} file that the user has picked */
    async open(file) {
      const { name } = file;
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (isDupeFile(bytes)) await importDupe(name, bytes);
        else if (isZip(bytes) || /\.zip$/i.test(name)) await importZip(name, bytes);
        else {
          const code = new TextDecoder().decode(bytes);
          await openTab(`Imported "${name}"`, () => tabs.openCode({ title: name, note: `Imported from ${name}`, code, isDirty: true }));
        }
      } catch (err) {
        showError(`"${name}" is not imported: ${err?.message || err}`);
      }
    }
  };
}
