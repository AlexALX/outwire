// js/ui/nodes/scene/scene_layout.js
// Places in the scene. Its units are pixels as long as it is not scaled, and the page scales it until all of it can be seen.

import { getCommonBox } from "../node_clipboard.js";

const MAX_SCALE = 3; // a single button does not get as big as the page
const GAP = 24; // units between something new and the rest
const ROW_WIDTH = 1700; // units, then the next row begins
export const GRID = 8; // units, so that things stand in one line

/** @typedef {{ x: number, y: number, width: number, height: number }} Box */
/** @typedef {{ scale: number, left: number, top: number }} Fit from units to pixels of the page: left, top: where 0 is */

export const toPixels = ({ x, y, width, height }, { scale, left, top }) =>
  ({ x: left + x * scale, y: top + y * scale, width: width * scale, height: height * scale });

/** @param {{ x: number, y: number, size: number }} box in pixels, as those of windows @returns {{ x: number, y: number, width: number }} */
export function toUnits({ x, y, size }, { scale, left, top }) {
  const snap = (value) => Math.round(value / GRID) * GRID;
  return { x: snap((x - left) / scale), y: snap((y - top) / scale), width: Math.max(GRID, snap(size / scale)) };
}

/**
 * Shows all of the scene, in the middle of the room.
 * @param {Box[]} boxes in units, at least one
 * @param {{ width: number, height: number }} room in pixels
 * @param {number} [share] of the room that it takes, 1: all of it
 * @returns {Fit}
 */
export function fitScene(boxes, room, share = 1) {
  const { x, y, width, height } = getCommonBox(boxes);
  const scale = Math.min(MAX_SCALE, room.width / width, room.height / height) * share;
  return { scale, left: (room.width - width * scale) / 2 - x * scale, top: (room.height - height * scale) / 2 - y * scale };
}

const MAX_ZOOM = 8;

/**
 * What the user looks at: k: how much bigger than the whole scene, x, y: the place in units that is in the middle of the room. null: all of it.
 * @typedef {{ k: number, x: number, y: number }|null} Zoom
 */

/** Only what could be seen without zoom is shown, so the place below the cursor never has to give way. @returns {Zoom} */
function limitZoom({ k, x, y }, { scale, left, top }, room) {
  if (k < 1.001) return null;
  const limit = (value, start, space) => {
    const from = -start / scale, size = space / scale, half = size / k / 2;
    return Math.max(from + half, Math.min(from + size - half, value));
  };
  return { k, x: limit(x, left, room.width), y: limit(y, top, room.height) };
}

/** @param {Fit} fit of the whole scene @param {Zoom} zoom @returns {Fit} of what can be seen */
export function zoomFit(fit, zoom, room) {
  if (!zoom) return fit;
  const scale = fit.scale * zoom.k;
  return { scale, left: room.width / 2 - zoom.x * scale, top: room.height / 2 - zoom.y * scale };
}

/**
 * Moves the scene and then makes it bigger or smaller.
 * @param {Zoom} zoom
 * @param {Fit} fit of the whole scene
 * @param {{ width: number, height: number }} room in pixels
 * @param {{ dx?: number, dy?: number, factor?: number, place?: { x: number, y: number } }} change place: in the room, what is there stays
 *   there. By default its middle
 * @returns {Zoom}
 */
export function changeZoom(zoom, fit, room, { dx = 0, dy = 0, factor = 1, place = { x: room.width / 2, y: room.height / 2 } }) {
  const { scale, left, top } = zoomFit(fit, zoom, room);
  const k = Math.max(1, Math.min(MAX_ZOOM, (zoom?.k ?? 1) * factor)), next = fit.scale * k;
  const unit = { x: (place.x - left - dx) / scale, y: (place.y - top - dy) / scale };
  return limitZoom({ k, x: unit.x + (room.width / 2 - place.x) / next, y: unit.y + (room.height / 2 - place.y) / next }, fit, room);
}

/** The scene has got another scale, but the user looks at the same place of it as before. @param {Zoom} zoom @returns {Zoom} */
export const keepZoom = (zoom, fit, next, room) =>
  zoom && changeZoom({ ...zoom, k: zoom.k * fit.scale / next.scale }, next, room, {});

/** How far these boxes can go together without leaving the room, all in pixels. @returns {{ dx: number, dy: number }} */
export function limitMove(boxes, dx, dy, room) {
  const { x, y, width, height } = getCommonBox(boxes);
  const limit = (value, start, size, space) => Math.max(Math.min(0, -start), Math.min(Math.max(0, space - start - size), value));
  return { dx: limit(dx, x, width, room.width), dy: limit(dy, y, height, room.height) };
}

/** Is all of it in the room? @param {number} [margin] pixels at its edges */
export const isInRoom = (boxes, fit, room, margin = 0) => boxes.every((box) => {
  const { x, y, width, height } = toPixels(box, fit);
  return x >= margin - 1 && y >= margin - 1 && x + width <= room.width - margin + 1 && y + height <= room.height - margin + 1;
});

