// js/ui/nodes/memory/memory_frame.js
// The common part of the windows that show cells of a memory: HEX or numbers, the cell under
// the cursor, selecting, copying and editing. What is shown and how to get around is up to the
// owner.

import { BYTES_PER_CELL, fitsCell } from "../../../libs/alx_pc/cells.js";
import { MemoryMapView } from "../../../libs/memory_map_view.js";
import { askConfirm } from "../../common/ask_modal.js";
import { createDialog, drawHeader, openDialog } from "../../common/dialog.js";
import { drawIcon } from "../../common/icons.js";
import { EditBuffer } from "./edit_buffer.js";
import { MemoryDump, toHex } from "./memory_dump.js";
import { parseBytes, parseCellValue, parseCellValues, replaceBytes } from "./memory_edit.js";

const REFRESH_MS = 300; // the memory may change while the window is open
const HINT = "Point at a cell to see its number and its bytes.";
const ARROWS = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1]
};

const getTemplate = ({ label, icon, bar, actions, place }) => `
  ${drawHeader({ icon, note: label, tone: "memory", close: 'data-action="close"' })}
  <form class="memory-bar" novalidate>
    ${bar}
    <span class="segments memory-modes" role="group" aria-label="Show the cells as">
      <button type="button" data-mode="hex">HEX</button>
      <button type="button" data-mode="raw">Raw numbers</button>
    </span>
  </form>
  <div class="memory-line">
    <p class="memory-info" role="status"></p>
    <button type="button" data-action="edit" aria-pressed="false">${drawIcon("edit")}Edit Mode</button>
    ${actions}
  </div>
  ${place}
  <div class="memory-body">
    <div class="memory-view" tabindex="0" role="region" aria-label="Cells"></div>
    <div class="memory-map">
      <canvas role="img" aria-label="Map of the memory" data-hint="Click to see the cells"></canvas>
    </div>
  </div>
  <form class="memory-edit" novalidate hidden>
    <label><span></span><input name="value" autocomplete="off" spellcheck="false" /></label>
    <p>Or type over the bytes or the text. Del makes zeros, Ctrl+Z undoes it. Red is not saved yet.</p>
  </form>
  <footer class="window-footer">
    <output class="memory-cell"></output>
    <button type="button" data-action="copy"></button>
    <button type="button" class="primary" data-action="write" data-hint="Write the changes to the memory" hidden>
      Save
    </button>
    <button type="button" data-action="close">Close</button>
  </footer>
`;

/** Always two lines, or the footer would get higher and lower while the mouse goes over the cells. */
function describeCell(value, place) {
  const parts = [value];
  if (!fitsCell(value)) parts.push("does not fit into 4 bytes");
  else {
    if (value < 0) parts.push(`unsigned ${value >>> 0}`);
    parts.push(`0x${toHex(value >>> 0, 8)}`);
  }
  return `${place}\n${parts.join(", ")}`;
}

/** What the button would copy: the bytes, their text or the numbers. */
function describeSelection({ pane, from, to }) {
  const bytes = to - from + 1;
  if (pane === "raw") return bytes > 4 ? `${bytes / 4} numbers` : "number";
  return `${bytes} byte${bytes > 1 ? "s" : ""} as ${pane === "hex" ? "HEX" : "text"}`;
}

/**
 * @param {{ label: string, icon: string, bar?: string, actions?: string, place?: string, onScroll?: () => void,
 *   onHover?: () => void, onPick: (block: number) => void, onMapResize: () => void,
 *   onReveal: (device: object, cell: number) => void }} options
 *   label: what the window shows, below its title; icon: see icons.js; bar, actions, place: HTML of the owner in the line with the controls,
 *   next to the button "Edit Mode" and above the cells; onHover: another cell is under the cursor or
 *   selected; onPick: a block of the map was clicked; onMapResize: the map has to be drawn again;
 *   onReveal: show() has to be called for a place with this cell of a device, see show()
 */
