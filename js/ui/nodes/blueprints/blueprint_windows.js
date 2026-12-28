// js/ui/nodes/blueprints/blueprint_windows.js
// Connects the windows of blueprints to the page: saves the circuit or a part of it, and opens or inserts what is saved.

import { exportBlueprint, readBlueprint } from "../../../circuit/blueprint.js";
import { blueprintFileName, encodeBlueprintFile, measureBlueprintFile, toFileNamePart } from "../../../circuit/blueprint_file.js";
import { countChips, linkCodes, loadLinkedCodes } from "../../../circuit/code_links.js";
import { askConfirm, showMessage } from "../../common/ask_modal.js";
import { moveCopy } from "../node_clipboard.js";
import { describeSaveError, getArchiveName, listSome } from "../saved_lists.js";
import { packBlueprints } from "./blueprint_archive.js";
import { createExportCircuitModal } from "./export_circuit_modal.js";
import { createBlueprintsModal } from "./list_modal.js";
import { createSaveModal } from "./save_modal.js";
import { SavedBlueprints } from "./saved_blueprints.js";

const OPTIONS_KEY = "e2nodes.exportOptions";
const USER_FILES_NOTE = "Files and sounds of the window \u201cData\u201d are not in it: whoever needs them has to add them too.";

/** What the user has chosen the last time. The author is for circuits that have none. */
function loadOptions() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(OPTIONS_KEY) ?? "{}") ?? {};
  } catch {}
  return {
    saveE2Vars: saved.saveE2Vars !== false,
    compress: Boolean(saved.compress),
    linkCodes: Boolean(saved.linkCodes),
    author: typeof saved.author === "string" ? saved.author : "",
    place: saved.place === "file" ? "file" : "circuits"
  };
}

function saveOptions(changes) {
  try {
    localStorage.setItem(OPTIONS_KEY, JSON.stringify({ ...loadOptions(), ...changes }));
  } catch {}
}

/**
 * @param {object} page
 * @param {import("../../../circuit/circuit_world.js").CircuitWorld} page.world
 * @param {object} page.view ReteWorldView
 * @param {object} page.scene from createScene()
 * @param {import("./saved_blueprints.js").BlueprintStore} page.store
 * @param {import("../../editor/files/code_files.js").CodeFiles} page.files codes of links
 * @param {() => boolean} page.hasUserFiles does the browser keep files or sounds for chips? They do not go along
 * @param {import("./site_parts.js").SiteParts} page.siteParts
 * @param {(options?: object) => object|null} page.copySelection from copyNodes(), options: see exportBlueprintNode(), null: nothing is selected
 * @param {import("../../common/busy_window.js").BusyWindow} page.busy
 * @param {(blueprint: object) => Promise} page.openCircuit puts it on the canvas instead of what is there
 * @param {(open: () => Promise<boolean>) => Promise} page.whileOpening opens a circuit with this function, and shows its message if that says
 *   that everything of the circuit is there. Resolves before the message is closed
 * @param {() => void} page.onKept the circuit on the canvas is the same as the one that was opened or saved now
 * @param {(link: import("../../common/blueprint_link.js").BlueprintLink|null) => void} page.onLink what opens the circuit of the canvas again
 *   is another one now, null: nothing does, it is from a file
 * @param {(blueprint: object, place?: { x: number, y: number }) => Promise} page.insert adds it to the circuit, place: where the user wants
 *   to have it on the canvas
 * @param {(file: { fileName: string, getBytes: () => Promise<Uint8Array> }) => Promise<string|null>} page.saveFile returns the name
 *   that the file has got, null: cancelled
 * @param {(file: { fileName: string, getBytes: () => Promise<Uint8Array> }) => Promise<string|null>} page.saveDupe the same for the game
 */
