// js/ui/nodes/canvas/key_move.js
// The arrow keys move what is selected, on the canvas and in the scene. From the first arrow that is pressed until the last one is let go it is one way, as if the
// mouse had it: one step for undo, and a plug only goes into a socket at the end of it.

import { getArrowStep } from "../../common/keyboard_shortcuts.js";

const DIRECTIONS = Object.freeze({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] });
const STEPS = Object.freeze({ usual: 10, fast: 50, fine: 1 }); // pixels of the canvas

/** Inputs and lists that do something with the arrows themselves. */
const usesArrows = (el) => Boolean(el?.closest?.('input:is([type="radio"], [type="range"]), [role="tablist"], [role="menu"], [role="listbox"]'));

export class KeyMove {
  #start;
  #steps;
  #way = null; // null: no arrow is held
  #held = new Set();

  /**
   * @param {() => { move: (dx: number, dy: number) => void, end: () => void }|null} start null: there is nothing to move
   * @param {{ usual: number, fast: number, fine: number }} [steps] see getArrowStep()
   */
  constructor(start, steps = STEPS) {
    this.#start = start;
    this.#steps = steps;
  }

  /** @returns {boolean} false: this key does not move anything. Any other key but Shift and Ctrl ends the way, it may do something else with the cards */
  press(e, activeElement) {
    const direction = DIRECTIONS[e.key];
    const isOther = !direction || e.altKey || e.metaKey || usesArrows(activeElement);
    if (isOther) {
      if (e.key !== "Shift" && e.key !== "Control") this.end();
      return false;
    }
    this.#way ??= this.#start();
    if (!this.#way) return false;
    this.#held.add(e.key);
    const step = getArrowStep(e, this.#steps);
    this.#way.move(direction[0] * step, direction[1] * step);
    return true;
  }

  release({ key }) {
    if (this.#held.delete(key) && !this.#held.size) this.end();
  }

  end() {
    const way = this.#way;
    this.#way = null;
    this.#held.clear();
    way?.end();
  }
}
