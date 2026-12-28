// js/ui/common/follow_pointer.js

const clamp = (value, max) => Math.max(0, Math.min(max, value));

/**
 * Follows the mouse until its button is let go.
 * @param {PointerEvent} e "pointerdown", the element that listens to it keeps the mouse
 * @param {(dx: number, dy: number) => void} onMove how far it is from where it has started, in pixels
 * @param {(isLetGo: boolean) => void} onEnd isLetGo: by the user, false: the menu or the zoom has taken the finger
 */
export function followPointer(e, onMove, onEnd) {
  const el = e.currentTarget;
  const move = ({ clientX, clientY }) => {
    // The cursor can leave the page
    onMove(clamp(clientX, window.innerWidth) - e.clientX, clamp(clientY, window.innerHeight) - e.clientY);
  };
  let isLetGo = false;
  const letGo = ({ pointerId }) => { isLetGo ||= pointerId === e.pointerId; };
  el.setPointerCapture(e.pointerId);
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", letGo);
  el.addEventListener("lostpointercapture", () => {
    el.removeEventListener("pointermove", move);
    el.removeEventListener("pointerup", letGo);
    onEnd(isLetGo);
  }, { once: true });
}
