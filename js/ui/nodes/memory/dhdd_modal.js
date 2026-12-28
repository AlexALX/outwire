// js/ui/nodes/memory/dhdd_modal.js
// Window with the memory of a DHDD, or of the whole hard drive that it is a bank of. A map
// next to the cells shows where the data is.

import { BYTES_PER_CELL, fitsCell, readCellImage } from "../../../libs/alx_pc/cells.js";
import { describeBankLoss } from "../../../libs/alx_pc/hdd_layout.js";
import { CELLS_PER_BLOCK, MemoryArea, findJump } from "../../../libs/cell_memory.js";
import { flashButton, pickFile } from "../../common/dialog.js";
import { addLocalNote } from "../../common/local_note.js";
import { createDeviceSaveModal } from "../device_save_modal.js";
import { readDhdds, writeDhdds } from "../device_tasks.js";
import { HDD_DEVICES, loadHddDevice } from "./hdd_dupe_files.js";
import { createMemoryFrame } from "./memory_frame.js";
import { PLACE, createMemoryPlace } from "./memory_place.js";

const BAR = `
  <span class="segments" role="group" aria-label="Memory" data-areas>
    <button type="button" data-area="bank">This bank</button>
    <button type="button" data-area="hdd">Whole HDD</button>
  </span>
  <label data-hint="Number of a cell, or 0x... for a byte as in the left column">
    Go to cell<input name="cell" class="memory-cell-field" autocomplete="off" spellcheck="false" />
  </label>
  <span class="segments">
    <button type="button" data-jump="-1">Previous data</button>
    <button type="button" data-jump="1">Next data</button>
  </span>
`;
const ONLY_DHDD = { id: "", title: "Only DHDD" }; // see HDD_DEVICES
const ACTIONS = `
  <button type="button" data-action="load" data-hint="An AdvDupe2 file with DHDDs, or an image">Load File</button>
  <button type="button" data-action="save" data-hint="An AdvDupe2 file for the game, or an image">Save to File</button>
`;

function formatSize(cells) {
  const bytes = cells * BYTES_PER_CELL;
  if (bytes < 1024) return `${bytes} bytes`;
  const kb = Math.round((bytes / 1024) * 10) / 10;
  return kb < 1024 ? `${kb} KB` : `${Math.round((kb / 1024) * 10) / 10} MB`;
}

/** Cell that the user means: its number, or a byte as 0x... Null: not a number. */
export function parseCell(text) {
  const clean = text.trim();
  if (/^0x[0-9a-f]+$/i.test(clean)) return Math.floor(Number(clean) / BYTES_PER_CELL);
  return /^\d+$/.test(clean) ? Number(clean) : null;
}

/** Without zeros, as a DHDD keeps them. @param {Float64Array|number[]} cells @returns {Map<number, number>} */
function toMemory(cells) {
  const memory = new Map();
  cells.forEach((value, cell) => {
    if (value) memory.set(cell, value);
  });
  return memory;
}

/**
 * @param {{ onWrite: () => void, findUse: (dhdd: object) => object, saveFile: (file: object) => Promise,
 *   getDisplayName: (entity: object) => string, findUsbChip: (chip: object) => object|null,
 *   readCode: (path: string) => Promise<string|null> }} page
 *   onWrite: the user has changed a memory, findUse: see findDhddUse(), saveFile: gets { fileName, format, content },
 *   getDisplayName: see CircuitWorld, findUsbChip: see libs/alx_pc/hdd.js, readCode: see loadHddDevice()
 */
