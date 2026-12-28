// js/ui/nodes/scene/scene_zoom.js
// The mouse and fingers zoom and move the scene as they do it with the canvas. What stands in it keeps its clicks.

import { dropClick } from "../../../entities/press_events.js";
import { cancelPointer, isNearPress, isTouch, releaseCapture } from "../../common/pointers.js";

const WHEEL_STEP = 1.1; // as on the canvas

/** It needs the pointer for itself, or a long card is scrolled. */
const OWNERS = "button, canvas, .card-mirror.is-long, .scene-cover";
/** Both fingers press something there, as two buttons at once. */
const isOnButton = ({ target }) => Boolean(target.closest?.(".push-button-control"));

/**
 * @param {HTMLElement} el
 * @param {object} options
 * @param {(factor: number, place: { x: number, y: number }) => void} options.onZoom place: on the screen, it stays where it is
 * @param {(dx: number, dy: number) => void} options.onMove pixels
 * @param {(e: PointerEvent) => boolean} options.isSelecting this press draws a frame instead of moving the scene
 */
export function attachSceneZoom(el, { onZoom, onMove, isSelecting }) {
  let fingers = []; // the last events of one or two of them
  let drag = null; // { press, last, isMoving } of the pointer that moves the scene

  const getMiddle = ([a, b]) => ({ x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 });
  const getDistance = ([a, b]) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);

  const startPinch = (first, e) => {
    e.stopImmediatePropagation();
    e.preventDefault();
    drag = null;
    cancelPointer(first);
    releaseCapture(first, el); // what is moved while the scene is arranged stays where it is now
    fingers = [first, e];
  };

  el.addEventListener("pointerdown", (e) => {
    if (!e.isTrusted) return; // from pressThrough()
    if (isTouch(e)) {
      if (fingers.length > 1) {
        e.stopImmediatePropagation(); // a third one does nothing
        return;
      }
      if (fingers.length === 1 && !(isOnButton(fingers[0]) && isOnButton(e))) {
        startPinch(fingers[0], e);
        return;
      }
      if (!fingers.length) fingers = [e];
    }
    const isWheel = e.button === 1; // it moves the scene from everywhere
    if (isWheel) e.stopImmediatePropagation();
    if (isWheel || (e.button === 0 && !e.target.closest(OWNERS) && !isSelecting(e))) drag = { press: e, last: e, isMoving: false };
  }, true);
  // The browser would scroll with it
  el.addEventListener("mousedown", (e) => {
    if (e.button === 1) e.preventDefault();
  }, true);

  window.addEventListener("pointermove", (e) => {
    if (fingers.length === 2) {
      const next = fingers.map((finger) => (finger.pointerId === e.pointerId ? e : finger));
      const from = getMiddle(fingers), to = getMiddle(next);
      onMove(to.x - from.x, to.y - from.y);
      onZoom(getDistance(next) / Math.max(1, getDistance(fingers)), to);
      fingers = next;
      return;
    }
    if (drag?.press.pointerId !== e.pointerId) return;
    if (!drag.isMoving && isNearPress(drag.press, e)) return;
    drag.isMoving = true;
    onMove(e.clientX - drag.last.clientX, e.clientY - drag.last.clientY);
    drag.last = e;
  });
  const release = (e) => {
    if (!e.isTrusted) return; // from cancelPointer(): the finger is still there
    fingers = fingers.length === 2 ? [] : fingers.filter(({ pointerId }) => pointerId !== e.pointerId);
    if (drag?.press.pointerId !== e.pointerId) return;
    if (drag.isMoving) dropClick(); // it was no click on what is below it
    drag = null;
  };
  for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, release, true);

  el.addEventListener("wheel", (e) => {
    if (!e.ctrlKey && e.target.closest(".card-mirror.is-long")) return; // it is scrolled
    e.preventDefault();
    if (e.deltaY) onZoom(e.deltaY < 0 ? WHEEL_STEP : 1 / WHEEL_STEP, { x: e.clientX, y: e.clientY });
  }, { passive: false });
}
