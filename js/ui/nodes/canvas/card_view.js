// js/ui/nodes/canvas/card_view.js
// How much of a card is shown. It is only about the picture: hidden ports work as usual.

import { CARD_VIEW_IDS } from "../../../circuit/circuit_node.js";
import { isE2Table } from "../../../wire/types.js";

const VIEW_TEXTS = {
  full: { label: "Full", title: "Show all ports" },
  compact: { label: "Used", title: "Hide ports that are not wired and have no value" },
  minimal: { label: "Minimal", title: "Hide all ports, the wired ones stay as dots on the edges" }
};
export const CARD_VIEWS = Object.freeze(CARD_VIEW_IDS.map((id) => ({ id, ...VIEW_TEXTS[id] })));

const HOLD_TIME = 3000; // ms that a port stays on the card after it became empty
const HINT_GAP = 6; // pixels between a hint and its card

const isZero = (value) => value === 0 || value === null || value === undefined;

/** Is there nothing to see in the value of a port: 0, "", a zero vector, an empty table, ... */
export function isEmptyPortValue(value) {
  if (isZero(value) || value === "" || value === false) return true;
  if (typeof value !== "object") return false;
  // Matrices are arrays, so a list of zeros is empty as well
  if (Array.isArray(value) || ArrayBuffer.isView(value)) return Array.prototype.every.call(value, isZero);
  if (isE2Table(value)) return value.size === 0;
  if (value.valid === false) return true; // a NULL entity
  const { __type, ...parts } = value; // vectors and angles
  return Object.values(parts).every(isZero);
}

/**
 * Place of the hint of a port: outside of its card, on the other side when there is no room. If there is none on both sides, it is
 * where it covers less of the card.
 * All boxes are in pixels of the screen.
 * @param {{ left, right, top, bottom }} anchor what the hint must not cover, at the height of the port
 * @param {{ width, height }} size of the hint
 * @param {{ left, right }} area what the hint has to stay in
 * @param {boolean} isAtRight the edge of the card where the port has its dot
 */
export function placePortHint(anchor, size, area, isAtRight) {
  const before = anchor.left - HINT_GAP - size.width;
  const after = anchor.right + HINT_GAP;
  const fitsBefore = before >= area.left;
  const fitsAfter = after + size.width <= area.right;
  const hasMoreAfter = area.right - anchor.right > anchor.left - area.left;
  const isAfter = fitsBefore !== fitsAfter ? fitsAfter : fitsAfter ? isAtRight : hasMoreAfter;
  return { left: isAfter ? after : before, top: (anchor.top + anchor.bottom - size.height) / 2 };
}

/**
 * Decides which ports a card shows. A port that became empty stays for a while: otherwise
 * a card with an output that blinks between 0 and 1 would change its height all the time.
 */
export class PortFilter {
  constructor(now = () => performance.now()) {
    this.now = now;
    this.lastUsed = new Map(); // key of a port -> time when it had a value
  }

  /**
   * @param {string} view id of one of CARD_VIEWS
   * @param {string} key unique for the port
   * @param {{ value: any, wired: boolean }} port
   * @param {boolean} [isBusy] the player uses the entity, so its ports would come and go with every key
   */
  isShown(view, key, { value, wired }, isBusy = false) {
    if (view === "full" || wired) return true;
    if (view === "minimal") return false;
    if (isBusy || !isEmptyPortValue(value)) {
      this.lastUsed.set(key, this.now());
      return true;
    }
    if (this.now() - (this.lastUsed.get(key) ?? -Infinity) < HOLD_TIME) return true;
    this.lastUsed.delete(key);
    return false;
  }
}
