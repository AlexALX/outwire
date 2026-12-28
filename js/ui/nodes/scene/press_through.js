// js/ui/nodes/scene/press_through.js
// While the scene is arranged its things have covers. A double click goes through them, as a usual click on what is below.

const HOLD_TIME = 120; // ms, so that chips see a button that is only on while it is held

/**
 * @param {MouseEvent} e the second click on a cover
 * @param {HTMLElement} itemEl what may be pressed
 * @param {HTMLElement} coverEl what lies on it
 */
export function pressThrough({ clientX, clientY }, itemEl, coverEl) {
  const target = document.elementsFromPoint(clientX, clientY).find((el) => el !== itemEl && itemEl.contains(el) && !coverEl.contains(el));
  if (!target || target.closest("button")?.disabled) return;
  // As a mouse also for a finger: that has already tapped, so nothing has to wait for it
  const init = { bubbles: true, cancelable: true, composed: true, button: 0, clientX, clientY };
  const pointer = { ...init, pointerId: 1, pointerType: "mouse", isPrimary: true };
  target.dispatchEvent(new PointerEvent("pointerdown", { ...pointer, buttons: 1 }));
  setTimeout(() => {
    target.dispatchEvent(new PointerEvent("pointerup", pointer));
    target.dispatchEvent(new MouseEvent("click", init));
  }, HOLD_TIME);
}