export function createBlueprintWindows({ world, view, scene, store, files, hasUserFiles, siteParts, copySelection, busy, openCircuit, whileOpening, onKept, onLink, insert, saveFile, saveDupe }) {
  const { entityClasses } = world;
  const library = new SavedBlueprints(store);
  const libraryLoad = library.load();
  const saveModal = createSaveModal();
  const exportModal = createExportCircuitModal({ world, boxes: { getBox: (id) => view.getCardBox(id), getSceneBox: scene.getBox }, saveFile: saveDupe });
  /** The circuit on the canvas, as it was opened or saved last. saved: its place in the lists, null: it is not there,
   *  site: its file if it came with the site */
  let current = { info: {}, fileName: "", saved: null, site: null };

  function setCurrent(next) {
    current = next;
    const { saved, site } = current;
    if (saved?.kind === "circuits") onLink({ saved: saved.name });
    else onLink(site ? { site } : null);
  }

  const isEmpty = () => !world.nodes.size && [world.boards, world.labels, world.panels].every((list) => !list.getAll().length);

  /** Which files will be there for the chips? In a file only those that everybody has, as they came with the site. */
  const isKnown = (place) => (path) => {
    const file = files.find(path);
    return Boolean(file) && (place !== "file" || file.state === "site");
  };

  /** @param {(choice: import("./save_modal.js").SaveChoice) => object} getBlueprint */
  const createMaker = (getBlueprint) => async (choice) => {
    const blueprint = getBlueprint(choice);
    if (!choice.linkCodes) return blueprint;
    await files.loadList();
    return linkCodes(blueprint, isKnown(choice.place));
  };

  const askReplace = (kind, name) => askConfirm({
    title: `Replace the ${kind === "parts" ? "Part" : "Circuit"}?`,
    text: `"${name}" is in your ${kind} already. It will be replaced with this one.`,
    apply: "Replace",
    isDanger: true
  });

  /**
   * @param {object} options title, note, place, info and fileName of the window
   * @param {(choice: object) => object} getBlueprint
   * @param {(result: { info: object, fileName?: string, saved: object|null }) => void} onSaved
   * @param {{ kind: string, name: string }|null} own what may be replaced without a question
   */
  function save(options, getBlueprint, onSaved, own = null) {
    const make = createMaker(getBlueprint), { author, ...saved } = loadOptions();
    return saveModal.open({
      ...saved,
      ...options,
      note: [options.note, hasUserFiles() ? USER_FILES_NOTE : ""].filter(Boolean).join(" "),
      info: { ...options.info, author: options.info.author || author },
      measure: async (choice) => {
        const blueprint = await make(choice);
        return { ...await measureBlueprintFile(blueprint), ...countChips(blueprint) };
      },
      save: async (choice) => {
        const { place, info, compress, fileName, saveE2Vars, linkCodes: areLinks } = choice;
        if (place === "file") {
          // It is packed only when the user has chosen where it goes, which needs the click on "Save"
          const savedName = await saveFile({
            fileName, getBytes: async (name) => encodeBlueprintFile(await make(choice), { compress, fileName: name })
          });
          if (savedName === null) return false;
          onSaved({ info, fileName: savedName, saved: null });
        } else {
          const isOwn = own?.kind === place && own.name === info.name;
          if (!isOwn && library.has(place, info.name) && !(await askReplace(place, info.name))) return false;
          try {
            await library.save(place, info.name, await make(choice));
          } catch (err) {
            throw new Error(describeSaveError(err), { cause: err });
          }
          onSaved({ info, saved: { kind: place, name: info.name } });
        }
        saveOptions({ saveE2Vars, compress, linkCodes: areLinks, author: info.author });
        return true;
      }
    });
  }

  /** The circuit for the game: the AdvDupe2 file that it was made of with the changes, or a new one. */
  async function exportDupe() {
    try {
      await exportModal.open(current.info.name || current.saved?.name.split("/").pop());
    } catch (err) {
      console.error("AdvDupe2 export failed:", err);
      showMessage({ title: "Nothing Is Exported", text: err?.message || String(err), icon: "package" });
    }
  }

  /** The nodes stay, but nobody knows any more what they were in the game. */
  async function forgetDupe() {
    const { dupeFile } = world;
    if (dupeFile && await askConfirm({
      title: "Forget the AdvDupe2 File?",
      text: `The circuit stays, but "${dupeFile.name}" cannot be exported again with your changes. Unknown entities would be missing in a new file.`,
      apply: "Forget",
      isDanger: true
    })) world.setDupeFile(null);
  }

  /** The whole circuit. */
  async function saveCircuit() {
    if (isEmpty()) {
      showMessage({ title: "Nothing to Save", text: "The canvas is empty.", icon: "save" });
      return;
    }
    const { info, fileName, saved } = current;
    await save(
      { title: "Save the Circuit", place: saved?.kind ?? loadOptions().place, info: { ...info, name: saved?.name ?? info.name }, fileName, dupeFile: world.dupeFile, exportDupe },
      ({ info: chosen, saveE2Vars, withDupe }) => exportBlueprint(world, { view, info: chosen, saveE2Vars, withDupe }),
      (result) => {
        setCurrent({ ...current, ...result, saved: result.saved ?? current.saved });
        onKept();
        saveOptions({ place: result.saved ? "circuits" : "file" });
      },
      saved
    );
  }

  /** What is selected, with the boards and what stands on them. */
  async function savePart() {
    const copy = copySelection();
    if (!copy) return;
    const ids = new Set(copy.entities.map(({ id }) => id));
    const cut = [...world.wires.values()].filter(({ fromId, toId }) => ids.has(fromId) !== ids.has(toId)).length;
    const [first, ...others] = copy.ids.map((id) => world.boards.get(id) ?? world.nodes.get(id));
    await save({
      title: "Save as Part",
      note: cut ? `Without ${cut === 1 ? "the wire" : `the ${cut} wires`} to what is not selected.` : "",
      place: "parts",
      info: { name: others.length ? "" : first.displayName.replaceAll("/", "-") } // "BIOS / Chipset" is no folder
    }, ({ info, saveE2Vars }) => {
      const { ids: _ids, box: _box, ...blueprint } = moveCopy(copySelection({ saveE2Vars }) ?? copy, { x: 0, y: 0 });
      return { info, ...blueprint };
    }, () => {});
  }

  /** @param {import("./list_modal.js").Source | { name: string, read: () => Promise<object> }} source */
  const readSource = (source) => source.blueprint ?? source.read?.() ?? library.open(source.kind, source.name);

  /**
   * Gets a blueprint with its codes, and says what goes wrong.
   * @param {import("./list_modal.js").Source | { name: string, read: () => Promise<object> }} source
   * @param {(blueprint: object) => Promise} use opens or inserts it
   * @param {string} done what did not work then: "Opened"
   */
  async function useSource(source, use, done) {
    const title = `${done === "Opened" ? "Opening" : "Inserting"} "${source.name}"...`;
    try {
      const missing = await busy.run({ title }, async () => {
        const loaded = await loadLinkedCodes(readBlueprint(await readSource(source)), (path) => files.read(path));
        await use(loaded.blueprint);
        return loaded.missing;
      });
      if (missing.length) {
        showMessage({ title: "Files Are Missing", text: `Their chips have no code: ${listSome(missing)}.`, icon: "file" });
      }
    } catch (err) {
      console.error("Blueprint failed:", err);
      showMessage({ title: `Blueprint Is Not ${done}`, text: `"${source.name}": ${err?.message || err}`, icon: "open" });
    }
  }

  /** @param {string} name of a saved part @param {{ x: number, y: number }} [place] on the canvas */
  const insertPart = (name, place) => useSource({ kind: "parts", name }, (blueprint) => insert(blueprint, place), "Inserted");

  /** What comes with the site, as a source. @param {string} file */
  const getSiteSource = (file) => ({ name: siteParts.list.find((part) => part.file === file)?.name ?? file, site: file, read: () => siteParts.open(file) });

  /** The same for a part that comes with the site. @param {string} file */
  const insertSitePart = (file, place) => useSource(getSiteSource(file), (blueprint) => insert(blueprint, place), "Inserted");

  const listModal = createBlueprintsModal({
    library,
    siteParts,
    entityClasses,
    download: async (kind, name) => {
      const getBytes = async (fileName) => encodeBlueprintFile(await library.open(kind, name), { compress: /\.zip$/i.test(fileName), fileName });
      return (await saveFile({ fileName: blueprintFileName({ name }, { compress: loadOptions().compress }), getBytes })) !== null;
    },
    downloadFolder: async (kind, folder) => {
      const title = [kind, ...folder.split("/").map(toFileNamePart)].filter(Boolean).join("_");
      return (await saveFile({ fileName: getArchiveName(title, new Date()), getBytes: () => packBlueprints(library, kind, folder) })) !== null;
    },
    onRename: (kind, name, newName) => {
      if (current.saved?.kind === kind && current.saved.name === name) setCurrent({ ...current, saved: { kind, name: newName } });
    }
  });

  /** Opens a circuit instead of the one on the canvas, and asks before if there is one. @param {object} source see readSource() */
  async function openSource(source) {
    if (!isEmpty() && !(await askConfirm({
      title: "Open Another Circuit?",
      text: `"${source.name}" will replace the circuit on the canvas. What is not saved there gets lost.`,
      apply: "Open",
      isDanger: true
    }))) {
      setCurrent(current); // the address may be that of the other one already
      return;
    }
    await whileOpening(async () => {
      let isOpened = false;
      await useSource(source, async (blueprint) => {
        await openCircuit(blueprint);
        const { fileName = "", kind, name, site = null } = source;
        setCurrent({ info: blueprint.info, fileName, saved: kind ? { kind, name } : null, site });
        onKept();
        isOpened = true;
      }, "Opened");
      return isOpened;
    });
  }

  /** Opens what an address asks for, which may be anything. @param {import("../../common/blueprint_link.js").BlueprintLink} link */
  async function openLink({ site, saved }) {
    const refuse = (text) => {
      if (!isEmpty()) setCurrent(current); // the address is that of the circuit on the canvas
      showMessage({ title: "Blueprint Is Not Opened", text, icon: "open" });
    };
    if (saved) {
      await libraryLoad;
      if (library.has("circuits", saved)) await openSource({ kind: "circuits", name: saved });
      else refuse(`There is no circuit "${saved}" in this browser. A link to a saved circuit works only in the browser where it was saved, and not after it was renamed or deleted.`);
      return;
    }
    await siteParts.loadList();
    if (siteParts.get("circuits").some(({ file }) => file === site)) await openSource(getSiteSource(site));
    else refuse(`This site has no circuit "${site.replace(/\.json$/, "")}". Those that it has are in the window "Blueprints". On your own server the circuits of ALX PC need "npm run fetch" first.`);
  }

  /** Shows the window with everything that is saved, and does what the user chooses there. */
  async function openList() {
    const choice = await listModal.open();
    if (!choice) return;
    const source = choice.source.site ? getSiteSource(choice.source.site) : choice.source;
    if (choice.action === "open") await openSource(source);
    else await useSource(source, (blueprint) => insert(blueprint), "Inserted");
  }

  return { library, isEmpty, openList, openLink, saveCircuit, savePart, insertPart, insertSitePart, exportDupe, forgetDupe };
}
