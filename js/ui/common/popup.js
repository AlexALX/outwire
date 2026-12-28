// js/ui/common/popup.js
// Something small above the page: the palette and the menus. A click beside it or Escape closes it.

const MARGIN = 8; // pixels to the edges of the screen, and to the button that opens it

export class Popup {
  #button;

  /**
   * @param {string} className
   * @param {HTMLElement|null} [button] that opens it, and closes it again
   */
  constructor(className, button = null) {
    this.el = document.createElement("div");
    this.el.className = `popup ${className}`;
    this.el.hidden = true;
    this.#button = button;
    document.addEventListener("pointerdown", ({ target }) => {
      if (this.isOpen && !this.el.contains(target) && !button?.contains(target)) this.close();
    }, true);
    document.addEventListener("keydown", (e) => {
      if (!this.isOpen || e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      this.close();
    }, true);
    button?.setAttribute("aria-expanded", "false");
  }

  get isOpen() {
    return !this.el.hidden;
  }

  /** @param {{ x: number, y: number }} place of its left top corner on the screen. It goes elsewhere if it does not fit there */
  open({ x, y }) {
    this.el.hidden = false;
    const { offsetWidth, offsetHeight, style } = this.el;
    style.left = `${Math.max(MARGIN, Math.min(window.innerWidth - offsetWidth - MARGIN, x))}px`;
    style.top = `${Math.max(MARGIN, Math.min(window.innerHeight - offsetHeight - MARGIN, y))}px`;
    this.#button?.setAttribute("aria-expanded", "true");
  }

  openAtButton() {
    const { left, bottom } = this.#button.getBoundingClientRect();
    this.open({ x: left, y: bottom + MARGIN });
  }

  close() {
    this.el.hidden = true;
    this.#button?.setAttribute("aria-expanded", "false");
  }
}
