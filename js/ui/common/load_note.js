// js/ui/common/load_note.js
// The note of a page that it cannot run, which is in its HTML.

const POLICY = 'head > meta[http-equiv="Content-Security-Policy"][content*="script-src"]';

/**
 * The first thing that a page does: its scripts are there. Nothing after it runs in a browser that is too old, see js/platform/old_browsers.js, or if
 * nothing says which scripts the page may run: js/platform/script_policy.js has not loaded, or has failed.
 */
export function removeLoadNote() {
  if (document.documentElement.dataset.oldBrowser !== undefined) throw new Error("This browser is too old for this page");
  const note = document.getElementById("load-note");
  if (!document.querySelector(POLICY)) {
    note.textContent = "The page was stopped, because its security policy has not loaded. Reload the page to try it again.";
    note.classList.add("is-shown");
    throw new Error("The page has no policy for its scripts");
  }
  note.remove();
  document.querySelector(".page").classList.remove("is-loading"); // the browser draws it after this script
}
