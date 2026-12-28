// js/ui/nodes/cd/cd_drive_modal.js
// Window of a CD drive: ready-made drives on the left, the picture with a trial run, and the
// parts on the right.

import { isValuePart } from "../../../contraptions/cd_drive.js";
import {
  ALX_DISC_TYPES,
  ALX_DRIVES,
  createAlxValue,
  getAlxWiring,
  isAlxNegateWrong
} from "../../../libs/alx_pc/drives.js";
import { escapeHtml } from "../../common/escape_html.js";
import { getDiscGeometry, normalizeDiscSettings } from "../../../libs/cd/disc.js";
import { PART_CLASSES, getPartKind, turnPart } from "../../../libs/cd/layout.js";
import { GEAR_HEIGHT, PART_MODELS, PROP_MODELS } from "../../../libs/cd/models.js";
import { askRename, attachPaneTabs, drawGroupButton, drawPaneTabs, focusRenamed, renderLibraryItem } from "./cd_library.js";
import { loadDriveFiles } from "./drive_file.js";
import { DriveEditor, capturePair, getMate } from "./cd_drive_editor.js";
import { getFieldText, getPartType, refreshPartFields, renderPartFields, writeField } from "./cd_drive_fields.js";
import { askConfirm } from "../../common/ask_modal.js";
import { createDialog, drawHeader, flashButton, getFreeName, openDialog, pickFiles } from "../../common/dialog.js";
import { drawIcon } from "../../common/icons.js";
import { getShortcutKey, isTouchScreen } from "../../common/keyboard_shortcuts.js";
import { addLocalNote } from "../../common/local_note.js";
import { describeLoaded, describeSaveError } from "../saved_lists.js";
import { UndoHistory } from "./undo_history.js";

const KINDS = [
  ["prop", "Prop"],
  ["gear", "Gear"],
  ["lock", "CD Lock"],
  ["ray", "CD Ray"],
  ["hydraulic", "Hydraulic"],
  ["value", "Constant Value"]
];
const DEFAULT_DRIVE = ALX_DRIVES[0];
const DEFAULT_RAY_RANGE = 64; // as in the tool
const PASTE_SHIFT = { ray: [0, 8, 0], prop: [0, 6, 6] }; // so that a copy does not hide its original
const MY_GROUP = "My Drives"; // saved by the user
// Without spaces: the firmware splits the list of discs at the commas and does not trim it
const VALUE_HINTS = { Device_Name: "My Drive", SupportedDiscs: "CD=1,DVD=0 (0: only reads)" };

const NAME = `<input class="cd-drive-name" type="text" aria-label="Name of the drive" autocomplete="off" spellcheck="false" />`;

const TEMPLATE = `
  ${drawHeader({ icon: "disc", title: "CD Drive", tone: "memory", content: NAME })}
  <div class="window-body cd-drive-body">
    <nav class="cd-library" aria-label="Ready-made drives"></nav>
    <div class="cd-drive-picture">
      <div class="cd-drive-zoom">
        <button type="button" class="touch-only" data-step="undo" aria-label="Undo">${drawIcon("back")}</button>
        <button type="button" class="touch-only" data-step="redo" aria-label="Redo">${drawIcon("forward")}</button>
        <button type="button" data-zoom="0.8" data-hint="Zoom out" aria-label="Zoom out">${drawIcon("minus")}</button>
        <button type="button" data-zoom="all" data-hint="Show the whole drive">100%</button>
        <button type="button" data-zoom="1.25" data-hint="Zoom in" aria-label="Zoom in">${drawIcon("plus")}</button>
      </div>
      <canvas tabindex="0" role="img" aria-label="The drive from above and from the side. Arrow keys move the selected part, with Shift faster and with Control in small steps, Delete removes it, Control C and V copy it, Control Z and Y undo and redo, plus and minus zoom, zero shows the whole drive"></canvas>
      <div class="cd-drive-status"><b></b><span></span></div>
      <div class="cd-drive-trial">
        <select aria-label="Disc to try"></select>
        <button type="button" data-action="run"></button>
      </div>
    </div>
    ${drawPaneTabs("Parts", "Drives")}
    <div class="cd-drive-side">
      <select class="cd-drive-add" aria-label="Add a part"></select>
      <div class="cd-part-list"></div>
      <details class="cd-drive-wiring">
        <summary>ALX PC: wiring to CD_Drive.txt</summary>
        <dl></dl>
      </details>
    </div>
  </div>
  <footer class="window-footer">
    <span class="window-message" role="status"></span>
    <button type="button" data-close="">Cancel</button>
    <button type="button" data-action="keep">Save to My Drives</button>
    <button type="button" class="primary" data-close="apply"></button>
  </footer>
`;

