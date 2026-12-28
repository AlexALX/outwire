// js/ui/nodes/cd/disc_sector_modal.js
// Window with the sectors of a CD Disk, one after another as ALX PC numbers them: as the bytes
// that it keeps in the cells, or as the numbers that are really written there.

import { CELLS_PER_SECTOR, getAlxSectorNumber, getAlxSectorPlaces } from "../../../libs/alx_pc/disc.js";
import { readDiscLayout } from "../../../libs/alx_pc/disc_layout.js";
import { findAlxDiscType } from "../../../libs/alx_pc/drives.js";
import { getDiscGeometry, getReachableSectors, sectorKey, sectorsOnTrack } from "../../../libs/cd/disc.js";
import { SectorArea } from "../../../libs/cd/sector_area.js";
import { findJump } from "../../../libs/cell_memory.js";
import { flashButton, parseNumber } from "../../common/dialog.js";
import { CELLS_PER_ROW } from "../memory/memory_dump.js";
import { createMemoryFrame } from "../memory/memory_frame.js";
import { PLACE, createMemoryPlace } from "../memory/memory_place.js";

// A page can not be higher than some millions of pixels, so a disc with more sectors than any of
// ALX PC is scrolled in pieces
const SECTORS_PER_PIECE = 4096;

const BAR = `
  <span class="segments">
    <button type="button" data-step="-1">Previous</button>
    <button type="button" data-step="1">Next</button>
  </span>
  <label>Track<input name="track" inputmode="numeric" autocomplete="off" /></label>
  <label>Sector<input name="sector" inputmode="numeric" autocomplete="off" /></label>
  <label>Stack<select name="stack"></select></label>
`;
const ACTIONS = `
  <span class="segments">
    <button type="button" data-jump="-1">Previous data</button>
    <button type="button" data-jump="1">Next data</button>
  </span>
`;

