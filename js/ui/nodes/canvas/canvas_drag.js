// js/ui/nodes/canvas/canvas_drag.js
// Moves the canvas with the mouse.

import { Area } from "../../../vendor/rete-bundle.js";

/**
 * Rete counts the whole way of the mouse from the place where the canvas was at first, so a canvas that is
 * zoomed on the way jumped back there. Here every step starts from where the canvas is now.
 */
export class CanvasDrag extends Area.Drag {
  constructor() {
    super();
    const { move } = this;
    this.move = (e) => {
      if (!this.pointerStart) return;
      this.startPosition = { ...this.config.getCurrentPosition() };
      move(e);
      this.pointerStart = { x: e.pageX, y: e.pageY };
    };
  }
}
