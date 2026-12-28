// js/ui/common/local_note.js
// The green line in windows that take files of the user: nothing is sent to a server. The user can close it, then it is gone from all
// windows for good.

import { drawIcon } from "./icons.js";
import { SavedSettings } from "./saved_settings.js";

const KIND = Object.freeze({
  storageKey: "e2js.localNote", // the same for all pages
  defaults: { hidden: false }
});

/** For the hint of a button that opens files and has no room for the note. */
export const LOCAL_HINT = "100% local: your files are not uploaded to any server";

const HTML = `
  ${drawIcon("shield")}
  <span><strong>100% local.</strong> Your files stay in this browser<span class="local-note-more"> and are not uploaded to any server</span>.</span>
  <button type="button" class="window-close" data-hint="Do not show again" aria-label="Do not show again">${drawIcon("close")}</button>`;

/**
 * Puts the note into a window. It is only seen if the user has not closed it, which is read again each time the window opens: that may have
 * changed in another window or page.
 * @param {Element} neighbor
 * @param {InsertPosition} place see insertAdjacentElement()
 * @param {{ isStrip?: boolean }} [options] isStrip: from edge to edge and lower, for windows with little room
 */
export function addLocalNote(neighbor, place, { isStrip = false } = {}) {
  const dialog = neighbor.closest("dialog");
  const note = document.createElement("div");
  note.className = `local-note${isStrip ? " is-strip" : ""}`;
  note.innerHTML = HTML;
  const refresh = () => { note.hidden = new SavedSettings(KIND).get("hidden"); };
  note.querySelector("button").addEventListener("click", () => {
    new SavedSettings(KIND).set({ hidden: true });
    note.hidden = true;
    dialog.querySelector(".window-header .window-close").focus({ preventScroll: true }); // the button with the focus is gone
  });
  dialog.addEventListener("beforetoggle", (e) => {
    if (e.target === dialog && e.newState === "open") refresh();
  });
  refresh();
  neighbor.insertAdjacentElement(place, note);
}