const round = (value) => Math.round(value * 100) / 100 || 0;

/** A disc of a type, without data, for a trial run. */
function createTrialDisc({ name, settings }) {
  const normal = normalizeDiscSettings(settings);
  return { label: name, geometry: getDiscGeometry(normal), memory: new Map(), color: normal.color };
}

/** Types of discs that the firmware of an ALX PC drive takes: "CD=1,DVD=1" -> "CD, DVD". */
const getDiscNames = ({ supportedDiscs }) => supportedDiscs.replace(/=\d+/g, "").replaceAll(",", ", ");

function renderOptions(groups) {
  return groups
    .filter(([, entries]) => entries.length)
    .map(([title, entries]) => {
      const options = entries
        .map(([value, text]) => `<option value="${escapeHtml(value)}">${escapeHtml(text)}</option>`)
        .join("");
      return title ? `<optgroup label="${escapeHtml(title)}">${options}</optgroup>` : options;
    })
    .join("");
}

/**
 * @param {{ library: import("./saved_library.js").SavedLibrary, saveDrives: () => Promise<boolean> }} options
 *   saveDrives: saves all drives of the library to a file, false: cancelled
 */
export function createDriveModal({ library, saveDrives }) {
  let ui = null;
  let editor = null;
  let name = "";
  let isExisting = false; // the drive is on the canvas already
  let named = false; // the user has typed a name, which stays when another drive is picked
  let labels = []; // names that are taken
  let preset = null; // name of the ALX PC drive it is based on
  let picked = ""; // data-item of the ready-made drive that is marked in the list
  let untouched = ""; // the parts before the user has changed them, as text
  let discs = new Map(); // value of the option -> disc
  let original = []; // parts of the drive before the window was opened
  let value = null; // the Constant Value, a part that is not in the picture
  let nextId = 0;
  let copied = null; // a part, also for other drives
  let template = 0; // number of the ready-made drive that was loaded last, for the undo of it
  const history = new UndoHistory((a, b) => a.parts === b.parts && a.preset === b.preset);

  const build = () => {
    const dialog = createDialog("window cd-drive-modal", "CD Drive", TEMPLATE);
    addLocalNote(dialog.querySelector(".window-header"), "afterend", { isStrip: true });
    const find = (selector) => dialog.querySelector(selector);
    ui = {
      dialog,
      name: find(".cd-drive-name"),
      library: find(".cd-library"),
      zoom: find('[data-zoom="all"]'),
      status: find(".cd-drive-status"),
      disc: find(".cd-drive-trial select"),
      run: find('[data-action="run"]'),
      add: find(".cd-drive-add"),
      list: find(".cd-part-list"),
      wiring: find(".cd-drive-wiring"),
      message: find(".window-message"),
      canvas: find("canvas"),
      apply: find('[data-close="apply"]')
    };
    ui.showPane = attachPaneTabs(dialog);
    editor = new DriveEditor(ui.canvas, {
      onSelect: (part) => {
        renderList();
        if (!part) return;
        ui.showPane("settings");
        ui.list.querySelector(".is-active").scrollIntoView({ block: "nearest" });
      },
      onRelist: renderList,
      onChange: (part, field) => {
        refreshNumbers();
        if (!editor.drag) record(field && `${part.id}.${field}`);
      },
      onDraw: renderStatus
    });
    ui.name.addEventListener("input", () => {
      name = ui.name.value;
      named = isExisting || Boolean(name.trim());
    });
    ui.library.addEventListener("click", onLibraryClick);
    ui.disc.addEventListener("change", () => {
      editor.setDisc(discs.get(ui.disc.value) ?? null);
      history.amend(getState());
    });
    ui.run.addEventListener("click", () => {
      editor.setRunning(!editor.running);
      renderRunButton();
    });
    ui.add.addEventListener("change", () => addPart(ui.add.value));
    ui.list.addEventListener("click", onListClick);
    ui.list.addEventListener("input", onFieldInput);
    ui.list.addEventListener("change", onFieldChange);
    document.addEventListener("keydown", onKeyDown); // nothing in the window may have the focus
    find(".cd-drive-zoom").addEventListener("click", (e) => {
      const { zoom, step } = e.target.closest("button")?.dataset ?? {};
      if (step) goTo(history[step]());
      else if (zoom === "all") editor.showAll();
      else if (zoom) editor.zoomBy(Number(zoom));
    });
    find('[data-action="keep"]').addEventListener("click", async ({ currentTarget: button }) => {
      const entry = { name: getName(), preset, parts: getRecords() };
      const before = template;
      // The one that is picked in the list is only changed
      if (library.has("drives", entry.name) && picked !== `my:${entry.name}` && !(await askConfirm({
        title: "Replace the Drive?", text: `"${entry.name}" is in your drives already. It will be replaced with this one.`, apply: "Replace", isDanger: true
      }))) return;
      try {
        await library.save("drives", entry);
      } catch (err) {
        showMessage(describeSaveError(err), { isError: true });
        return;
      }
      showMessage("");
      flashButton(button, "Saved");
      if (template !== before) return; // the user has picked another drive in the meantime
      picked = `my:${entry.name}`;
      named = isExisting; // the name belongs to the saved drive now, the next one gets its own
      untouched = JSON.stringify(entry.parts);
      history.amend(getState());
      renderLibrary();
    });
    library.subscribe(() => {
      if (dialog.open) renderLibrary();
    });
    renderRunButton();
  };

  function showMessage(text, { isError = false } = {}) {
    ui.message.textContent = text;
    ui.message.classList.toggle("is-info", !isError);
  }

  const getName = () => name.trim() || "CD Drive";
  const getRecords = () => structuredClone(value ? [...editor.layout.parts, value] : editor.layout.parts);
  const loadParts = (parts, disc) => {
    value = parts.find(isValuePart) ?? null;
    editor.load(parts.filter((part) => part !== value), disc);
  };
  const findPart = (el) => editor.layout.getById(el.closest("[data-part]")?.dataset.part);

  // --- Ready-made drives and discs ---------------------------------------------------

  function renderLibrary() {
    const groups = [
      ["Ready-made: ALX PC", ALX_DRIVES.map((drive) => [`alx:${drive.name}`, drive.name, getDiscNames(drive)])],
      ["Blank: Wiremod", [["empty", "Empty", "Add the parts yourself"]]],
      [MY_GROUP, library.get("drives").map((drive) => [`my:${drive.name}`, drive.name, drive.preset ?? ""])]
    ];
    const html = groups
      .map(([title, entries]) => {
        const group = title === MY_GROUP ? MY_GROUP : "";
        const items = entries.map(([item, label, note]) =>
          renderLibraryItem({ item, name: label, note, active: item === picked, group })
        );
        const load = { action: "loadAll", icon: "open", hint: "Load drives from .json files" };
        const download = { action: "downloadAll", icon: "save", hint: "Download all as .json" };
        const buttons = group ? `<span>${drawGroupButton(load)}${items.length ? drawGroupButton(download) : ""}</span>` : "";
        return `<h3>${title}${buttons}</h3>${items.join("") || "<p>Nothing is saved yet.</p>"}`;
      })
      .join("");
    if (html === ui.libraryHtml) return;
    ui.libraryHtml = html;
    ui.library.innerHTML = html;
  }

  async function downloadAll() {
    try {
      showMessage(await saveDrives() ? "All of your drives are in the file." : "");
    } catch (err) {
      showMessage(`Not downloaded: ${err?.message || err}`, { isError: true });
    }
  }

  /** @param {File[]} files */
  async function loadFiles(files) {
    if (!files.length) return;
    const result = await loadDriveFiles(library, files);
    showMessage(describeLoaded(result), { isError: result.problems.length > 0 });
  }

  async function renameSaved(oldName) {
    let newName;
    try {
      newName = await askRename(library, "drives", oldName);
    } catch (err) {
      showMessage(`Not renamed: ${err?.message || err}`, { isError: true });
      return;
    }
    if (!newName) return;
    showMessage("");
    if (picked === `my:${oldName}`) picked = `my:${newName}`;
    if (!named && name === oldName) {
      name = newName;
      ui.name.value = name;
    }
    history.amend(getState());
    renderLibrary();
    focusRenamed(ui.library, newName);
  }

  async function onLibraryClick(e) {
    const { item, rename, remove, action } = e.target.closest("button")?.dataset ?? {};
    if (action === "downloadAll") downloadAll();
    if (action === "loadAll") pickFiles(".json").then(loadFiles);
    if (!item) return;
    if (rename !== undefined) {
      renameSaved(item.slice("my:".length));
      return;
    }
    if (remove !== undefined) {
      try {
        await library.remove("drives", item.slice("my:".length));
      } catch (err) {
        showMessage(`Not deleted: ${err?.message || err}`, { isError: true });
        return;
      }
      if (item === picked) picked = "";
      renderLibrary();
      ui.library.querySelector("button").focus();
      return;
    }
    const isChanged = JSON.stringify(getRecords()) !== untouched;
    if (isChanged && !(await askConfirm({
      title: "Replace the Parts?", text: `You have changed the parts of this drive. ${isTouchScreen() ? "Undo" : "Ctrl+Z"} brings them back.`, apply: "Replace"
    }))) return;
    loadTemplate(item);
    record();
    ui.library.querySelector(`[data-item="${CSS.escape(item)}"]`)?.focus();
  }

  function loadTemplate(item) {
    const [group] = item.split(":");
    const wanted = item.slice(group.length + 1);
    const alx = group === "alx" ? ALX_DRIVES.find((drive) => drive.name === wanted) : null;
    const mine = group === "my" ? library.get("drives").find((drive) => drive.name === wanted) : null;
    preset = alx?.name ?? mine?.preset ?? null;
    if (!named) {
      name = getFreeName(alx || mine ? wanted : "CD Drive", labels);
      ui.name.value = name;
    }
    const parts = keepIds(alx ? alx.createParts() : structuredClone(mine?.parts ?? []));
    if (preset && !parts.some(isValuePart)) parts.push(createValue());
    let disc = editor.preview.wanted;
    if (alx) {
      ui.disc.value = `alx:${alx.disc}`;
      disc = discs.get(ui.disc.value);
    }
    loadParts(keepValue(parts), disc);
    picked = item;
    template += 1;
    untouched = JSON.stringify(getRecords());
    renderLibrary();
    renderList();
  }

  /**
   * Parts of another drive get ids of their own, but where the drive that is being
   * configured has the same part, its id stays, and so do its wires.
   */
  function keepIds(parts) {
    const free = [...original];
    const ids = new Map();
    for (const part of parts) {
      const index = free.findIndex((p) => p.className === part.className && p.label === part.label);
      ids.set(part.id, index === -1 ? createId() : free.splice(index, 1)[0].id);
    }
    return parts.map((part) => {
      const config = { ...part.config };
      for (const end of ["ent1", "ent2"]) if (config[end]) config[end] = ids.get(config[end]);
      return { ...part, id: ids.get(part.id), config };
    });
  }

  /** Another drive brings other constants, but the Constant Value stays, with its wires and all its other values. */
  function keepValue(parts) {
    const own = structuredClone(original.find(isValuePart));
    if (!own) return parts;
    const wanted = parts.find(isValuePart)?.config.values ?? [];
    const values = own.config.values.map((old) => wanted.find(({ name: key }) => key === old.name) ?? old);
    values.push(...wanted.filter((entry) => !values.includes(entry)));
    return [...parts.filter((part) => !isValuePart(part)), { ...own, config: { ...own.config, values } }];
  }

  function createValue() {
    return { ...createAlxValue(ALX_DRIVES.find((drive) => drive.name === preset)), id: createId() };
  }

  function createId() {
    nextId += 1;
    return `new:${nextId}`;
  }

  /** Any type of disc can be tried without making it. */
  function renderDiscs(current) {
    const types = (prefix, entries) => entries.map((entry) => [`${prefix}:${entry.name}`, entry]);
    const alx = types("alx", ALX_DISC_TYPES);
    const mine = types("my", library.get("templates"));
    discs = new Map([...alx, ...mine].map(([value, type]) => [value, createTrialDisc(type)]));
    if (current) discs.set("current", current);
    const names = (entries) => entries.map(([value, entry]) => [value, entry.name]);
    ui.disc.innerHTML = renderOptions([
      ["", [["", "No disc"]]],
      ["In the drive now", current ? [["current", current.label]] : []],
      ["ALX PC", names(alx)],
      ["My templates", names(mine)]
    ]);
  }

  // --- Undo and redo -----------------------------------------------------------------

  const getState = () => ({
    parts: JSON.stringify(getRecords()),
    preset,
    picked,
    untouched,
    template,
    name,
    disc: ui.disc.value
  });

  /** Call after every change of the parts, for `key` see UndoHistory. */
  function record(key = "") {
    history.record(getState(), key);
  }

  function goTo(state) {
    if (!state) return;
    const now = new Map(getRecords().map((part) => [part.id, JSON.stringify(part)]));
    const parts = JSON.parse(state.parts);
    const edited = parts.find((part) => !isValuePart(part) && now.get(part.id) !== JSON.stringify(part));
    const isOtherDrive = state.template !== template;
    ({ preset, picked, untouched, template } = state);
    if (!named) {
      name = state.name;
      ui.name.value = name;
    }
    if (isOtherDrive) {
      ui.disc.value = state.disc;
      loadParts(parts, discs.get(state.disc) ?? null);
    } else {
      value = parts.find(isValuePart) ?? null;
      editor.replace(parts.filter((part) => part !== value), (edited ?? editor.selected)?.id);
    }
    history.amend(getState());
    renderLibrary();
    renderList();
    ui.list.querySelector(".is-active")?.scrollIntoView({ block: "nearest" });
  }

  // --- Keyboard ----------------------------------------------------------------------

  function onKeyDown(e) {
    if (!ui.dialog.open || e.defaultPrevented || e.altKey || editor.drag) return;
    if ((e.target.closest("dialog") ?? ui.dialog) !== ui.dialog) return; // a question above this window
    const isMod = e.ctrlKey || e.metaKey;
    const key = isMod ? getShortcutKey(e) : e.key;
    const isText = e.target.matches("input:not([type=checkbox])");
    if (isMod && (key === "z" || key === "y")) {
      if (e.target === ui.name) return; // it is not a part, the browser does it
      const { name: field, dataset } = e.target;
      goTo(key === "y" || e.shiftKey ? history.redo() : history.undo());
      // The list is new, but the user goes on in the same field
      const selector = dataset.value ? `[data-value="${dataset.value}"]` : `[name="${field}"]`;
      if (field || dataset.value) ui.list.querySelector(selector)?.focus();
    } else if (isText) return;
    else if (isMod && key === "c" && editor.selected && !getSelection().toString()) copyPart();
    else if (isMod && key === "v" && copied) insertPart(createCopy());
    else if (key === "Delete" && editor.selected) {
      editor.remove(editor.selected);
      renderList();
    } else return;
    e.preventDefault();
    if (!ui.dialog.contains(document.activeElement)) ui.canvas.focus({ preventScroll: true });
  }

  function copyPart() {
    copied = structuredClone(editor.selected);
    showMessage(`Copied: ${copied.label}`);
  }

  /** A copy of the part that was copied, or a text why there cannot be one. */
  function createCopy() {
    const { layout } = editor;
    const kind = getPartKind(copied);
    if (layout[kind]) return `The drive has a ${Object.fromEntries(KINDS)[kind]} already.`;
    const { config } = structuredClone(copied);
    const label = getFreeName(copied.label.replace(/ \d+$/, ""), layout.parts.map((part) => part.label));
    if (kind === "hydraulic") {
      // It holds a ray that has none
      const part = createNewPart(kind);
      if (typeof part === "string") return part;
      Object.assign(part.config, { speed: config.speed, fixed: config.fixed });
      return { ...part, label };
    }
    const isTaken = () => layout.parts.some((part) => part.config.pos.every((v, i) => v === config.pos[i]));
    while (PASTE_SHIFT[kind] && isTaken()) config.pos = config.pos.map((v, i) => round(v + PASTE_SHIFT[kind][i]));
    return { id: createId(), className: copied.className, label, config };
  }

  // --- Parts -------------------------------------------------------------------------

  function createPart(kind, label, config) {
    return { id: createId(), className: PART_CLASSES[kind], label, config: { angles: [0, 0, 0], ...config } };
  }

  /** A new part with a place that makes sense, or a text why there is none. */
  function createNewPart(kind) {
    const { layout } = editor;
    const { props, rays, gear, lock } = layout;
    const label = getFreeName(
      Object.fromEntries(KINDS)[kind],
      layout.parts.map((part) => part.label)
    );
    const base = props[0] && layout.getBounds(props[0]);
    const axis = (lock ?? gear)?.config.pos ?? [-5.93, base ? base.min[1] + 6 : -47.4, 0];

    if (kind === "prop") {
      if (!props.length) {
        const { model } = PROP_MODELS[PROP_MODELS.length - 1];
        return createPart(kind, "Base", { model, pos: [0, 0, 0], entityOutput: true });
      }
      const { model, collider } = PROP_MODELS[0];
      const end = Math.max(...props.map((prop) => layout.getBounds(prop).max[1]));
      return createPart(kind, label, { model, pos: [0, round(end - collider.min[1]), 0], entityOutput: true });
    }
    if (kind === "gear" || kind === "lock") {
      const part = createPart(kind, label, {
        model: PART_MODELS[kind],
        pos: [axis[0], axis[1], kind === "gear" ? 12.1 : 12.1 + GEAR_HEIGHT]
      });
      if (kind === "gear") part.config.entityOutput = true;
      const mate = getMate(kind === "gear" ? { gear: part, lock } : { gear, lock: part }, part);
      if (mate) {
        part.config.pos = mate.pos.map(round);
        part.config.angles = [...mate.other.config.angles];
      }
      return part;
    }
    if (kind === "ray") {
      const pos = [axis[0] - 0.07, axis[1] + 9.4 + 8 * rays.length, base ? base.max[2] + 0.14 : 12];
      const model = PART_MODELS.ray;
      return createPart(kind, label, { model, pos: pos.map(round), range: DEFAULT_RAY_RANGE, track: null });
    }

    const ray = rays.find((part) => !layout.getHydraulic(part)) ?? rays[0];
    if (!ray || !props.length) return "A hydraulic needs a CD Ray and a prop.";
    // The closest prop at the height of the ray
    const height = layout.getBounds(ray);
    const distance = (prop) => {
      const { min, max } = layout.getBounds(prop);
      return Math.min(...[min[1], max[1]].map((edge) => Math.abs(edge - ray.config.pos[1])));
    };
    const beside = props.filter((prop) => {
      const { min, max } = layout.getBounds(prop);
      return max[2] > height.min[2] + 1 && min[2] < height.max[2] - 1;
    });
    const prop = beside.sort((a, b) => distance(a) - distance(b))[0] ?? props[0];
    const part = createPart(kind, label, {
      model: PART_MODELS.hydraulic,
      pos: [0, 0, 0],
      ent1: ray.id,
      ent2: prop.id,
      lpos1: [0, 3.91, 1.3],
      lpos2: [0, 0, 0],
      speed: 16,
      fixed: true,
      negate: false
    });
    layout.attachHydraulic(part);
    if (preset) part.config.negate = isAlxNegateWrong(layout, part);
    return part;
  }

  function addPart(kind) {
    ui.add.value = "";
    if (!kind) return;
    if (kind === "value") {
      // The one that the drive had comes back with its wires
      value = preset
        ? keepValue([createValue()]).find(isValuePart)
        : structuredClone(original.find(isValuePart)) ?? createValue();
      showMessage("");
      record();
      renderList();
      ui.list.lastElementChild.scrollIntoView({ block: "nearest" });
      return;
    }
    insertPart(createNewPart(kind));
  }

  /** @param {object|string} part a text: why there is none */
  function insertPart(part) {
    showMessage(typeof part === "string" ? part : "", { isError: true });
    if (typeof part === "string") return;
    editor.add(part);
    renderList();
    ui.list.querySelector(".is-active")?.scrollIntoView({ block: "nearest" });
  }

  function renderList() {
    const { layout, selected } = editor;
    ui.list.innerHTML = layout.parts
      .map((part) => {
        const active = part === selected;
        return `
          <section class="cd-part${active ? " is-active" : ""}" data-part="${escapeHtml(part.id)}">
            <header>
              <button type="button" data-pick aria-expanded="${active}">
                <span>${escapeHtml(part.label)}</span><small>${escapeHtml(getPartType(part))}</small>
              </button>
              <button type="button" class="cd-part-remove" data-remove data-hint="Delete" aria-label="Delete ${escapeHtml(part.label)}">${drawIcon("close")}</button>
            </header>
            ${active ? renderPartFields(layout, part) : ""}
          </section>`;
      })
      .join("") + renderValue();
    // One drive has one gear, one holder and one Constant Value
    ui.add.innerHTML = [
      `<option value="">+ Add a part...</option>`,
      ...KINDS.map(([kind, title]) => {
        const taken = { gear: layout.gear, lock: layout.lock, value }[kind];
        return `<option value="${kind}"${taken ? " disabled" : ""}>${title}</option>`;
      })
    ].join("");
    renderWiring();
  }

  function renderValue() {
    if (!value) return "";
    const fields = value.config.values.map(({ name: key, value: text }, i) => `
      <label class="cd-part-value">${escapeHtml(key)}<input data-value="${i}" type="text" autocomplete="off" spellcheck="false" placeholder="${VALUE_HINTS[key] ?? ""}" value="${escapeHtml(text)}" /></label>`);
    return `
      <section class="cd-part">
        <header>
          <span>${escapeHtml(value.label)}</span><small>${value.className}</small>
          <button type="button" class="cd-part-remove" data-remove-value data-hint="Delete" aria-label="Delete ${escapeHtml(value.label)}">${drawIcon("close")}</button>
        </header>
        <div class="cd-part-fields">${fields.join("")}</div>
      </section>`;
  }

  function refreshNumbers() {
    const { layout, selected } = editor;
    const form = ui.list.querySelector(".cd-part-fields");
    if (selected && form) refreshPartFields(form, layout, selected);
    renderWiring();
  }

  function renderWiring() {
    ui.wiring.hidden = !preset && !value;
    if (ui.wiring.hidden) return;
    const html = getAlxWiring(editor.layout, value)
      .map(({ port, target, output, warning }) => `
        <dt>${escapeHtml(port)}${output ? " (output)" : ""}</dt>
        <dd>${escapeHtml(target)}${warning ? ` <strong>${escapeHtml(warning)}</strong>` : ""}</dd>`)
      .join("");
    if (html === ui.wiringHtml) return;
    ui.wiringHtml = html;
    ui.wiring.querySelector("dl").innerHTML = html;
  }

  function onListClick(e) {
    const button = e.target.closest("button");
    if (button?.dataset.removeValue !== undefined) {
      value = null;
      record();
      renderList();
      return;
    }
    const part = button && findPart(button);
    if (!part) return;
    const { turn } = button.dataset;
    if (turn !== undefined) {
      const pair = capturePair(editor.layout, part);
      turnPart(part, Number(turn), 90);
      pair?.follow();
      editor.changed(part);
      return;
    }
    if (button.dataset.remove !== undefined) editor.remove(part);
    else editor.selected = editor.selected === part ? null : part;
    renderList();
    if (button.dataset.pick !== undefined) {
      ui.list.querySelector(`[data-part="${CSS.escape(part.id)}"] [data-pick]`)?.focus();
    }
  }

  function onFieldInput(e) {
    const { value: index } = e.target.dataset;
    if (index !== undefined) {
      value.config.values[index].value = e.target.value;
      record(`value.${index}`);
      return;
    }
    const part = findPart(e.target);
    const result = part && writeField(editor.layout, part, e.target);
    if (!result) return;
    if (e.target.name === "label") {
      ui.list.querySelector(".is-active [data-pick] span").textContent = part.label;
      renderWiring();
      record(`${part.id}.label`);
      return;
    }
    editor.changed(part, e.target.name);
    if (result !== "relist") return;
    const { name: field } = e.target;
    renderList();
    ui.list.querySelector(`[name="${field}"]`)?.focus();
  }

  /** The typed text becomes the number that was taken from it. */
  function onFieldChange(e) {
    const part = findPart(e.target);
    if (part && e.target.inputMode === "decimal") {
      e.target.value = getFieldText(editor.layout, part, e.target.name);
    }
    if (part && e.target.name === "label" && !part.label.trim()) {
      part.label = Object.fromEntries(KINDS)[getPartKind(part)];
      record(`${part.id}.label`);
      renderList();
    }
  }

  // --- Trial run ---------------------------------------------------------------------

  function renderRunButton() {
    ui.run.textContent = editor.running ? "Stop simulation" : "Start simulation";
  }

  function setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
  }

  function renderStatus() {
    const { preview } = editor;
    const [title, details] = ui.status.children;
    const disc = preview.disc ?? preview.wanted;
    setText(title, disc && !preview.error ? `${preview.message} · ${disc.label}` : preview.message);
    setText(details, preview.getDetails());
    title.classList.toggle("is-error", Boolean(preview.error));
    setText(ui.zoom, `${Math.round(editor.zoom * 100)}%`);
  }

  function runFrames() {
    const frame = (time) => {
      if (!ui.dialog.open) return;
      editor.frame(time);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  /**
   * @param {{ name?: string, preset?: string|null, parts?: object[], disc?: object|null,
   *   isNew?: boolean, takenNames?: string[] }} drive disc: the CD Disk that is inside now
   * @returns {Promise<{ name: string, preset: string|null, parts: object[] }|null>}
   */
  async function open({ name: label, preset: based = null, parts, disc = null, isNew = false, takenNames = [] } = {}) {
    if (!ui) build();
    labels = takenNames;
    name = String(label ?? "");
    isExisting = !isNew;
    named = isExisting;
    ui.name.value = name;
    showMessage("");
    ui.apply.textContent = isNew ? "Create" : "Save";
    const current = disc && {
      label: disc.getTipName(),
      geometry: disc.geometry,
      memory: disc.memory,
      color: disc.config.color
    };
    original = parts ?? [];
    renderDiscs(current);
    ui.showPane(isNew ? "library" : "settings");
    const closed = openDialog(ui.dialog);
    if (isNew) {
      loadTemplate(`alx:${DEFAULT_DRIVE.name}`);
    } else {
      preset = based;
      const type = ALX_DRIVES.find((drive) => drive.name === based)?.disc;
      ui.disc.value = current ? "current" : type ? `alx:${type}` : "";
      loadParts(structuredClone(original), discs.get(ui.disc.value) ?? null);
      picked = based ? `alx:${based}` : "";
      untouched = JSON.stringify(getRecords());
      renderLibrary();
      renderList();
    }
    history.reset(getState());
    runFrames();
    if ((await closed) !== "apply") return null;
    return { name: getName(), preset, parts: getRecords() };
  }

  return { open };
}
