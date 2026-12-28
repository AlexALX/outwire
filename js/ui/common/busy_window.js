// js/ui/common/busy_window.js
// Covers the page while it works on something that takes long, e.g. a circuit with hundreds of nodes. The browser keeps the clicks that come
// while it hangs and sends them afterwards: they get to this window then, and nothing is done twice.

import { createDialog } from "./dialog.js";
import { drawIcon } from "./icons.js";

const DELAY = 200; // ms, what is done sooner needs no window to look at
const PAINT_INTERVAL = 100; // ms, drawing takes time too

/** Lets the browser draw what has changed. A page in the background does not draw, so it does not wait for that. */
export const waitForPaint = () => new Promise((resolve) => {
  requestAnimationFrame(() => setTimeout(resolve));
  setTimeout(resolve, 100);
});

export class BusyWindow {
  #dialog = null;
  #count = 0; // of what runs, one may start another
  #paintedAt = 0;
  #timer = 0;

  /**
   * Nothing on the page can be used until the work is done. The window can only be seen if that takes a moment, see also show().
   * @template T
   * @param {{ title: string, icon?: string }} options title: "Inserting...", of the first one if one starts another
   * @param {() => Promise<T>} work
   * @returns {Promise<T>}
   */
  async run({ title, icon = "open" }, work) {
    if (this.#count === 0) this.#open(title, icon);
    this.#count += 1;
    try {
      return await work();
    } finally {
      if (this.#count === 1) await waitForPaint(); // now the clicks come that were made while the page did not answer
      this.#count -= 1;
      if (this.#count === 0) this.#close();
    }
  }

  /** The work will take long: shows the window at once, as the timer would come too late. */
  async show() {
    if (!this.#dialog) return;
    this.#reveal();
    await this.#paint();
  }

  /** Call it often and wait for it, so that the page can be drawn in between. */
  async setProgress(done, total) {
    if (!this.#dialog || performance.now() - this.#paintedAt < PAINT_INTERVAL) return;
    const bar = this.#dialog.querySelector("progress");
    bar.max = total;
    bar.value = done;
    await this.#paint();
  }

  async #paint() {
    await waitForPaint();
    this.#paintedAt = performance.now();
  }

  #open(title, icon) {
    const dialog = createDialog("window window--narrow busy-window", title, `
      <span class="window-icon">${drawIcon(icon)}</span>
      <div><strong></strong><progress></progress></div>`);
    dialog.querySelector("strong").textContent = title;
    dialog.addEventListener("cancel", (e) => e.preventDefault());
    dialog.addEventListener("keydown", (e) => {
      if (e.key === "Escape") e.preventDefault(); // or the second one closes it in Chrome
    });
    dialog.showModal();
    this.#dialog = dialog;
    this.#paintedAt = performance.now();
    this.#timer = setTimeout(() => this.#reveal(), DELAY);
  }

  #reveal() {
    this.#dialog?.classList.add("is-shown");
  }

  #close() {
    clearTimeout(this.#timer);
    this.#dialog.close();
    this.#dialog.remove();
    this.#dialog = null;
  }
}
