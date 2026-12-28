// js/ui/editor/field/include_link.js
// Opens the file of an #include from the code. A click on its name only puts the cursor there, as everywhere in the text, and shows a
// button "Open" beside the line. With Ctrl the click opens the file at once. Dots below the name say that there is something to click.

import { getTextRange } from "./text_range.js";

const INCLUDE = /^([ \t]*#include\s+")([^"]+)"/;
const GAP = 12; // pixels between the end of the line and the button
const MARGIN = 6; // pixels to the edges of the editor
const isWithControl = ({ ctrlKey, metaKey }) => ctrlKey || metaKey;

/** The path in a line with #include, and where it is there. @param {string} line @returns {{ path: string, start: number, end: number }|null} */
export function findIncludePath(line) {
  const [, before, path] = INCLUDE.exec(line) ?? [];
  return path?.trim() ? { path: path.trim(), start: before.length, end: before.length + path.length } : null;
}

/**
 * Beside the line, or below it if there is no room, or else above it: at the right edge then, where it covers the least of other lines.
 * @param {{ end: number, top: number, bottom: number }} line of the path, end: where its text ends
 * @param {{ width: number, height: number }} button
 * @param {{ width: number, height: number }} view the text that can be seen. All in pixels from its left top corner
 * @returns {{ left: number, top: number }}
 */
export function placeOpenButton(line, button, view) {
  const beside = line.end + GAP;
  if (beside >= MARGIN && beside + button.width + MARGIN <= view.width) {
    return { left: beside, top: (line.top + line.bottom - button.height) / 2 };
  }
  const isBelow = line.bottom + button.height <= view.height;
  return {
    left: Math.max(MARGIN, view.width - button.width - MARGIN),
    top: isBelow ? line.bottom : line.top - button.height
  };
}

/**
 * @param {object} options
 * @param {HTMLTextAreaElement} options.textarea
 * @param {HTMLElement} options.highlightEl below it, with an element for each line, see CodeLayer
 * @param {(path: string) => void} options.onOpen path: as it is written in the code
 */
export function attachIncludeLink({ textarea, highlightEl, onOpen }) {
  const button = document.createElement("button"), mark = document.createElement("div");
  Object.assign(button, { type: "button", className: "e2-include-open", textContent: "Open", hidden: true });
  Object.assign(button.dataset, { hint: "Open this file. The same at once", hintKey: "Ctrl+Click" });
  Object.assign(mark, { className: "e2-include-mark", hidden: true });
  textarea.after(mark, button);
  let shown = null; // { index, path } of the line with the button
  let mouse = null;

  /** Where the path of a line is in the text that can be seen, null: there is none. */
  const measure = (index) => {
    const lineEl = highlightEl.children[index], found = lineEl && findIncludePath(lineEl.textContent);
    const range = found && getTextRange(lineEl, found.start, found.end);
    if (!range) return null;
    const area = textarea.getBoundingClientRect(), path = range.getBoundingClientRect(), { right } = lineEl.getBoundingClientRect();
    const height = parseFloat(getComputedStyle(highlightEl).lineHeight), top = (path.top + path.bottom - height) / 2 - area.top;
    return {
      index, path: found.path, left: path.left - area.left, right: path.right - area.left, end: right - area.left, top, bottom: top + height
    };
  };

  const findAt = ({ clientX, clientY }) => {
    const first = highlightEl.children[0]?.getBoundingClientRect();
    if (!first) return null;
    const height = parseFloat(getComputedStyle(highlightEl).lineHeight), middle = (first.top + first.bottom) / 2;
    const place = measure(Math.round((clientY - middle) / height)), x = clientX - textarea.getBoundingClientRect().left;
    return place && x >= place.left && x <= place.right ? place : null;
  };

  const hide = () => {
    shown = null;
    button.hidden = true;
  };
  const placeButton = () => {
    if (!shown) return;
    const place = measure(shown.index);
    if (place?.path !== shown.path) return hide();
    button.hidden = false;
    const { left, top } = placeOpenButton(place, { width: button.offsetWidth, height: button.offsetHeight }, {
      width: textarea.clientWidth, height: textarea.clientHeight
    });
    Object.assign(button.style, { left: `${left}px`, top: `${top}px` });
  };
  /** The name under the mouse has dots below it, and with Ctrl it looks like a link. */
  const updateMark = (isControl) => {
    const place = mouse ? findAt(mouse) : null;
    mark.hidden = !place;
    mark.classList.toggle("is-link", isControl);
    textarea.classList.toggle("is-on-include", Boolean(place) && isControl);
    if (place) Object.assign(mark.style, { left: `${place.left}px`, top: `${place.top}px`, width: `${place.right - place.left}px`, height: `${place.bottom - place.top}px` });
  };
  const forgetMouse = () => {
    mouse = null;
    updateMark(false);
  };
  const open = (path) => {
    hide();
    forgetMouse();
    onOpen(path);
  };

  textarea.addEventListener("click", (e) => {
    hide();
    if (e.button !== 0 || textarea.selectionStart !== textarea.selectionEnd) return; // a part of the text was selected
    const place = findAt(e);
    if (!place) return;
    if (isWithControl(e)) return open(place.path);
    shown = { index: place.index, path: place.path };
    placeButton();
  });
  textarea.addEventListener("pointermove", (e) => {
    mouse = e.pointerType === "mouse" ? { clientX: e.clientX, clientY: e.clientY } : null;
    updateMark(isWithControl(e));
  });
  textarea.addEventListener("pointerleave", forgetMouse);
  textarea.addEventListener("keydown", (e) => {
    updateMark(isWithControl(e));
    if (["Control", "Meta", "Shift", "Alt"].includes(e.key)) return;
    if (e.key === "Escape" && shown) {
      e.preventDefault(); // it would also close a dialog around the editor
      e.stopPropagation();
    }
    hide(); // the user goes on writing
  });
  textarea.addEventListener("keyup", (e) => updateMark(isWithControl(e)));
  for (const type of ["input", "blur"]) {
    textarea.addEventListener(type, () => {
      hide();
      forgetMouse(); // the dots come back when it moves
    });
  }
  textarea.addEventListener("scroll", () => {
    placeButton();
    updateMark(false);
  });
  new ResizeObserver(placeButton).observe(textarea); // also when the keyboard of a phone comes
  button.addEventListener("pointerdown", (e) => e.preventDefault());
  button.addEventListener("mousedown", (e) => e.preventDefault()); // the text field keeps the focus, or the button would go away
  button.addEventListener("click", () => {
    if (shown) open(shown.path);
  });
  return { hide };
}
