// js/ui/nodes/windows/text_popup.js
// A small window with a text that can be selected and copied: the value of a port, the warnings of a chip. It does not stop what is
// around it and stays until its cross closes it. The mouse moves it by its header.

import { copyText } from "../../common/dialog.js";
import { followPointer } from "../../common/follow_pointer.js";
import { drawIcon } from "../../common/icons.js";

const MARGIN = 8; // pixels to the edges of the area that it stays in

const TEMPLATE = `
  <header>
    <i></i>
    <div><strong></strong><small></small></div>
    <button type="button" data-action="copy">${drawIcon("copy")}<span>Copy</span></button>
    <button type="button" data-action="close" data-hint="Close" aria-label="Close">${drawIcon("close")}</button>
  </header>
  <pre tabindex="0"></pre>`;

/** @typedef {{ left: number, top: number, right: number, bottom: number }} Area in pixels of the screen */

export class TextPopup {
  #getArea;
  #onClose;
  #place = { left: 0, top: 0 };
  #parts;
  #isHeld = false;
  #lines = null; // see show()

  /**
   * @param {object} [options]
   * @param {HTMLElement} [options.parent] a dialog has to hold its popups, or they would be below it
   * @param {string} [options.className]
   * @param {() => Area} [options.getArea] what it has to stay in, the whole page by default
   * @param {() => void} [options.onClose]
   * @param {() => void} [options.onDrag] the mouse has moved it, see `place`
   */
  constructor({
    parent = document.body, className = "", onClose = () => {}, onDrag = () => {},
    getArea = () => ({ left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight })
  } = {}) {
    this.#getArea = getArea;
    this.#onClose = onClose;
    this.el = document.createElement("div");
    this.el.className = `popup text-popup ${className}`;
    this.el.hidden = true;
    this.el.innerHTML = TEMPLATE;
    const [mark, title, note, text] = ["i", "strong", "small", "pre"].map((name) => this.el.querySelector(name));
    this.#parts = { mark, title, note, text };
    this.el.querySelector("[data-action=copy]").addEventListener("click", (e) => copyText(this.#lines ?? text.textContent, e.currentTarget));
    this.el.querySelector("[data-action=close]").addEventListener("click", () => this.close());
    this.el.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault(); // it would also close the dialog around it
      e.stopPropagation();
      this.close();
    });
    this.#bindDrag(onDrag);
    parent.append(this.el);
  }

  get isOpen() {
    return !this.el.hidden;
  }

  /** Where its left top corner is on the screen. */
  get place() {
    return this.#place;
  }

  /** The mouse is moving it. */
  get isHeld() {
    return this.#isHeld;
  }

  /** What it stays in. */
  get area() {
    const { left, top, right, bottom } = this.#getArea();
    return { left: left + MARGIN, top: top + MARGIN, right: right - MARGIN, bottom: bottom - MARGIN };
  }

  get size() {
    return { width: this.el.offsetWidth, height: this.el.offsetHeight };
  }

  /**
   * @param {object} texts
   * @param {string} texts.title
   * @param {string} [texts.note]
   * @param {string} texts.text
   * @param {HTMLElement[]} [texts.lines] show the lines of the text, if a click on them does something
   * @param {string} [texts.mark] classes of the dot before the title
   */
  show({ title, note = "", text, lines = null, mark = "" }) {
    const { mark: markEl, title: titleEl, note: noteEl, text: textEl } = this.#parts;
    markEl.className = mark;
    markEl.hidden = !mark;
    titleEl.textContent = title;
    noteEl.textContent = note;
    this.#lines = lines && text; // elements have no line breaks between them
    if (lines) textEl.replaceChildren(...lines);
    else textEl.textContent = text;
    this.el.hidden = false;
  }

  /** Another text for the same thing. What the user is selecting stays. */
  setText(text) {
    const { text: textEl } = this.#parts;
    if (textEl.textContent === text) return;
    const selection = document.getSelection();
    if (!selection.isCollapsed && textEl.contains(selection.anchorNode)) return;
    textEl.textContent = text;
  }

  /** @param {{ left: number, top: number }} place it goes to the nearest one where all of it can be seen */
  moveTo({ left, top }) {
    const { area } = this;
    const { width, height } = this.size;
    this.#place = {
      left: Math.round(Math.max(area.left, Math.min(area.right - width, left))),
      top: Math.round(Math.max(area.top, Math.min(area.bottom - height, top)))
    };
    this.el.style.left = `${this.#place.left}px`;
    this.el.style.top = `${this.#place.top}px`;
  }

  close() {
    if (!this.isOpen) return;
    this.el.hidden = true;
    this.#onClose();
  }

  #setHeld(isHeld) {
    this.#isHeld = isHeld;
    this.el.classList.toggle("is-held", isHeld);
  }

  #bindDrag(onDrag) {
    this.el.querySelector("header").addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target.closest("button")) return;
      const { left, top } = this.#place;
      this.#setHeld(true);
      followPointer(e, (dx, dy) => {
        this.moveTo({ left: left + dx, top: top + dy });
        onDrag();
      }, () => this.#setHeld(false));
    });
  }
}
