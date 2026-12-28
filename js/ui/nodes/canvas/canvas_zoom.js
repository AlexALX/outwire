// js/ui/nodes/canvas/canvas_zoom.js
// Zooms the canvas with the wheel and with two fingers.

import { Area } from "../../../vendor/rete-bundle.js";
import { cancelPointer } from "../../common/pointers.js";

const WHEEL_STEP = 0.1; // the usual one of Rete

/** Both fingers press something there, as two buttons at once. */
const isOnButton = ({ target }) => Boolean(target?.closest?.(".push-button-control"));

/**
 * Rete only knows the fingers that nobody has taken before, so two of them did not zoom as soon as one was on a card. Here all of them
 * count, and when the second one comes the first lets go of what it has.
 */
export class CanvasZoom extends Area.Zoom {
  constructor() {
    super(WHEEL_STEP);
    const { up } = this;
    // The mouse has the wheel, and a long press does not lift a finger
    this.down = this.contextmenu = () => {};
    this.press = (e) => this.#press(e);
    this.release = (e) => {
      if (this.pointers.some(({ pointerId }) => pointerId === e.pointerId)) up(e);
    };
    this.up = () => {}; // buttons on cards keep this event for themselves, see initialize()
  }

  initialize(container, element, onZoom) {
    super.initialize(container, element, onZoom);
    // Before anything on the canvas gets them
    container.addEventListener("pointerdown", this.press, true);
    for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, this.release, true);
  }

  destroy() {
    super.destroy();
    this.container.removeEventListener("pointerdown", this.press, true);
    for (const type of ["pointerup", "pointercancel"]) window.removeEventListener(type, this.release, true);
  }

  #press(e) {
    if (e.pointerType !== "touch") return;
    const [first] = this.pointers;
    if (!first) {
      this.pointers = [e];
      return;
    }
    if (this.pointers.length === 1 && isOnButton(first) && isOnButton(e)) return;
    e.stopImmediatePropagation();
    if (this.pointers.length > 1) return; // a third one does nothing
    cancelPointer(first);
    this.pointers = [first, e];
  }
}
