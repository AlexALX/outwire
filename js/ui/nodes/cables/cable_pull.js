// js/ui/nodes/cables/cable_pull.js
// The connector of a free socket: a cable is pulled out of it with the mouse.

import { isAddingToSelection } from "../canvas/selection_frame.js";

const PULL_DISTANCE = 8; // pixels of the screen, a click is not enough

/**
 * @param {(event: PointerEvent) => void} onPull the mouse is on its way, its button is still down
 * @returns {HTMLElement} for the card of the socket, nodes.css puts it to the connector
 */
export function createCablePull(onPull) {
  const el = document.createElement("div");
  el.className = "cable-pull";
  el.dataset.hint = "Pull a cable out of this socket";
  let press = null;
  el.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || isAddingToSelection(e)) return;
    press = { pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY };
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener("pointermove", (e) => {
    if (e.pointerId !== press?.pointerId) return;
    if (Math.hypot(e.clientX - press.clientX, e.clientY - press.clientY) < PULL_DISTANCE) return;
    press = null;
    onPull(e);
  });
  for (const type of ["pointerup", "pointercancel"]) el.addEventListener(type, () => { press = null; });
  return el;
}

/**
 * Follows a mouse with a pressed button until it is released, wherever it goes. Elements get the events first.
 * @param {PointerEvent} event the last one until now
 * @param {{ onMove: () => void, onEnd: () => void }} handlers
 * @returns {{ pointerId: number, clientX: number, clientY: number, isDown: boolean, isCancelled: boolean }} always up to date,
 *   isCancelled: it was not released, the browser or a second finger has ended it
 */
export function followMouse({ pointerId, clientX, clientY }, { onMove, onEnd }) {
  const mouse = { pointerId, clientX, clientY, isDown: true, isCancelled: false };
  const handle = (e) => {
    if (e.pointerId !== pointerId) return;
    Object.assign(mouse, { clientX: e.clientX, clientY: e.clientY });
    if (e.type === "pointermove") {
      onMove();
      return;
    }
    for (const type of types) window.removeEventListener(type, handle);
    mouse.isDown = false;
    mouse.isCancelled = e.type === "pointercancel";
    onEnd();
  };
  const types = ["pointermove", "pointerup", "pointercancel"];
  for (const type of types) window.addEventListener(type, handle);
  return mouse;
}
