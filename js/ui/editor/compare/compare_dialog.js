// js/ui/editor/compare/compare_dialog.js
// A window with the differences of two codes, see compare_view.js. What it compares and which buttons it has is said by who makes it.

import { closeOnBackdrop, createDialog, drawHeader } from "../../common/dialog.js";

/**
 * @param {string} title
 * @param {object} [options]
 * @param {string} [options.buttons] HTML of the footer before "Close"
 * @param {string} [options.theme] of the language of the codes, see CodeLanguage
 */
export function createCompareDialog(title, { buttons = "", theme = "" } = {}) {
  const dialog = createDialog("window compare-modal", title, `
    ${drawHeader({ icon: "compare", title })}
    <div class="compare-bar">
      <span class="compare-count"></span>
      <span class="window-note"></span>
    </div>
    <div class="e2-code compare-view ${theme}" tabindex="0"></div>
    <footer class="window-footer">
      <span class="window-message" role="alert"></span>
      ${buttons}
      <button type="button" class="primary" data-close="">Close</button>
    </footer>`);
  closeOnBackdrop(dialog);
  const find = (selector) => dialog.querySelector(selector);
  const viewEl = find(".compare-view"), countEl = find(".compare-count"), noteEl = find(".window-note"), subtitleEl = find(".window-title small");
  let view = null;

  viewEl.addEventListener("click", (e) => {
    const button = e.target.closest(".compare-hidden");
    if (!button) return;
    button.outerHTML = view.drawSame(Number(button.dataset.from), Number(button.dataset.to));
    viewEl.focus({ preventScroll: true }); // the button is gone
  });

  return {
    dialog,
    find,
    viewEl,
    /** Nothing is known yet but this. */
    clear(subtitle) {
      viewEl.textContent = countEl.textContent = noteEl.textContent = "";
      subtitleEl.textContent = subtitle;
    },
    /** @param {import("./compare_view.js").CompareView} compared @param {string} subtitle @param {string} note what the colors mean */
    show(compared, subtitle, note) {
      view = compared;
      subtitleEl.textContent = subtitle;
      noteEl.textContent = note;
      countEl.innerHTML = `<b data-kind="added">+${view.added}</b> <b data-kind="removed">\u2212${view.removed}</b>`;
      viewEl.style.setProperty("--digits", view.digits);
      viewEl.innerHTML = view.draw();
    }
  };
}
