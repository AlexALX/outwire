// js/entities/press_events.js
// Something on a card that is pressed: a mouse does it at once, a finger with a tap, as it may also be there to move or to zoom the
// canvas.

const TAP_DISTANCE = 10; // pixels, a finger is never still

export const isTouch = ({ pointerType }) => pointerType === "touch";

/** The browser sends a click after a tap, to whatever is at this place by then, but the finger has already done its work. */
export function dropClick() {
  const types = ["click", "pointerdown"]; // the next tap is another one
  const options = { capture: true }; // not only `true`, with which Node does not remove a listener
  const drop = (e) => {
    if (e.type === "click") {
      e.preventDefault();
      e.stopPropagation();
    }
    for (const type of types) window.removeEventListener(type, drop, options);
  };
  for (const type of types) window.addEventListener(type, drop, options);
}

/**
 * @param {(e: PointerEvent, parts: { entity: object, world: object, view: object }) => void} press
 * @returns {Record<string, Function>} events for renderCardPreview()
 */
export function createPressEvents(press) {
  let finger = null; // that is down, { pointerId, clientX, clientY }
  return {
    pointerdown: (e, parts) => {
      if (e.button !== 0) return;
      if (isTouch(e)) {
        e.preventDefault(); // tells the canvas that the tap is not for the card
        finger = { pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY };
        return;
      }
      e.stopPropagation();
      press(e, parts);
    },
    pointerup: (e, parts) => {
      if (e.pointerId !== finger?.pointerId) return;
      const way = Math.hypot(e.clientX - finger.clientX, e.clientY - finger.clientY);
      finger = null;
      if (way >= TAP_DISTANCE) return;
      dropClick();
      press(e, parts);
    },
    pointercancel: () => { finger = null; }
  };
}
