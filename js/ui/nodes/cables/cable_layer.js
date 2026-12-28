// js/ui/nodes/cables/cable_layer.js
// The ropes of all cables and cords on the canvas, below the cards. Their ends are cards, see rete_adapter.js.

import { UNITS_PER_PIXEL } from "../../../circuit/circuit_node.js";
import { getCurve, getRopePath, getSag, RopeSwing } from "./cable_rope.js";
import { drawCordRoot, drawRope } from "./cable_shapes.js";

const isSamePlace = (a, b) => a.x === b.x && a.y === b.y && a.direction === b.direction;

export class CableLayer {
  #getRopes;
  #getEnds;
  #getLook;
  #ropes = new Map(); // id of a rope -> { el, lines, root, look, ends, length, curve, swing }
  #frame = 0;
  #frameTime = 0;
  #stillMedia = window.matchMedia("(prefers-reduced-motion: reduce)");

  /**
   * @param {object} options
   * @param {() => import("../../../libs/alx_pc/cables.js").Rope[]} options.getRopes
   * @param {(rope: object) => import("./cable_rope.js").CableEnd[]|null} options.getEnds null: a card is not there yet
   * @param {(rope: object) => { type: string, isCord: boolean, isSelected: boolean }} options.getLook a cord comes
   *   out of the card at its second end
   * @param {(rope: object, event: Event) => boolean} options.leavesToCanvas this is no event for the rope
   * @param {(rope: object, event: PointerEvent) => void} options.onPress the mouse has taken a rope
   * @param {(rope: object) => void} options.onRemove
   */
  constructor({ getRopes, getEnds, getLook, leavesToCanvas, onPress, onRemove }) {
    this.#getRopes = getRopes;
    this.#getEnds = getEnds;
    this.#getLook = getLook;
    this.el = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    this.el.classList.add("node-wires-svg", "cable-layer");

    const bind = (type, handler) => this.el.addEventListener(type, (e) => {
      const id = Number(e.target.closest("[data-rope-id]")?.dataset.ropeId);
      const rope = getRopes().find((item) => item.id === id);
      if (!rope || e.button !== 0 || leavesToCanvas(rope, e)) return;
      e.preventDefault();
      e.stopPropagation(); // the canvas stays where it is
      handler(rope, e);
    });
    bind("pointerdown", (rope, e) => {
      document.activeElement?.blur?.(); // the shortcuts are for the nodes now
      onPress(rope, e);
    });
    bind("dblclick", onRemove);
  }

  /** The cards, the ropes or the selection have changed. */
  update() {
    const shown = this.#getRopes();
    const ids = new Set(shown.map(({ id }) => id));
    for (const [id, { el }] of this.#ropes) {
      if (ids.has(id)) continue;
      el.remove();
      this.#ropes.delete(id);
    }
    for (const rope of shown) this.#updateRope(rope);
    this.#animate();
  }

  /** @param {import("../../../libs/alx_pc/cables.js").Rope} constraint */
  #updateRope(constraint) {
    const { id, color } = constraint;
    const length = constraint.length / UNITS_PER_PIXEL;
    const ends = this.#getEnds(constraint);
    if (!ends) {
      this.#ropes.get(id)?.el.remove();
      this.#ropes.delete(id);
      return;
    }
    const rope = this.#ropes.get(id) ?? this.#createRope(id);
    const { type, isCord, isSelected } = this.#getLook(constraint);
    const look = [type, color, isCord, isSelected].join();
    const isOtherLook = look !== rope.look;
    if (isOtherLook) {
      rope.look = look;
      rope.el.innerHTML = drawRope(type, color, isSelected) + (isCord ? drawCordRoot(type, color) : "");
      rope.lines = [...rope.el.querySelectorAll(".cable-line")];
      rope.root = rope.el.querySelector(".cable-root");
    }

    const isOtherWay = !rope.ends || length !== rope.length || ends.some((end, i) => !isSamePlace(end, rope.ends[i]));
    if (isOtherWay) {
      const before = rope.curve?.middle;
      rope.curve = getCurve(...ends);
      const { middle } = rope.curve;
      const sag = getSag(length, rope.curve.length);
      if (before) rope.swing.move({ x: middle.x - before.x, y: middle.y - before.y }, sag);
      else rope.swing = new RopeSwing(sag);
      if (this.#stillMedia.matches) rope.swing.stop();
      Object.assign(rope, { ends, length });
    }
    if (isOtherLook || isOtherWay) {
      this.#drawPath(rope);
      const { x, y, direction } = ends[1];
      rope.root?.setAttribute("transform", `translate(${x} ${y}) scale(${direction} 1)`);
    }
  }

  #createRope(id) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", "g");
    el.classList.add("cable-rope");
    el.dataset.ropeId = id;
    this.el.append(el);
    const rope = { el };
    this.#ropes.set(id, rope);
    return rope;
  }

  #drawPath({ lines, curve, swing }) {
    const path = getRopePath(curve, swing.offset);
    for (const line of lines) line.setAttribute("d", path);
  }

  #animate() {
    if (this.#frame || ![...this.#ropes.values()].some(({ swing }) => swing.isMoving)) return;
    this.#frameTime = performance.now();
    this.#frame = requestAnimationFrame((now) => this.#swing(now));
  }

  #swing(now) {
    const ms = Math.max(0, now - this.#frameTime);
    this.#frameTime = now;
    let isMoving = false;
    for (const rope of this.#ropes.values()) {
      if (!rope.swing.isMoving) continue;
      rope.swing.swing(ms);
      this.#drawPath(rope);
      isMoving ||= rope.swing.isMoving;
    }
    this.#frame = isMoving ? requestAnimationFrame((next) => this.#swing(next)) : 0;
  }
}
