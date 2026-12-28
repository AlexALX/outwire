// js/ui/common/console_log.js
// The lines in the console of a page: commands with their answers, and what chips print.

import { scrollToEnd } from "./scroll_to_end.js";

/** Older lines go away, or the page would get slower with every line that a chip prints. */
export const MAX_LINES = 5000;

export class ConsoleLog {
  /** @type {(() => void)|null} there is a new line, set by the page */
  onNews = null;
  #shownEntries = new WeakMap(); // list of a chip -> how many of its entries were already taken

  /** @param {HTMLElement} el gets the lines, it is in the element that scrolls */
  constructor(el) {
    this.el = el;
    this.scrollEl = el.closest(".convar-console-log");
  }

  /**
   * @param {{ className: string, html?: string, text?: string, isQuiet?: boolean }} line isQuiet: nobody has to look at it
   * @returns {HTMLElement}
   */
  add({ className, html, text, isQuiet = false }) {
    const line = document.createElement("div");
    line.className = className;
    if (html === undefined) line.textContent = text;
    else line.innerHTML = html;
    this.el.appendChild(line);
    if (this.el.childElementCount > MAX_LINES) this.el.firstElementChild.remove();
    this.showEnd();
    if (!isQuiet) this.onNews?.();
    return line;
  }

  showEnd() {
    scrollToEnd(this.scrollEl);
  }

  clear() {
    this.el.replaceChildren();
  }

  /** All lines as a text, also those of lists that are folded. */
  get text() {
    return Array.from(this.el.children, (line) => {
      const parts = [...line.querySelectorAll("summary, details > div")];
      return parts.length > 0 ? parts.map((part) => part.textContent).join("\n") : line.textContent;
    }).join("\n");
  }

  /**
   * What a chip has printed since the last call. The chip forgets what is too old for the console.
   * @param {{ colorLogs: object[], logs: string[] }} chip a chip or its context
   */
  takePrinted({ colorLogs, logs }) {
    const entries = colorLogs.length > 0 ? colorLogs : logs;
    const shown = this.#shownEntries.get(entries) ?? 0;
    const printed = entries.slice(Math.max(shown, entries.length - MAX_LINES));
    for (const list of [colorLogs, logs]) {
      if (list.length > MAX_LINES) list.splice(0, list.length - MAX_LINES);
    }
    this.#shownEntries.set(entries, entries.length);
    return printed;
  }
}