export function createDhddModal({ onWrite, findUse, saveFile, getDisplayName, findUsbChip, readCode }) {
  const saveModal = createDeviceSaveModal({
    title: "Save Memory to File",
    optionsKey: "e2nodes.dhddSaveOptions",
    fallback: "memory",
    imageHint: ", only the bytes of all cells",
    hint: 'To keep it in the browser, save its nodes as a part: "Save as part..." in the menu of the right mouse button.'
  });
  let frame = null;
  let placeLine = null; // see createMemoryPlace()
  let wantsWhole = false; // the user has picked the whole hard drive before
  /**
   * dhdd, use: see findDhddUse(), hdd: MemoryArea of all its banks, whole: all of them are shown,
   * shown: DHDDs on the screen, area: MemoryArea of them, start: its first cell in hdd,
   * layout: see readHddLayout(), device: reads and writes the cells of hdd,
   * place: the cell that was jumped to and where it was scrolled, revision: of hdd on the screen
   */
  let state = null;

  const build = () => {
    frame = createMemoryFrame({
      label: "Memory of a DHDD",
      icon: "drive",
      bar: BAR,
      actions: ACTIONS,
      place: PLACE,
      onScroll: showPlace,
      onHover: showPart,
      onPick: (block) => frame.dump.scrollToCell(block * CELLS_PER_BLOCK),
      onMapResize: drawMap,
      onReveal: () => switchArea(true) // only another bank can be not on the screen
    });
    addLocalNote(frame.find(".window-header"), "afterend", { isStrip: true });
    placeLine = createMemoryPlace(frame, goTo);
    frame.find('[data-action="load"]').addEventListener("click", loadFile);
    frame.find('[data-action="save"]').addEventListener("click", saveMemory);
    frame.form.addEventListener("submit", readField);
    frame.form.elements.cell.addEventListener("change", readField);
    frame.form.addEventListener("click", (e) => {
      const button = e.target.closest("button");
      const { area, jump } = button?.dataset ?? {};
      if (area) switchArea(area === "hdd");
      if (jump) jumpToData(Number(jump), button);
    });
  };

  const getCell = () => {
    const { place } = state;
    return place?.scrollTop === frame.dump.el.scrollTop ? place.cell : frame.dump.getTopCell();
  };

  /** Shows a cell at the top and marks it. */
  function goTo(cell) {
    const { dump } = frame;
    const target = Math.max(0, Math.min(state.area.length - 1, cell));
    frame.goTo(target, { mark: true });
    state.place = { cell: target, scrollTop: dump.el.scrollTop };
    showPlace();
  }

  function readField() {
    const cell = parseCell(frame.form.elements.cell.value);
    if (cell === null) showPlace({ force: true });
    else if (cell !== getCell()) goTo(cell);
  }

  function jumpToData(step, button) {
    // The row on the top is already seen
    const { dump } = frame;
    const top = getCell();
    const from = step > 0 ? Math.max(top, dump.getTopCell() + 3) : top;
    const cell = findJump(state.area, from, step, { screenEnd: dump.getBottomCell() });
    if (cell === null) flashButton(button, "No more data");
    else goTo(cell);
  }

  function switchArea(whole) {
    if (whole === state.whole) return;
    // The same cell stays on the screen, if this bank has it
    const cell = getCell() + state.start;
    wantsWhole = whole;
    frame.dump.selection = null;
    showArea(whole);
    const same = cell - state.start;
    frame.dump.scrollToCell(same >= 0 && same < state.area.length ? same : 0);
    frame.selectTop();
    showPlace();
  }

  function showArea(whole) {
    const { dhdd, use, hdd } = state;
    const shown = whole ? use.banks : [dhdd];
    const area = whole ? hdd : new MemoryArea([dhdd.memory]);
    const start = whole ? 0 : use.banks.indexOf(dhdd) * dhdd.memory.length;
    Object.assign(state, { whole, shown, area, start, place: null });
    render();
  }

  /** The field and the mark on the map follow the scrolling. */
  function showPlace({ force = false } = {}) {
    if (!state?.area) return;
    const { cell } = frame.form.elements;
    if (force || document.activeElement !== cell) cell.value = getCell();
    showPart();
    drawMap();
  }

  /** What the cell is for: the one under the cursor, the selected or the topmost one. */
  function showPart() {
    if (!state?.area) return;
    const { layout, start } = state;
    const { dump } = frame;
    const cell = dump.hovered ?? dump.getVisibleSelected() ?? getCell();
    placeLine.setText(layout?.describe(start + cell) ?? "");
  }

  /** Follows what the firmware writes: the text and the list of the parts. */
  function readLayout() {
    const { hdd, use, area, start } = state;
    state.revision = hdd.revision;
    state.layout = use.readLayout(hdd);
    const parts = state.layout?.parts
      .map((part) => ({ ...part, cell: part.cell - start }))
      .filter(({ cell }) => cell >= 0 && cell < area.length);
    placeLine.setParts(parts ?? null);
  }

  function drawMap() {
    if (!state?.area) return;
    const { area } = state;
    frame.map.draw({
      area,
      columns: area.banks.length > 1 ? 16 : 8,
      current: [frame.dump.getTopCell(), frame.dump.getBottomCell()].map((cell) => Math.floor(cell / CELLS_PER_BLOCK))
    });
  }

  function showText() {
    const { dhdd, whole, area } = state;
    const { banks, chip } = state.use;
    const { written, length } = area;
    const part = `Bank ${banks.indexOf(dhdd) + 1} of ${banks.length}: `;
    const place = whole ? `${banks.length} banks: ` : banks.length > 1 ? part : "";
    frame.setText({
      title: getDisplayName(whole ? chip : dhdd),
      info:
        `${place}${length} cells, ${formatSize(length)}. ` +
        (written ? `In use: ${written} cells, ${formatSize(written)}.` : "Nothing is written here.")
    });
  }

  /** The user sees changes that are not saved too, so they go into the file. */
  async function saveMemory() {
    const { hdd, device, dhdd, use, whole } = state;
    const banks = use.banks.map(({ allowWrite, rom }, i) => {
      const cells = Float64Array.from({ length: hdd.bankLength }, (_, cell) => frame.edits.read(device, i * hdd.bankLength + cell));
      return { cells, allowWrite, rom };
    });
    const usbChip = use.isDrive ? findUsbChip(use.chip) : null;
    const usbName = String(usbChip?.inputs.get("USB_NAME")?.value ?? "");
    const devices = new Map(); // what was loaded for them
    const getDevice = async (id) => {
      if (!devices.has(id)) devices.set(id, loadHddDevice(id, readCode));
      return { ...await devices.get(id), name: usbName };
    };
    const variants = Object.entries(HDD_DEVICES).map(([id, { title }]) => ({ id, title }));
    const describeFile = (saved) => {
      const lost = saved.reduce((sum, { cells }) => sum + cells.reduce((count, value) => count + !fitsCell(value), 0), 0);
      return {
        note: lost ? `Numbers cut to 4 bytes in the image: ${lost}.` : "",
        ...(use.isDrive && { variants: saved.length > 1 ? variants : [...variants, ONLY_DHDD] }),
        write: async (format, id) =>
          writeDhdds({ banks: saved, name: dhdd.wireName ?? "", device: id && format !== "img" ? await getDevice(id) : null }, format)
      };
    };
    const files = [{
      ...describeFile(banks),
      title: `Whole HDD (${banks.length} banks)`,
      name: usbName || getDisplayName(use.isDrive ? use.chip : dhdd),
      variant: usbChip ? "flash" : "hdd"
    }];
    if (banks.length > 1) {
      const index = use.banks.indexOf(dhdd);
      files.push({
        ...describeFile([banks[index]]),
        title: `Only bank ${index + 1}`,
        name: getDisplayName(dhdd),
        variant: ONLY_DHDD.id,
        warning: describeBankLoss(banks.map(({ cells }) => cells), index)
      });
    }
    const result = await saveModal.open(files, whole ? 0 : files.length - 1);
    if (result) await saveFile(result);
  }

  /** @returns {Promise<Map<number, number>[]>} cells of the banks on the screen */
  async function readMemories(file, { area, shown, use, whole }) {
    const hint = !whole && use.banks.length > 1 ? " Try the whole HDD." : "";
    if (!file.size) throw new Error("This file is empty.");
    if (/\.img$/i.test(file.name)) {
      if (file.size > area.length * BYTES_PER_CELL) {
        throw new Error(`An image of ${formatSize(file.size / BYTES_PER_CELL)} does not fit into ${formatSize(area.length)}.${hint}`);
      }
      const image = new Uint8Array(await file.arrayBuffer()), bytes = area.bankLength * BYTES_PER_CELL;
      return shown.map((_, i) => readCellImage(image.subarray(i * bytes, (i + 1) * bytes), use.isSigned));
    }
    const banks = await readDhdds(new Uint8Array(await file.arrayBuffer()));
    if (banks.length > shown.length) {
      throw new Error(`This file has ${banks.length} DHDDs, and ${shown.length > 1 ? `here are ${shown.length}` : "here is only one"}.${hint}`);
    }
    return shown.map((_, i) => toMemory(banks[i]?.cells ?? []));
  }

  async function loadFile() {
    const target = state;
    const file = await pickFile(".txt,.json,.img");
    if (!file || state !== target) return;
    let memories;
    try {
      memories = await readMemories(file, target);
    } catch (err) {
      if (state === target) frame.showMessage(err.message, { isError: true });
      return;
    }
    if (state !== target) return;
    const { area, shown, device, start } = target;
    // It is written at once, over the changes that are not saved too
    const { edits } = frame;
    const takeEdits = () => edits.take(device, start, area.length);
    const before = shown.map(({ memory }) => new Map(memory));
    const unsaved = takeEdits();
    edits.pushStep(() => {
      takeEdits();
      shown.forEach((dhdd, i) => dhdd.replaceMemory(before[i]));
      edits.put(device, unsaved);
    });
    shown.forEach((dhdd, i) => dhdd.replaceMemory(memories[i]));
    onWrite();
    frame.refresh();
    const count = memories.reduce((sum, { size }) => sum + size, 0);
    frame.showMessage(`${file.name} loaded: ${formatSize(count)} of data. Ctrl+Z brings the old data back.`);
  }

  function render() {
    const { whole, area, use, device, start } = state;
    for (const button of frame.form.querySelectorAll("[data-area]")) {
      button.setAttribute("aria-pressed", String((button.dataset.area === "hdd") === whole));
    }
    showText();
    readLayout();
    frame.show({
      device,
      offset: start,
      length: area.length,
      isSigned: use.isSigned,
      describe: (cell) => {
        if (!whole) return `Cell ${cell}`;
        const [bank, address] = area.locate(cell);
        return `Cell ${cell} (bank ${bank + 1}, cell ${address})`;
      }
    });
    showPlace();
  }

  /**
   * @param {{ label: string, memory: import("../../../libs/cell_memory.js").CellMemory }} dhdd
   * @param {number|null} [cell] what to show first
   */
  async function open(dhdd, cell = null) {
    if (!frame) build();
    const use = findUse(dhdd);
    const isPart = use.banks.length > 1;
    const hdd = new MemoryArea(use.banks.map(({ memory }) => memory));
    const device = {
      read: (cell) => hdd.read(cell),
      write: (cells) => {
        for (const [cell, value] of cells) {
          const [bank, address] = hdd.locate(cell);
          use.banks[bank].setCell(address, value);
        }
        onWrite();
      }
    };
    state = { dhdd, use, hdd, device, whole: false, shown: [], area: null, start: 0 };
    Object.assign(state, { layout: null, place: null, revision: -1 });
    frame.find("[data-areas]").hidden = !isPart;
    await frame.open(
      () => {
        const whole = isPart && wantsWhole;
        showArea(whole);
        const start = whole ? use.banks.indexOf(dhdd) * dhdd.memory.length : 0;
        frame.dump.scrollToCell(start + (cell ?? 0));
        showPlace();
      },
      () => {
        if (hdd.revision === state.revision) return;
        showText();
        readLayout();
        showPlace();
      }
    );
    state = null;
  }

  return { open };
}
