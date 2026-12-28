// js/ui/nodes/cables/cable_rope.js
// The way of a cable between its ends. A cable that is longer than the way hangs down and swings when an end moves,
// one that is stretched is a smooth line.

const PARTS = 40; // straight pieces of the line
const MAX_SAG = 170;
const STEP = 1000 / 120; // ms, the swing goes on in steps of the same length on every screen
const MAX_STEPS = 12; // at once, after a pause of the page
const STIFFNESS = 0.025;
const DAMPING = 0.906;
const REST = 0.3; // pixels that nobody sees any more

/** An end of a cable: a point on the canvas, and where the cable leaves it, 1 to the right or -1 to the left.
 * @typedef {{ x: number, y: number, direction: number }} CableEnd */

/**
 * The smooth line between two ends.
 * @param {CableEnd} start
 * @param {CableEnd} end
 */
export function getCurve(start, end) {
  const reach = Math.max(30, Math.min(260, Math.hypot(end.x - start.x, end.y - start.y) * 0.42));
  const startX = start.x + start.direction * reach;
  const endX = end.x + end.direction * reach;
  const points = [];
  let length = 0;
  for (let i = 0; i <= PARTS; i++) {
    const t = i / PARTS;
    const u = 1 - t;
    const point = {
      x: u ** 3 * start.x + 3 * u * u * t * startX + 3 * u * t * t * endX + t ** 3 * end.x,
      y: u * u * (u + 3 * t) * start.y + t * t * (t + 3 * u) * end.y
    };
    if (i) length += Math.hypot(point.x - points[i - 1].x, point.y - points[i - 1].y);
    points.push(point);
  }
  return { points, length, middle: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 } };
}

/** How far the middle of a cable hangs below its curve. */
export function getSag(cableLength, curveLength) {
  const slack = Math.sqrt(Math.max(0, cableLength ** 2 - curveLength ** 2));
  return Math.min(MAX_SAG, curveLength * 0.5 + 25, slack * 0.43);
}

/** The line as an SVG path. The offset moves its middle, the ends stay. */
export function getRopePath({ points }, offset) {
  const moved = points.map(({ x, y }, i) => {
    const t = i / PARTS;
    const weight = (4 * t * (1 - t)) ** 1.35;
    return `${(x + offset.x * weight).toFixed(1)},${(y + offset.y * weight).toFixed(1)}`;
  });
  return `M${moved.join("L")}`;
}

/** The offset of a cable: it hangs on a spring at the place where it is at rest. */
export class RopeSwing {
  #speed = { x: 0, y: 0 };
  #sag;
  #time = 0; // that has not been used by a step

  constructor(sag) {
    this.#sag = sag;
    this.offset = { x: 0, y: sag };
  }

  get isMoving() {
    const { x, y } = this.offset;
    return Math.abs(this.#speed.x) + Math.abs(this.#speed.y) + Math.abs(x) + Math.abs(this.#sag - y) > REST;
  }

  /** The ends have moved, and the middle does not follow at once. */
  move({ x, y }, sag) {
    const slack = Math.min(1, sag / 40); // a tight cable has nothing that could swing
    this.offset.x -= x * 0.45 * slack;
    this.offset.y -= y * 0.3 * slack;
    this.#sag = sag;
  }

  swing(ms) {
    this.#time += ms;
    const steps = Math.floor(this.#time / STEP);
    this.#time -= steps * STEP;
    for (let i = 0; i < Math.min(steps, MAX_STEPS) && this.isMoving; i++) {
      for (const [key, rest] of [["x", 0], ["y", this.#sag]]) {
        this.#speed[key] = (this.#speed[key] + (rest - this.offset[key]) * STIFFNESS) * DAMPING;
        this.offset[key] += this.#speed[key];
      }
    }
    if (!this.isMoving) this.stop();
  }

  /** At rest at once. */
  stop() {
    this.#speed = { x: 0, y: 0 };
    this.#time = 0;
    this.offset = { x: 0, y: this.#sag };
  }
}
