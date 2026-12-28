// js/ui/common/context_menu.js
// Opens a menu by the right mouse button, and by a finger that stays where it is. Some browsers of phones have an event
// for that and others have none, as those of an iPhone, so it is made here for all of them.

import { dropClick } from "../../entities/press_events.js";
import { cancelPointer, isNearPress, isTouch, releaseCapture } from "./pointers.js";

const LONG_PRESS_MS = 500;

/**
 * @param {HTMLElement} el
 * @param {(target: Element, place: { x: number, y: number }, isFinger: boolean) => boolean} open false: there is no menu for it, and the
 *   mouse gets the one of the browser
 */
export function attachContextMenu(el, open) {
  let press = null; // "pointerdown" of the only finger that is down
  let timer = 0;
  let isFinger = false; // the last thing that was pressed was pressed by one

  const forget = () => {
    clearTimeout(timer);
    press = null;
  };
  const openByFinger = () => {
    const { target, clientX: x, clientY: y } = press;
    const finger = press;
    forget();
    if (!open(target, { x, y }, true)) return;
    cancelPointer(finger); // it is not a tap any more, and it moves nothing
    releaseCapture(finger, el);
    dropClick(); // the menu is below the finger when it is lifted, and that is no click in it
  };

  window.addEventListener("pointerdown", (e) => {
    forget();
    isFinger = isTouch(e);
    // A button of a card is held down as long as the user wants
    if (!isFinger || !e.isPrimary || !el.contains(e.target) || e.target.closest(".push-button-control")) return;
    press = e;
    timer = setTimeout(openByFinger, LONG_PRESS_MS);
  }, true);
  window.addEventListener("pointermove", (e) => {
    if (press && e.pointerId === press.pointerId && !isNearPress(press, e)) forget();
  }, true);
  for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, forget, true);

  el.addEventListener("contextmenu", (e) => {
    if (!isFinger) {
      if (open(e.target, { x: e.clientX, y: e.clientY }, false)) e.preventDefault();
      return;
    }
    e.preventDefault();
    if (press) openByFinger();
  });
}