export function createMemoryFrame({ label, icon, bar = "", actions = "", place = "", ...events }) {
  const { onScroll, onHover, onPick, onMapResize, onReveal } = events;
  const dialog = createDialog("window memory-modal", label, getTemplate({ label, icon, bar, actions, place }));
  const find = (selector) => dialog.querySelector(selector);
  const title = find("strong");
  const info = find(".memory-info");
  const cellInfo = find(".memory-cell");
  const copy = find('[data-action="copy"]');
  const editButton = find('[data-action="edit"]');
  const saveButton = find('[data-action="write"]');
  const editForm = find(".memory-edit");
  const valueField = editForm.elements.value;
  const dump = new MemoryDump(find(".memory-view"), { onHover: showCell, onSelect: showSelection, onScroll });
  const map = new MemoryMapView(find(".memory-map canvas"), { drag: true, onPick });
  const edits = new EditBuffer();
  let mode = "hex";
  let source = null; // see show()
  let follow = () => {}; // see open()
  let isEditing = false;
  let hasMessage = false; // instead of the cell under the cursor
  let copyTimer = 0;

  const getName = (cell) => source.describe?.(cell) ?? `Cell ${(source.first ?? 0) + cell}`;

  function showCell(cell) {
    hasMessage = false;
    cellInfo.classList.remove("is-error");
    cellInfo.classList.toggle("is-message", cell === null);
    cellInfo.value = cell === null ? HINT : describeCell(source.read(cell), getName(cell));
    onHover?.();
  }

  /** A message instead of the cell, until the cursor points at another one. */
  function showMessage(text, { isError = false } = {}) {
    hasMessage = true;
    cellInfo.value = text;
    cellInfo.classList.add("is-message");
    cellInfo.classList.toggle("is-error", isError);
  }

  function showSelection() {
    const { selection } = dump;
    copy.disabled = !selection;
    copy.textContent = selection ? `Copy ${describeSelection(selection)}` : "Copy";
    showValue();
    onHover?.();
  }

  async function copySelection() {
    if (!dump.selection) return;
    try {
      await navigator.clipboard.writeText(dump.getSelectedText());
      copy.textContent = "Copied";
    } catch {
      copy.textContent = "The browser did not allow to copy";
    }
    clearTimeout(copyTimer);
    copyTimer = setTimeout(showSelection, 1500);
  }

  // --- Editing ---------------------------------------------------------------------

  /** The number of the selected cell in its field, unless the user is typing there. */
  function showValue({ force = false } = {}) {
    if (!isEditing || !source) return;
    const cell = dump.selectedCell;
    valueField.disabled = cell === null;
    editForm.querySelector("span").textContent = cell === null ? "No cell is selected" : getName(cell);
    if (force || document.activeElement !== valueField) valueField.value = cell === null ? "" : source.read(cell);
  }

  /** While editing something is always selected, so that typing has a place to go. */
  function selectTop() {
    if (isEditing && !dump.selection) dump.selectAt(dump.getTopCell() * BYTES_PER_CELL);
  }

  /** The button stays after editing for as long as there is something to save. */
  function showUnsaved() {
    saveButton.hidden = !isEditing && edits.isEmpty;
    saveButton.disabled = edits.isEmpty;
  }

  function setEditing(next) {
    isEditing = next;
    editButton.setAttribute("aria-pressed", String(next));
    editForm.hidden = !next;
    showUnsaved();
    selectTop();
    showValue({ force: true });
  }

  function refresh() {
    follow();
    dump.refresh();
    showValue();
    showUnsaved();
  }

  /** Changes cells on the screen only, see save(). @param {Map<number, number>} cells cell -> its new number */
  function write(cells) {
    const { device, offset } = source;
    const onDevice = new Map(Array.from(cells, ([cell, value]) => [offset + cell, value]));
    edits.edit(device, onDevice, { device, byte: offset * BYTES_PER_CELL + dump.selection.from });
    refresh();
  }

  function save() {
    const count = edits.save();
    refresh();
    showMessage(`Saved: ${count} cell${count > 1 ? "s" : ""}.`);
    dump.el.focus(); // the button is disabled now
  }

  function writeBytes(first, bytes) {
    const room = source.length * BYTES_PER_CELL - first;
    if (bytes.length && room > 0) write(replaceBytes(source, first, bytes.slice(0, room)));
  }

  function undoLast() {
    const step = edits.undo();
    if (!step) {
      showMessage("There is nothing to undo.");
      return;
    }
    if (step.place) {
      const { device, byte } = step.place;
      const cell = Math.floor(byte / BYTES_PER_CELL);
      const isHere = device === source.device && cell >= source.offset && cell < source.offset + source.length;
      if (!isHere) onReveal(device, cell);
      dump.selectAt(byte - source.offset * BYTES_PER_CELL);
    }
    refresh();
  }

  async function close() {
    const isSure = edits.isEmpty || await askConfirm({
      title: "Close without Saving?", text: "The red cells are not saved yet, their changes will be lost.", apply: "Close", isDanger: true
    });
    if (isSure) dialog.close();
  }

  /** A key over the cells. @returns {boolean} false: it is not for editing */
  function typeKey({ key }) {
    const { pane, from, to } = dump.selection;
    if (ARROWS[key]) {
      dump.moveSelection(...ARROWS[key]);
    } else if (key === "Delete") {
      writeBytes(from, new Array(to - from + 1).fill(0));
    } else if (pane === "raw" && /^[-\d.]$/.test(key)) {
      valueField.value = key;
      valueField.focus();
    } else if (pane === "hex" && /^[\da-f]$/i.test(key)) {
      const digit = Number.parseInt(key, 16);
      const shift = (from % BYTES_PER_CELL) * 8;
      const byte = (source.read(Math.floor(from / BYTES_PER_CELL)) >>> shift) & 0xff;
      const { isHalfTyped } = dump;
      writeBytes(from, [isHalfTyped ? (byte & 0xf0) | digit : (digit << 4) | (byte & 0x0f)]);
      dump.selectAt(from + (isHalfTyped ? 1 : 0), { isHalfTyped: !isHalfTyped });
    } else if (pane === "text" && [...key].length === 1) {
      const bytes = [...new TextEncoder().encode(key)];
      writeBytes(from, bytes);
      dump.selectAt(from + bytes.length);
    } else {
      return false;
    }
    return true;
  }

  function paste(text) {
    const { pane, from } = dump.selection;
    if (pane === "raw") {
      const values = parseCellValues(text);
      if (!values) return showMessage("Only numbers can be pasted here.", { isError: true });
      const cell = Math.floor(from / BYTES_PER_CELL);
      return write(new Map(values.slice(0, source.length - cell).map((value, i) => [cell + i, value])));
    }
    const bytes = pane === "hex" ? parseBytes(text) : [...new TextEncoder().encode(text)];
    if (!bytes) return showMessage("Only bytes written as HEX can be pasted here.", { isError: true });
    return writeBytes(from, bytes);
  }

  editButton.addEventListener("click", () => {
    setEditing(!isEditing);
    dump.el.focus();
  });
  saveButton.addEventListener("click", save);
  for (const button of dialog.querySelectorAll('[data-action="close"]')) button.addEventListener("click", close);
  editForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const value = parseCellValue(valueField.value);
    const cell = dump.selectedCell;
    if (value === null) {
      showMessage("This is not a number.", { isError: true });
      return;
    }
    if (value !== source.read(cell)) write(new Map([[cell, value]]));
    // Ready for the next cell
    dump.selectAt((cell + 1) * BYTES_PER_CELL);
    showValue({ force: true });
    valueField.select();
  });
  valueField.addEventListener("blur", () => showValue({ force: true }));
  valueField.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    e.preventDefault(); // the window stays open
    dump.el.focus();
  });
  dump.el.addEventListener("keydown", (e) => {
    if (!isEditing || !dump.selection || e.ctrlKey || e.metaKey || e.altKey) return;
    if (typeKey(e)) e.preventDefault();
  });
  // Firefox does not tell the focused element about it, only the page
  document.addEventListener("paste", (e) => {
    if (!isEditing || !dialog.open || !dump.selection || document.activeElement?.matches("input, select")) return;
    e.preventDefault();
    paste(e.clipboardData.getData("text/plain"));
  });

  function render() {
    for (const button of dialog.querySelectorAll("[data-mode]")) {
      button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
    }
    dump.show(source, mode);
    showCell(dump.hovered);
    showSelection();
  }

  find("form").addEventListener("submit", (e) => e.preventDefault());
  find(".memory-modes").addEventListener("click", (e) => {
    const picked = e.target.closest("button")?.dataset.mode;
    if (!picked) return;
    mode = picked;
    render();
    if (isEditing) dump.el.focus();
  });
  copy.addEventListener("click", copySelection);
  new ResizeObserver(() => onMapResize()).observe(map.canvas);
  dialog.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !e.defaultPrevented && !edits.isEmpty) {
      e.preventDefault(); // the browser would close the window without asking
      close();
      return;
    }
    if (!(e.ctrlKey || e.metaKey) || e.target.closest("input, select")) return;
    if (e.code === "KeyA") dump.selectAll();
    else if (e.code === "KeyC") copySelection();
    else if (e.code === "KeyZ" && !e.shiftKey) undoLast();
    else return;
    e.preventDefault();
  });

  return {
    form: find("form"),
    dump,
    map,
    find,
    edits,
    refresh,
    selectTop,
    showMessage,

    /**
     * Makes a cell the topmost one. The selection stays there only while editing.
     * @param {{ mark?: boolean }} [options] mark: the whole cell is selected in any case
     */
    goTo(cell, { mark = false } = {}) {
      dump.scrollToCell(cell);
      const from = cell * BYTES_PER_CELL;
      if (mark) dump.select({ pane: dump.mode === "hex" ? "hex" : "raw", from, to: from + BYTES_PER_CELL - 1 });
      else if (isEditing) dump.selectAt(from);
      else dump.select(null);
    },

    setText(texts) {
      title.textContent = texts.title;
      info.textContent = texts.info;
    },

    /** The number of a cell as it is shown, with the changes that are not saved yet. */
    read: (cell) => source.read(cell),

    /**
     * @param {{ device: object, offset?: number, length: number, first?: number, part?: number,
     *   describe?: (cell: number) => string, isSigned?: boolean }} next what to show: `length` cells
     *   of a device from `offset` on, see EditBuffer; first, part: see MemoryDump.show();
     *   describe: name of a cell, for the line at the bottom; isSigned: see replaceBytes()
     */
    show({ device, offset = 0, ...view }) {
      source = {
        ...view,
        device,
        offset,
        read: (cell) => edits.read(device, offset + cell),
        getOld: (cell) => edits.getOld(device, offset + cell)
      };
      render();
    },

    /**
     * Opens the window until the user closes it.
     * @param {() => void} fill shows the contents, called once the window has its size
     * @param {() => void} onTick called while it is open, to follow changes
     */
    async open(fill, onTick) {
      follow = onTick;
      setEditing(false);
      const closed = openDialog(dialog);
      dump.el.focus();
      fill();
      const timer = setInterval(() => {
        refresh();
        if (!hasMessage) showCell(dump.hovered);
      }, REFRESH_MS);
      await closed;
      clearInterval(timer);
      dump.clear();
      source = null;
      edits.clear();
    }
  };
}
