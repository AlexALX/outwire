// js/ui/common/news_marks.js
// Marks tabs with something new in them until the user looks at it, and the button that shows them while none of them can be seen.

const CLASS = "has-news";

export class NewsMarks {
  #parts;

  /**
   * @param {object} parts
   * @param {Iterable<HTMLElement>} parts.tabs with data-output-tab
   * @param {HTMLElement} parts.button of the toolbar, opens what has the tabs
   * @param {(tab: string) => boolean} parts.isShown can the content of this tab be seen now?
   * @param {() => boolean} parts.isOpen can the tabs themselves be seen?
   */
  constructor({ tabs, button, isShown, isOpen }) {
    this.#parts = { tabs: new Map(Array.from(tabs, (el) => [el.dataset.outputTab, el])), button, isShown, isOpen };
  }

  /** Something new is in this tab. @param {string} tab */
  mark(tab) {
    if (this.#parts.isShown(tab)) return;
    this.#parts.tabs.get(tab).classList.add(CLASS);
    this.update();
  }

  /** Has to be called when another tab is shown, and when they are opened or closed. */
  update() {
    const { tabs, button, isShown, isOpen } = this.#parts;
    for (const [tab, el] of tabs) if (isShown(tab)) el.classList.remove(CLASS);
    button.classList.toggle(CLASS, !isOpen() && [...tabs.values()].some((el) => el.classList.contains(CLASS)));
  }
}
