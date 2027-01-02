// js/ui/editor/assist/argument_hint.js
// The arguments of the function whose brackets the cursor is in, above the line, while the user types them. Escape closes it.

import { escapeHtml } from "../../common/escape_html.js";
import { getLetterPlace } from "../field/text_range.js";

const GAP = 4; // pixels to the line
const MARGIN = 8; // to the edges of the screen
const MAX_ITEMS = 3; // functions with the same name

/**
 * Above the line, or below it, but never over the list of suggestions.
 * @param {{ left: number, top: number, bottom: number }} line
 * @param {{ width: number, height: number }} size of the hint
 * @param {{ width: number, height: number, top?: number }} view what can be seen
 * @param {{ top: number }|null} list
 * @returns {{ left: number, top: number }|null} null: there is no room
 */
export function placeHint(line, size, { width, height, top = 0 }, list = null) {
  const left = Math.max(MARGIN, Math.min(line.left, width - size.width - MARGIN)), isListAbove = list && list.top < line.top;
  if (!isListAbove && line.top - GAP - size.height >= top) return { left, top: line.top - GAP - size.height };
  const isListBelow = list && !isListAbove, fits = line.bottom + GAP + size.height <= top + height;
  return !isListBelow && fits ? { left, top: line.bottom + GAP } : null;
}

function drawSignature({ entry, active }, formatArg) {
  const args = entry.args.map((arg, i) => (i === active ? `<b>${escapeHtml(formatArg(arg))}</b>` : escapeHtml(formatArg(arg)))).join(", ");
  return `<code><span>${escapeHtml(entry.name)}</span>(${args})${entry.ret ? ` <i>\u2192 ${escapeHtml(entry.ret)}</i>` : ""}</code>`;
}

export class ArgumentHint {
  #textarea;
  #highlightEl;
  #options;
  #reference = null;
  #found = null; // see findSignatures()
  #closedAt = -1; // the bracket of the call whose hint the user has closed
  #isWaiting = false; // the user has typed something, the text is not drawn yet

  /**
   * @param {object} options
   * @param {HTMLElement} options.parent of the hint
   * @param {HTMLTextAreaElement} options.textarea
   * @param {HTMLElement} options.highlightEl below it, with an element for each line, see CodeLayer
   * @param {import("../expression2/e2_assist.js").CodeAssist} options.assist the language
   * @param {() => Promise<object>} options.load its reference
   * @param {() => object|null} options.getIncludes see findSuggestions()
   * @param {() => { top: number }|null} options.getListPlace where the suggestions are, null: they are closed
   * @param {() => boolean} [options.isOn] false: only Ctrl+Space opens it
   */
  constructor({ parent, textarea, highlightEl, ...options }) {
    this.#textarea = textarea;
    this.#highlightEl = highlightEl;
    this.#options = options;
    this.el = document.createElement("div");
    Object.assign(this.el, { className: "e2-arguments", hidden: true });
    this.el.setAttribute("role", "status");
    parent.append(this.el);

    textarea.addEventListener("input", (e) => {
      this.#isWaiting = this.isOpen || (/^(insertText|insertCompositionText)$/.test(e.inputType) && (options.isOn?.() ?? true));
    });
    for (const type of ["click", "keyup"]) textarea.addEventListener(type, () => this.refresh());
    textarea.addEventListener("blur", () => this.close());
    textarea.addEventListener("scroll", () => {
      if (this.isOpen) this.#place();
    });
    window.addEventListener("resize", () => this.close());
  }

  get isOpen() {
    return !this.el.hidden;
  }

  /** The code is drawn with what the user has typed. */
  update() {
    if (!this.#isWaiting) return;
    this.#isWaiting = false;
    this.#show();
  }

  /** The cursor may be at another place. */
  refresh() {
    if (this.isOpen && !this.#isWaiting) this.#show();
  }

  close() {
    this.#isWaiting = false;
    this.el.hidden = true;
    this.#found = null;
  }

  /** @param {KeyboardEvent} event @param {boolean} isHandled has the list of suggestions used it? @returns {boolean} was this key for the hint? */
  handleKey(event, isHandled) {
    if ((event.ctrlKey || event.metaKey) && event.code === "Space") {
      this.#closedAt = -1;
      this.#show();
    } else if (event.key === "Escape" && !isHandled && this.isOpen) {
      this.#closedAt = this.#found.start;
      this.close();
      return true;
    }
    return false;
  }

  async #show() {
    const textarea = this.#textarea, { assist, load, getIncludes } = this.#options;
    if (!this.#reference) {
      try {
        this.#reference = await load();
      } catch {
        return; // the next letter tries it again
      }
      if (document.activeElement !== textarea) return;
    }
    const { value: code, selectionStart: position, selectionEnd } = textarea;
    const found = position !== selectionEnd || textarea.readOnly ? null : assist.findSignatures({
      code, position, reference: this.#reference, includes: getIncludes()
    });
    if (found?.start !== this.#closedAt) this.#closedAt = -1;
    if (!found || this.#closedAt >= 0) return this.close();
    this.#found = found;
    const { items } = found, more = items.length - MAX_ITEMS, [{ entry, active }] = items;
    const text = entry.args[active]?.text || entry.text; // what the argument is for, if somebody has written it
    this.el.innerHTML = `${items.slice(0, MAX_ITEMS).map((item) => drawSignature(item, assist.formatArg)).join("")}${more > 0 ? `<small>and ${more} more</small>` : ""}${text ? `<p>${escapeHtml(text)}</p>` : ""}`;
    this.el.hidden = false;
    this.#place();
  }

  /** At the name of the function, or where the line with the cursor begins if the name is in another one. */
  #place() {
    const { value, selectionStart } = this.#textarea, area = this.#textarea.getBoundingClientRect(), { nameStart } = this.#found;
    const line = getLetterPlace(this.#textarea, this.#highlightEl, selectionStart);
    if (!line || line.bottom <= area.top || line.top >= area.bottom) return this.close();
    const lineStart = value.lastIndexOf("\n", selectionStart - 1) + 1;
    const { left } = getLetterPlace(this.#textarea, this.#highlightEl, Math.max(nameStart, lineStart)), { style } = this.el;
    const view = window.visualViewport ?? { width: window.innerWidth, height: window.innerHeight, offsetTop: 0 };
    const list = this.#options.getListPlace(), text = this.el.querySelector("p");
    if (text) text.hidden = Boolean(list); // the list has a description of its own, two are too much
    style.left = "0"; // so that it gets all the width that it needs
    const place = placeHint(
      { ...line, left: Math.max(left, area.left) }, { width: this.el.offsetWidth, height: this.el.offsetHeight },
      { width: view.width, height: view.height, top: view.offsetTop }, list
    );
    style.visibility = place ? "" : "hidden"; // only until the list is closed
    if (place) Object.assign(style, { left: `${place.left}px`, top: `${place.top}px` });
  }
}
