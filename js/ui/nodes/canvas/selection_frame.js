// js/ui/nodes/canvas/selection_frame.js
// The mouse on the empty canvas: with Ctrl or Shift it draws a frame around the cards to select,
// otherwise it moves the canvas, and only a click takes the selection away. A finger has no such keys, so
// there is a mode for it: everything on the canvas is there only to be selected then. The scene has the same.

import { isNearPress } from "../../common/pointers.js";

/** Waits for a finger to be lifted without having moved. */
export class TapWatch {
  #press = null; // { pointerId, pointerType, clientX, clientY, run }

  constructor() {
    const end = (e) => {
      if (e.pointerId !== this.#press?.pointerId) return;
      const press = this.#press;
      this.#press = null;
      if (e.type === "pointerup" && isNearPress(press, e)) press.run();
    };
    window.addEventListener("pointermove", (e) => {
      if (e.pointerId === this.#press?.pointerId && !isNearPress(this.#press, e)) this.#press = null;
    });
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  }

  /** @param {PointerEvent} event "pointerdown" */
  await({ pointerId, pointerType, clientX, clientY }, run) {
    this.#press = { pointerId, pointerType, clientX, clientY, run };
  }
}

/** Does this click add to the selection instead of making a new one? */
export function isAddingToSelection(event) {
  return Boolean(event.ctrlKey || event.metaKey || event.shiftKey);
}

/** The rectangle between two points. */
export function getFrame(a, b) {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y)
  };
}

/** Ids of the boxes that a frame touches, or of those with isBig that are completely in it. */
export function findInFrame(frame, boxes) {
  const touches = (start, size, otherStart, otherSize) => start < otherStart + otherSize && otherStart < start + size;
  const contains = (start, size, otherStart, otherSize) => start <= otherStart && otherStart + otherSize <= start + size;
  return boxes
    .filter((box) => {
      const test = box.isBig ? contains : touches;
      return test(frame.x, frame.width, box.x, box.width) && test(frame.y, frame.height, box.y, box.height);
    })
    .map(({ id }) => id);
}

/**
 * @param {object} options
 * @param {HTMLElement} options.container the canvas, it gets the events
 * @param {HTMLElement} options.layer what moves and scales with the cards, the frame is drawn there
 * @param {(clientX: number, clientY: number) => { x: number, y: number }} options.toCanvas
 * @param {() => number} options.getZoom
 * @param {() => { id: string, x: number, y: number, width: number, height: number, isBig?: boolean }[]} options.getBoxes
 *   the cards and the boards that they stand on, see findInFrame()
 * @param {() => string[]} options.getSelected ids, they stay selected with those in the frame
 * @param {(ids: string[]) => void} options.onSelect
 * @param {string} [options.itemSelector] what stands there and takes the mouse for itself
 * @param {(target: Element) => boolean} [options.isOff] nothing can be selected there, or not now
 * @param {(e: MouseEvent) => boolean} [options.isSelecting] the mode is on
 * @param {(target: Element, e: PointerEvent) => boolean} [options.isHandle] in this mode: what is selected can be dragged there
 * @param {(target: Element) => void} [options.onPick] in this mode: something was clicked
 */
export function attachSelectionFrame({
  container, layer, toCanvas, getZoom, getBoxes, getSelected, onSelect, itemSelector = ".entity-card, .cable-rope, .board",
  isOff = () => false, isSelecting = () => false, isHandle, onPick
}) {
  let press = null; // of the mouse on the empty canvas: { pointerId, clientX, clientY, isClick, frame, picked }

  container.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || isOff(e.target)) return;
    const isMode = isSelecting(e);
    if (isMode ? isHandle(e.target, e) : e.target?.closest?.(itemSelector)) return;
    press = {
      pointerId: e.pointerId, pointerType: e.pointerType, clientX: e.clientX, clientY: e.clientY,
      isClick: true, frame: null, picked: isMode ? e.target : null
    };
    if (!isMode && !isAddingToSelection(e)) return;
    e.stopPropagation(); // the canvas stays where it is
    container.setPointerCapture?.(e.pointerId);
    const el = document.createElement("div");
    el.className = "selection-frame";
    press.frame = { el, start: toCanvas(e.clientX, e.clientY), boxes: getBoxes(), before: getSelected(), shown: "" };
  }, true);

  // The buttons and the ports of the cards do nothing in the mode
  container.addEventListener("click", (e) => {
    if (isOff(e.target) || !isSelecting(e)) return;
    e.preventDefault();
    e.stopPropagation();
  }, true);

  // Shift would select the text of the page up to here. What a usual click does has to be done by hand
  // then: without a focused field and selected text the shortcuts are for the nodes
  container.addEventListener("mousedown", (e) => {
    if (e.button !== 0 || isOff(e.target) || !isAddingToSelection(e)) return;
    e.preventDefault();
    document.activeElement?.blur?.();
    window.getSelection()?.removeAllRanges();
  });

  window.addEventListener("pointermove", (e) => {
    if (e.pointerId !== press?.pointerId) return;
    if (!isNearPress(press, e)) press.isClick = false;
    const { frame, isClick } = press;
    if (!frame || isClick) return;

    const box = getFrame(frame.start, toCanvas(e.clientX, e.clientY));
    Object.assign(frame.el.style, {
      left: `${box.x}px`,
      top: `${box.y}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
      borderWidth: `${1 / getZoom()}px`
    });
    if (!frame.el.isConnected) layer.appendChild(frame.el);

    const ids = [...new Set([...frame.before, ...findInFrame(box, frame.boxes)])];
    const shown = ids.join();
    if (shown === frame.shown) return;
    frame.shown = shown;
    onSelect(ids);
  });

  const end = (e) => {
    if (e.pointerId !== press?.pointerId) return;
    const { frame, isClick, picked } = press;
    press = null;
    frame?.el.remove();
    if (e.type === "pointercancel") {
      if (frame?.shown) onSelect(frame.before); // the second finger is there, to zoom
    } else if (isClick) {
      if (picked) onPick(picked);
      else if (!frame) onSelect([]);
    }
  };
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
}
