// js/ui/nodes/starfall_view.js
// What Starfall chips draw, on the page: each frame their screens and HUDs get a new picture, as long as somebody can see them.

import { ShownCanvases } from "./shown_canvases.js";

const MAX_FRAME = 0.1; // seconds, after a page was in the background

export class StarfallView {
  #options;
  #canvases = new ShownCanvases((entity) => entity.starfallCanvas);
  #lastTime = null; // of the world, at the last picture
  #wasPictured = new WeakSet(); // canvases that have one

  /**
   * @param {object} options
   * @param {import("../../starfallex/starfall.js").Starfall} options.starfall
   * @param {import("../../circuit/circuit_world.js").CircuitWorld} options.world
   * @param {import("../../world/clock.js").Clock} options.clock
   * @param {import("./rete_adapter.js").ReteWorldView} options.view
   */
  constructor(options) {
    this.#options = options;
  }

  start() {
    const run = () => {
      requestAnimationFrame(run);
      if (this.#options.starfall.client) this.#drawFrame();
    };
    requestAnimationFrame(run);
  }

  #drawFrame() {
    const { starfall, world, clock, view } = this.#options;
    for (const entity of world.entities.values()) {
      if (entity.updateHud?.()) view.refreshReadouts();
    }
    const shown = this.#canvases.list(world.entities.values()), isNew = this.#lastTime !== clock.timeMs;
    // While the time stands still every picture stays as it is
    const due = shown.filter(({ canvas }) => isNew || !this.#wasPictured.has(canvas));
    if (!isNew && !due.length) return;
    starfall.startFrame(Math.min((clock.timeMs - (this.#lastTime ?? clock.timeMs)) / 1000, MAX_FRAME));
    this.#lastTime = clock.timeMs;
    let hud = null; // all HUDs show the same
    for (const { entity, canvas } of due) {
      const ratio = canvas.width / canvas.height;
      if (!entity.constructor.isHud) starfall.drawScreen(entity, canvas);
      else if (!hud) {
        starfall.drawHud(canvas);
        hud = canvas;
      } else {
        Object.assign(canvas, { width: hud.width, height: hud.height });
        canvas.getContext("2d").drawImage(hud, 0, 0);
      }
      this.#wasPictured.add(canvas);
      if (ratio !== canvas.width / canvas.height) view.redrawWires(); // its card has another height
    }
  }
}
