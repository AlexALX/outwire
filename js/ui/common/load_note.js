// js/ui/common/load_note.js
// The note of a page that it cannot run, which is in its HTML.

/** The first thing that a page does: its scripts are there. Nothing after it runs in a browser that is too old, see js/platform/old_browsers.js. */
export function removeLoadNote() {
  if (document.documentElement.dataset.oldBrowser !== undefined) throw new Error("This browser is too old for this page");
  document.getElementById("load-note").remove();
  document.querySelector(".page").classList.remove("is-loading"); // the browser draws it after this script
}