/**
 * Where something new goes: screens and cards beside each other, and what the player presses below them.
 * @param {(Box & { isControl: boolean })[]} others
 * @param {{ width: number, height: number }} size
 * @param {boolean} isControl
 * @returns {{ x: number, y: number }}
 */
export function findScenePlace(others, { width, height }, isControl) {
  if (!others.length) return { x: 0, y: 0 };
  const { x: left, y: top } = getCommonBox(others);
  const getEnd = (box) => box.y + box.height + GAP;
  const views = others.filter((other) => !other.isControl);
  const start = isControl && views.length ? Math.max(...views.map(getEnd)) : top;
  const columns = [left, ...others.map((box) => box.x + box.width + GAP)].filter((x) => x === left || x + width <= left + ROW_WIDTH);
  const rows = [start, ...others.map(getEnd).filter((y) => y > start)].sort((a, b) => a - b);
  const isFree = (x, y) => others.every((box) =>
    x >= box.x + box.width + GAP || x + width + GAP <= box.x || y >= box.y + box.height + GAP || y + height + GAP <= box.y);
  for (const y of rows) {
    const x = columns.sort((a, b) => a - b).find((column) => isFree(column, y));
    if (x !== undefined) return { x, y };
  }
  return { x: left, y: rows.at(-1) }; // below everything
}

/**
 * What lies on these panels: everything smaller that has its middle there, and what lies on the panels among that.
 * @param {(Box & { id: string, isPanel?: boolean })[]} boxes all that is in the scene
 * @param {string[]} ids of panels, others have nothing on them
 * @returns {string[]} with the given ones
 */
export function withPanelContent(boxes, ids) {
  const found = new Set(ids);
  for (const id of found) { // it goes on with those that are added
    const panel = boxes.find((box) => box.id === id);
    if (!panel?.isPanel) continue;
    for (const { id: otherId, x, y, width, height } of boxes) {
      const left = x + width / 2 - panel.x, top = y + height / 2 - panel.y;
      const isOn = left >= 0 && top >= 0 && left <= panel.width && top <= panel.height;
      if (isOn && width * height < panel.width * panel.height) found.add(otherId);
    }
  }
  return [...found];
}

/** A panel is pulled at an edge or a corner, which goes to the grid. It has no shape of its own. @param {Box} box in units @returns {Box} */
export function pullPanel({ x, y, width, height }, edge, dx, dy, min) {
  const snap = (value) => Math.round(value / GRID) * GRID;
  const right = x + width, bottom = y + height;
  const left = edge.includes("w") ? Math.min(right - min, snap(x + dx)) : x;
  return {
    x: left,
    y,
    width: edge.includes("e") ? Math.max(min, snap(right + dx) - x) : right - left,
    height: edge.includes("s") ? Math.max(min, snap(bottom + dy) - y) : height
  };
}

export const PANEL_HEADER = 40; // units, the line with its title
const PANEL_MARGIN = 16;

/** The panel that lies below these things, with room for its title. @param {Box[]} boxes @returns {Box} */
export function getPanelBox(boxes, hasTitle) {
  const { x, y, width, height } = getCommonBox(boxes), top = hasTitle ? PANEL_HEADER : PANEL_MARGIN;
  return { x: x - PANEL_MARGIN, y: y - top, width: width + 2 * PANEL_MARGIN, height: height + top + PANEL_MARGIN };
}

/**
 * Where a label goes that says what something is: above it, or on another side if something is there.
 * @param {Box[]} others all that is in the scene
 * @param {Box} box of what it is for
 * @param {{ width: number, height: number }} size
 * @returns {{ x: number, y: number }}
 */
export function findLabelPlace(others, box, { width, height }) {
  const snap = (value) => Math.round(value / GRID) * GRID;
  const x = snap(box.x + (box.width - width) / 2), y = snap(box.y + (box.height - height) / 2);
  const places = [
    { x, y: Math.floor((box.y - height) / GRID) * GRID },
    { x, y: Math.ceil((box.y + box.height) / GRID) * GRID },
    { x: Math.ceil((box.x + box.width) / GRID + 1) * GRID, y },
    { x: Math.floor((box.x - width) / GRID - 1) * GRID, y }
  ];
  const isFree = (place) => others.every((other) =>
    place.x >= other.x + other.width || place.x + width <= other.x || place.y >= other.y + other.height || place.y + height <= other.y);
  return places.find(isFree) ?? places[0];
}

/** A copy of a blueprint whose nodes are in no scene, and without its labels and panels. */
export const withoutScene = (blueprint) => ({
  ...blueprint,
  labels: [],
  panels: [],
  entities: blueprint.entities.map((record) => {
    const { scene: _scene, ...node } = record.node ?? {};
    return { ...record, node };
  })
});
