// js/circuit/dupe/dupe_plate.js
// Where new entities stand in a dupe: on a plate beside the build, in the same order as on the canvas. From above, with the text of screens the
// right way round, it is a small picture of it. What is in the scene has a plate of its own, which stands behind that one like a wall.

const PLATE_SIZES = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8, 16, 24, 32]);
/** It looks like the background of the canvas. */
export const PLATE_LOOK = Object.freeze({ material: "models/debug/debugwhite", color: [44, 44, 44] });
const PLATE_MODEL = /^models\/hunter\/plates\/plate[^/]+\.mdl$/i;
/** Is this a plate that an export has made? Everything new is welded to it, so that says nothing of what belongs together. @param {object} entity of a dupe */
export function isNewPlate({ Class, Model, EntityMods: mods }) {
  const { r, g, b } = mods?.colour?.Color ?? {};
  return Class === "prop_physics" && PLATE_MODEL.test(Model) && mods?.material?.MaterialOverride === PLATE_LOOK.material
    && [r, g, b].every((part, i) => part === PLATE_LOOK.color[i]);
}
const MAX_WIDE = 8; // of plates that are not square: here the second number is known to be the one to the right
const PLATE_UNIT = 47.45; // units that a plate "1x1" has
export const PLATE_TOP = 1.55; // of the plate, seen from its middle
const MARGIN = 5; // units, to the edges of the plate and from one entity to the next one
const MAX_GAP = 240; // pixels of the canvas, there can be anything between two new cards
const SHIFT = Object.freeze({ rounds: 200, max: 70, maxOnWall: 10 }); // units that one entity may go away from its place. Users have made the order of the scene by hand
const SCALE = Object.freeze({ min: 0.03, max: 0.25, step: 1.15 }); // units for a pixel

/** A plate that stands: what looks up from a plate that lies looks ahead from it, and the text of screens is still the right way round. */
export const WALL_ANGLES = Object.freeze([90, 0, 0]);
/** The box that something has for such a plate if it is not turned with it. @param {number[]} box */
export const toWallBox = ([x0, y0, z0, x1, y1, z1]) => [-z1, y0, x0, -z0, y1, x1];

/** Takes away most of what is empty in one direction. @param {{ from: number, to: number }[]} spans @returns {(place: number) => number} */
function squeeze(spans) {
  const cuts = [];
  let end = null;
  for (const { from, to } of spans.toSorted((a, b) => a.from - b.from)) {
    if (end !== null && from - end > MAX_GAP) cuts.push({ from, size: from - end - MAX_GAP });
    end = Math.max(end ?? to, to);
  }
  return (place) => place - cuts.filter(({ from }) => from <= place).reduce((sum, { size }) => sum + size, 0);
}

const overlap = (a, b) => [0, 1].every((axis) => a.from[axis] < b.to[axis] + MARGIN && b.from[axis] < a.to[axis] + MARGIN);

const getOverlap = (a, b) => [0, 1].map((axis) => Math.min(a.to[axis], b.to[axis]) - Math.max(a.from[axis], b.from[axis]) + MARGIN);

const getArea = ({ from, to }) => (to[0] - from[0]) * (to[1] - from[1]);

/** Pushes entities apart until none is on another one: two small cards side by side must not spread the whole circuit. @returns {boolean} does it work? */
function pushApart(boxes, maxShift) {
  const starts = boxes.map(({ from }) => [...from]);
  for (let round = 0; round < SHIFT.rounds; round += 1) {
    let isDone = true;
    for (const [i, one] of boxes.entries()) {
      for (const other of boxes.slice(i + 1)) {
        if (!overlap(one, other)) continue;
        isDone = false;
        const depth = getOverlap(one, other), axis = depth[0] < depth[1] ? 0 : 1;
        const way = (Math.sign(other.from[axis] + other.to[axis] - one.from[axis] - one.to[axis]) || 1) * (depth[axis] + 0.01);
        const share = getArea(other) / (getArea(one) + getArea(other)); // small ones make room for big ones, so rows of screens stay straight
        for (const edge of ["from", "to"]) {
          one[edge][axis] -= way * share;
          other[edge][axis] += way * (1 - share);
        }
      }
    }
    if (isDone) return boxes.every(({ from }, i) => from.every((place, axis) => Math.abs(place - starts[i][axis]) <= maxShift));
  }
  return false;
}

/**
 * @param {{ id: string, x: number, y: number, width: number, height: number, box: number[] }[]} items their cards on the canvas and the boxes of
 *   their models, see getModelBox()
 * @param {{ isWall?: boolean }} [options] isWall: the plate stands, so it can be less high than wide
 * @returns {{ places: Map<string, number[]>, height: number, width: number, top: number, model: string }} places: seen from the middle of the
 *   plate, height, width: of the plate in units, top: how far something stands out of it
 */
export function layoutPlate(items, { isWall = false } = {}) {
  const getX = squeeze(items.map(({ x, width }) => ({ from: x, to: x + width }))), getY = squeeze(items.map(({ y, height }) => ({ from: y, to: y + height })));
  // To the right on the canvas is to the left for an entity, and down is ahead: that is how the text of a screen that lies goes
  const points = items.map(({ x, y, width, height }) => [getY(y) + height / 2, getX(x) + width / 2]);
  let boxes;
  for (let scale = SCALE.min; ; scale *= SCALE.step) {
    boxes = items.map(({ box }, i) => {
      const from = points[i].map((point, axis) => point * scale - (box[axis + 3] - box[axis]) / 2);
      return { from, to: from.map((start, axis) => start + box[axis + 3] - box[axis]) };
    });
    if (pushApart(boxes, isWall ? SHIFT.maxOnWall : SHIFT.max) || scale >= SCALE.max) break;
  }
  const [from, to] = [Math.min, Math.max].map((find, end) => [0, 1].map((axis) => boxes.reduce((edge, box) => find(edge, box[end ? "to" : "from"][axis]), end ? -Infinity : Infinity)));
  const [down, right] = [0, 1].map((axis) => PLATE_SIZES.find((size) => size * PLATE_UNIT >= to[axis] - from[axis] + 2 * MARGIN) ?? PLATE_SIZES.at(-1));
  const across = Math.max(down, right), high = isWall && across <= MAX_WIDE ? down : across;
  const places = new Map(items.map(({ id, box }, i) => [
    id, [0, 1].map((axis) => boxes[i].from[axis] - box[axis] - (from[axis] + to[axis]) / 2).concat(PLATE_TOP - box[2])
  ]));
  const top = PLATE_TOP + Math.max(...items.map(({ box }) => box[5] - box[2]));
  return { places, height: high * PLATE_UNIT, width: across * PLATE_UNIT, top, model: `models/hunter/plates/plate${high}x${across}.mdl` };
}
