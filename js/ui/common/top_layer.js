// js/ui/common/top_layer.js
// Elements above everything, also above modal dialogs: popovers. Safari has them since 17, Chrome since 114 and Firefox since 125. In older ones the
// element goes into the dialog that is open, because nothing outside of it can be above it.

/**
 * While it is shown it has the class "is-open".
 * @param {HTMLElement} el
 * @returns {{ readonly isOpen: boolean, show: () => void, hide: () => void }}
 */
export function createTopLayer(el) {
  const hasPopover = typeof el.showPopover === "function";
  if (hasPopover) el.popover = "manual";
  else el.hidden = true;
  let isOpen = false;
  return {
    get isOpen() { return isOpen; },
    show() {
      if (isOpen) return;
      isOpen = true;
      el.classList.add("is-open");
      if (hasPopover) return el.showPopover();
      const doc = el.ownerDocument, parent = [...doc.querySelectorAll("dialog[open]")].at(-1) ?? doc.body;
      if (el.parentNode !== parent) parent.append(el);
      el.hidden = false;
    },
    hide() {
      if (!isOpen) return;
      isOpen = false;
      el.classList.remove("is-open");
      if (hasPopover) el.hidePopover();
      else el.hidden = true;
    }
  };
}
