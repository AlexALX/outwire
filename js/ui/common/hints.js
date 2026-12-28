// js/ui/common/hints.js
// Hints of the page, instead of those that the browser makes of `title`: the text is in data-hint of an element, and data-hint-key
// is the key that does the same. One element shows them all, above everything, also above an open window.

const DELAY_MS = 450; // the cursor has to rest first
const NEXT_MS = 300; // the hint of a neighbor comes at once if the last one has gone only so long ago
const GAP = 8; // pixels to what the hint is about
const MARGIN = 6; // pixels to the edges of the screen
const REACH = Object.freeze({ x: 70, y: 22 }); // of something big only what is so near to the cursor counts

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/**
 * Place of a hint: below its element, or above it where there is no room. All in pixels of the screen.
 * @param {{ x: number, y: number }} mouse
 * @param {{ left: number, right: number, top: number, bottom: number }} box of the element
 * @param {{ width: number, height: number }} size of the hint
 * @param {{ width: number, height: number }} screen
 * @returns {{ left: number, top: number }}
 */
export function placeHint(mouse, box, size, screen) {
  const left = Math.max(box.left, mouse.x - REACH.x), right = Math.min(box.right, mouse.x + REACH.x);
  const top = Math.max(box.top, mouse.y - REACH.y), bottom = Math.min(box.bottom, mouse.y + REACH.y);
  const isBelow = bottom + GAP + size.height + MARGIN <= screen.height;
  return {
    left: clamp((left + right - size.width) / 2, MARGIN, Math.max(MARGIN, screen.width - size.width - MARGIN)),
    top: isBelow ? bottom + GAP : Math.max(MARGIN, top - GAP - size.height)
  };
}

/** Shows the hints of a page from now on. Elements can come and go, and change their hints, at any time. */
export function attachHints() {
  const el = document.createElement("div");
  el.className = "hint";
  el.role = "tooltip";
  el.popover = "manual"; // popovers are drawn above modal dialogs
  const textEl = document.createElement("span"), keyEl = document.createElement("kbd");
  el.append(textEl, keyEl);
  document.body.append(el);

  let target = null; // the element with a hint under the cursor
  let mouse = null;
  let timer = 0;
  let hiddenAt = -Infinity;

  const hide = () => {
    clearTimeout(timer);
    if (!el.matches(":popover-open")) return;
    el.hidePopover();
    hiddenAt = performance.now();
  };

  const show = () => {
    const { hint = "", hintKey = "" } = target.dataset;
    if (!hint || !target.isConnected) return;
    textEl.textContent = hint;
    keyEl.textContent = hintKey;
    keyEl.hidden = !hintKey;
    el.showPopover();
    const { offsetWidth: width, offsetHeight: height } = el;
    const { left, top } = placeHint(mouse, target.getBoundingClientRect(), { width, height }, { width: innerWidth, height: innerHeight });
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  };

  const setTarget = (next) => {
    if (next === target) return;
    hide();
    target = next;
    if (next?.dataset.hint) timer = setTimeout(show, performance.now() - hiddenAt < NEXT_MS ? 0 : DELAY_MS);
  };

  const onMove = (e) => { mouse = { x: e.clientX, y: e.clientY }; };
  document.addEventListener("pointerover", (e) => {
    onMove(e);
    // With a button down the mouse moves something
    setTarget(e.buttons || e.pointerType === "touch" ? null : e.target.closest?.("[data-hint]") ?? null);
  });
  document.addEventListener("pointermove", onMove, { passive: true });
  document.documentElement.addEventListener("pointerleave", () => setTarget(null));
  // It does not come back until the cursor has been somewhere else
  for (const type of ["pointerdown", "keydown", "wheel"]) document.addEventListener(type, hide, { capture: true, passive: true });
  window.addEventListener("blur", hide);
}