/** @param {{ getDiscName: (disc: object) => string }} page */
export function createDiscSectorModal({ getDiscName }) {
  let frame = null;
  let placeLine = null; // see createMemoryPlace()
  /**
   * disc, type: see findAlxDiscType(), whole: SectorArea of all sectors that ALX PC uses,
   * area: the one that is scrolled: `whole`, or a sector that is not in it,
   * others: SectorAreas of such sectors that were shown, by their keys,
   * start: number of the first sector of the piece, index: of the topmost sector in the area,
   * place: the cell of `whole` that was jumped to and where it was scrolled,
   * layout: see readDiscLayout(), memory, revision: of the disc when it was shown
   */
  let state = null;

  const build = () => {
    frame = createMemoryFrame({
      label: "Sectors of a CD Disk",
      icon: "disc",
      bar: BAR,
      actions: ACTIONS,
      place: PLACE,
      onScroll: showPlace,
      onHover: showPart,
      onPick: goToNumber,
      onMapResize: drawMap,
      onReveal: (area, cell) => (area === state.whole ? goToCell(cell) : showOther(area))
    });
    placeLine = createMemoryPlace(frame, goToCell);
    frame.form.addEventListener("change", readFields);
    frame.form.addEventListener("click", (e) => {
      const { step } = e.target.closest("button")?.dataset ?? {};
      if (step) goToNumber(state.index + Number(step));
    });
    for (const step of [-1, 1]) {
      const button = getJumpButton(step);
      button.addEventListener("click", () => jumpToData(step, button));
    }
  };

  const getJumpButton = (step) => frame.find(`[data-jump="${step}"]`);

  // --- Getting around ----------------------------------------------------------------

  /** Shows a sector from its first cell. */
  function goToNumber(number) {
    const start = number - (number % SECTORS_PER_PIECE);
    showArea(state.whole, start);
    showTop((number - start) * CELLS_PER_SECTOR);
  }

  /** Shows a cell of all sectors at the top and marks it. */
  function goToCell(cell) {
    const number = Math.floor(cell / CELLS_PER_SECTOR);
    const start = number - (number % SECTORS_PER_PIECE);
    showArea(state.whole, start);
    showTop(cell - start * CELLS_PER_SECTOR, { mark: true });
    state.place = { cell, scrollTop: frame.dump.el.scrollTop };
    showPart();
  }

  /** The cell that was jumped to, or null if it was scrolled away. */
  const getMarkedCell = () => (state.place?.scrollTop === frame.dump.el.scrollTop ? state.place.cell : null);

  function jumpToData(step, button) {
    const { whole, layout } = state;
    const { dump } = frame;
    const first = state.start * CELLS_PER_SECTOR;
    // The row on the top is already seen, but next to a marked cell there may be another file
    const top = first + dump.getTopCell() + (step > 0 ? CELLS_PER_ROW - 1 : 0);
    const screenEnd = first + dump.getBottomCell();
    const cell = findJump(whole, getMarkedCell() ?? top, step, { screenEnd, files: layout?.files });
    if (cell === null) flashButton(button, "No more data");
    else goToCell(cell);
  }

  /** Places outside of the disc become the nearest ones on it. */
  function goTo({ sector, track, stack }) {
    const { disc, type } = state;
    const { firstUsable, lastUsable, stacks } = disc.geometry;
    const clamp = (value, low, high) => Math.max(low, Math.min(high, Math.trunc(value)));
    const onDisc = clamp(track, firstUsable, lastUsable);
    const place = {
      track: onDisc,
      sector: clamp(sector, 0, sectorsOnTrack(onDisc) - 1),
      stack: clamp(stack, 0, stacks - 1)
    };
    const number = getAlxSectorNumber(disc.geometry, type, place);
    if (number !== null) {
      goToNumber(number);
      return;
    }
    const { others } = state;
    const key = sectorKey(place.sector, place.track, place.stack);
    if (!others.has(key)) others.set(key, new SectorArea(disc, [place]));
    showOther(others.get(key));
  }

  function showOther(area) {
    showArea(area, 0);
    showTop(0);
  }

  function readFields() {
    const { track, sector, stack } = frame.form.elements;
    const place = state.area.places[state.index];
    goTo({
      track: parseNumber(track.value) ?? place.track,
      sector: parseNumber(sector.value) ?? place.sector,
      stack: Number(stack.value)
    });
  }

  // --- Showing -----------------------------------------------------------------------

  function showArea(area, start) {
    if (state.area === area && state.start === start) return;
    Object.assign(state, { area, start });
    const first = start * CELLS_PER_SECTOR;
    frame.show({
      device: area,
      offset: first,
      length: Math.min(SECTORS_PER_PIECE * CELLS_PER_SECTOR, area.length - first),
      first,
      part: CELLS_PER_SECTOR,
      describe: (cell) => {
        const { track, sector } = area.places[Math.floor((first + cell) / CELLS_PER_SECTOR)];
        return `Cell ${first + cell} (track ${track}, sector ${sector})`;
      }
    });
  }

  /** Number of the sector in the area that a cell on the screen belongs to. */
  const getIndex = (cell) => state.start + Math.floor(cell / CELLS_PER_SECTOR);

  /** @param {{ mark?: boolean }} [options] see goTo() of the frame */
  function showTop(cell, options) {
    state.place = null;
    frame.goTo(cell, options);
    state.index = getIndex(cell);
    showFields({ force: true });
    showText();
    drawMap();
  }

  /** The text and the fields follow the topmost sector. */
  function showPlace() {
    if (!state?.area) return;
    drawMap();
    showPart();
    const index = getIndex(frame.dump.getTopCell());
    if (index === state.index) return;
    state.index = index;
    showFields();
    showText();
  }

  /** @param {{ force?: boolean }} [options] force: also the field where the user is typing */
  function showFields({ force = false } = {}) {
    const { area, whole, index } = state;
    const { track, sector, stack } = area.places[index];
    const { elements } = frame.form;
    for (const [name, value] of Object.entries({ track, sector, stack })) {
      if (force || document.activeElement !== elements[name]) elements[name].value = value;
    }
    for (const button of frame.form.querySelectorAll("[data-step]")) {
      button.disabled = area !== whole || !whole.places[index + Number(button.dataset.step)];
    }
    for (const step of [-1, 1]) getJumpButton(step).disabled = area !== whole;
  }

  function showText() {
    const { disc, area, whole, index } = state;
    const { track, sector, stack } = area.places[index];
    const first = index * CELLS_PER_SECTOR;
    const address =
      area === whole
        ? `ALX PC sector ${index}, cells ${first} to ${first + CELLS_PER_SECTOR - 1}.`
        : "ALX PC does not use this sector, so the addresses start at 0.";
    const onStack = disc.geometry.stacks > 1 ? `, stack ${stack}` : "";
    frame.setText({
      title: `${getDiscName(disc)}: track ${track}, sector ${sector}${onStack}`,
      info: area.getBlock(index) ? address : `${address} Nothing is written here.`
    });
  }

  /** The file with the cell under the cursor, the selected or the topmost one. */
  function showPart() {
    if (!state?.area) return;
    const { area, whole, start, layout } = state;
    const { dump } = frame;
    const first = start * CELLS_PER_SECTOR;
    const local = dump.hovered ?? dump.getVisibleSelected();
    const cell = local === null ? getMarkedCell() ?? first + dump.getTopCell() : first + local;
    placeLine.setText(area === whole && layout ? layout.describe(cell) : "");
  }

  function readLayout() {
    state.layout = readDiscLayout(state.whole);
    placeLine.setParts(state.layout?.parts ?? null);
    showPart();
  }

  function drawMap() {
    if (!state?.area) return;
    const { area, whole } = state;
    const { dump } = frame;
    frame.map.draw({
      area: whole,
      current: area === whole ? [dump.getTopCell(), dump.getBottomCell()].map(getIndex) : null
    });
  }

  /** A drive writes to the disc, or the user does it here. */
  function followDisc() {
    const { memory, memoryRevision: revision } = state.disc;
    if (memory === state.memory && revision === state.revision) return;
    Object.assign(state, { memory, revision });
    readLayout();
    showText();
    drawMap();
  }

  /**
   * @param {{ geometry: object, memory: Map<string, number[]>, memoryRevision?:
   *   number, writeSector: (sector: number, track: number, stack: number, block: number[]) => void
   *   }} disc e.g. a CD Disk entity; its memory is another Map or has another revision after a change
   * @param {{ track: number, sector: number }} spot the sector to show first
   */
  async function open(disc, spot) {
    if (!frame) build();
    const { geometry, memory, memoryRevision: revision } = disc;
    const type = findAlxDiscType(geometry, getDiscGeometry);
    const { places, stacks: used } = getAlxSectorPlaces(geometry, type);
    const whole = new SectorArea(disc, places, used.length);
    state = { disc, type, whole, area: null, others: new Map(), start: 0, index: 0, place: null };
    Object.assign(state, { layout: null, memory, revision });
    readLayout();

    const stacks = Array.from({ length: geometry.stacks }, (_, stack) => stack);
    const { stack } = frame.form.elements;
    stack.replaceChildren(...stacks.map((value) => new Option(value)));
    stack.closest("label").hidden = stacks.length < 2;
    const written = stacks.find((value) => memory.has(sectorKey(spot.sector, spot.track, value)));

    await frame.open(() => goTo({ ...spot, stack: written ?? getReachableSectors(geometry).stacks[0] }), followDisc);
    state = null;
  }

  return { open };
}
