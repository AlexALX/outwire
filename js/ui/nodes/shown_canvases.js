// js/ui/nodes/shown_canvases.js

/** Pictures of entities that are drawn in each frame, as long as somebody can see them. */
export class ShownCanvases {
  #getCanvas;
  #canvases = new Map(); // canvas -> whether it is to be seen
  #observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) this.#canvases.set(target, isIntersecting);
  });

  /** @param {(entity: object) => HTMLCanvasElement|null|undefined} getCanvas */
  constructor(getCanvas) {
    this.#getCanvas = getCanvas;
  }

  /** Those whose picture can be seen now. A canvas that has just come is looked at from the next frame on. @param {Iterable<object>} entities */
  list(entities) {
    const shown = [], there = new Set();
    for (const entity of entities) {
      const canvas = this.#getCanvas(entity);
      if (!canvas?.isConnected) continue;
      there.add(canvas);
      if (!this.#canvases.has(canvas)) {
        this.#canvases.set(canvas, false);
        this.#observer.observe(canvas);
      }
      if (this.#canvases.get(canvas)) shown.push({ entity, canvas });
    }
    for (const canvas of this.#canvases.keys()) {
      if (there.has(canvas)) continue;
      this.#canvases.delete(canvas);
      this.#observer.unobserve(canvas);
    }
    return shown;
  }
}

/** Screens that the original code of Wiremod draws get a new picture in each frame, as in the game: some of them only do a part of their work in each. */
export function drawWiremodScreens(world) {
  const canvases = new ShownCanvases((entity) => entity.luaCanvas);
  const run = () => {
    requestAnimationFrame(run);
    if (!world.wiremod) return;
    for (const { entity } of canvases.list(world.entities.values())) entity.paintLuaPicture();
  };
  requestAnimationFrame(run);
}
