// js/ui/common/pointers.js
// What a mouse and a finger do in different ways.

const CLICK_DISTANCE = 4; // pixels of the screen that the mouse may move in a click
const TAP_DISTANCE = 10; // the same for a finger, which is never still

export const isTouch = ({ pointerType }) => pointerType === "touch";

/** Is the pointer still so near to where it was pressed that this may be a click? */
export function isNearPress(press, { clientX, clientY }) {
  return Math.hypot(clientX - press.clientX, clientY - press.clientY) < (isTouch(press) ? TAP_DISTANCE : CLICK_DISTANCE);
}

/**
 * What has caught this finger gets nothing more of it.
 * @param {PointerEvent} press "pointerdown"
 * @param {HTMLElement} root it may keep it, and what is around it
 */
export function releaseCapture({ target, pointerId }, root) {
  for (let el = target; el && el !== root; el = el.parentElement) {
    if (el.hasPointerCapture?.(pointerId)) el.releasePointerCapture(pointerId);
  }
}

/**
 * Whoever has this finger thinks that the browser has taken it away.
 * @param {PointerEvent} press "pointerdown"
 */
export function cancelPointer({ target, pointerId, pointerType, clientX, clientY }) {
  const cancel = new PointerEvent("pointercancel", { bubbles: true, pointerId, pointerType, clientX, clientY });
  (target.isConnected ? target : window).dispatchEvent(cancel);
}
