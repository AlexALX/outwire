// js/ui/nodes/canvas/port_popups.js
// Values of ports that were clicked, each one in a small window beside its card. They show what is there now and stay until the user
// closes them or there is no such port any more. They follow their ports, but one that the mouse has moved keeps its place on the
// screen. Values that are too long for this have a window of their own, see ../windows/value_modal.js.

import { TextPopup } from "../windows/text_popup.js";

const GAP = 6; // pixels between two of them

/** @typedef {{ id: string, side: "in"|"out", name: string }} PortRef id: of the entity */

const getKey = ({ id, side, name }) => JSON.stringify([id, side, name]);

/**
 * The height nearest to the wanted one where a box covers no other one, or the wanted one if there is none. All in pixels.
 * @param {{ left, top, width, height }} box
 * @param {{ left, top, width, height }[]} others
 * @param {{ top, bottom }} area
 */
export function findFreeTop(box, others, area) {
  const besides = others.filter(({ left, width }) => left < box.left + box.width && box.left < left + width);
  const isFree = (top) => besides.every((other) => top >= other.top + other.height + GAP || top + box.height + GAP <= other.top);
  const tops = [box.top, ...besides.flatMap(({ top, height }) => [top + height + GAP, top - GAP - box.height])];
  const free = tops.filter((top) => isFree(top) && (top === box.top || (top >= area.top && top + box.height <= area.bottom)));
  return free.sort((a, b) => Math.abs(a - box.top) - Math.abs(b - box.top))[0] ?? box.top;
}

export class PortPopups {
  #items = new Map(); // key of a port -> { port, popup, movedTo: where the user wants it, null: at its port }
  #getValue;
  #getPlace;
  #getArea;

  /**
   * @param {object} options
   * @param {(port: PortRef) => string|undefined} options.getValue undefined: there is no such port
   * @param {(port: PortRef, size: { width: number, height: number }) => { left: number, top: number }} options.getPlace
   * @param {() => import("../windows/text_popup.js").Area} options.getArea the part of the canvas that can be seen
   */
  constructor({ getValue, getPlace, getArea }) {
    this.#getValue = getValue;
    this.#getPlace = getPlace;
    this.#getArea = getArea;
  }

  get size() {
    return this.#items.size;
  }

  /** @param {PortRef} port */
  has(port) {
    return this.#items.size > 0 && this.#items.has(getKey(port));
  }

  /** Opens the value of a port, or closes it if it is open. @param {PortRef & { type: string, note: string, value: string }} port */
  toggle({ id, side, name, type, note, value }) {
    const port = { id, side, name };
    const key = getKey(port);
    if (this.#items.has(key)) return this.#items.get(key).popup.close();

    const popup = new TextPopup({
      className: "port-popup",
      getArea: this.#getArea,
      onClose: () => {
        this.#items.delete(key);
        popup.el.remove();
      },
      onDrag: () => { item.movedTo = popup.place; }
    });
    const item = { port, popup, movedTo: null };
    this.#items.set(key, item);
    popup.show({ title: name, note, text: value, mark: `port-mark port-type--${type}` });
    this.update();
  }

  /** The canvas, the cards or the values have changed. */
  update() {
    for (const { port, popup } of [...this.#items.values()]) {
      const value = this.#getValue(port);
      if (value === undefined) popup.close();
      else popup.setText(value);
    }
    // Those at their ports make room for all others, only the one in the hand moves over them
    const items = [...this.#items.values()].filter(({ popup }) => !popup.isHeld);
    const boxes = [];
    for (const { popup, movedTo } of items) {
      if (!movedTo) continue;
      popup.moveTo(movedTo); // the area may be smaller or bigger now
      boxes.push({ ...popup.place, ...popup.size });
    }
    for (const { port, popup, movedTo } of items) {
      if (movedTo) continue;
      popup.moveTo(this.#getPlace(port, popup.size)); // this brings it into the area, only there it can cover others
      const box = { ...popup.place, ...popup.size };
      const top = findFreeTop(box, boxes, popup.area);
      if (top !== box.top) popup.moveTo({ left: box.left, top });
      boxes.push({ ...box, top });
    }
  }
}
