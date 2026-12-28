// js/ui/editor/page/json_view.js
// Shows JSON with colors. The AST of a big chip has 60 thousand lines, so only the parts that can be seen get them.

import { getShortcutKey } from "../../common/keyboard_shortcuts.js";
import { highlightJson } from "./syntax_json.js";

const PART_LINES = 100; // the same as in editor_page.css
const REACH = "100% 0px"; // parts so far above and below get their colors before the user scrolls there

const getLongestLine = (text) => text.split("\n").reduce((longest, { length }) => Math.max(longest, length), 0);

/** Parts of a text with so many lines each, without the line break between two of them. */
export function splitLines(text, size = PART_LINES) {
  const lines = text.split("\n");
  const parts = [];
  for (let i = 0; i < lines.length; i += size) parts.push(lines.slice(i, i + size).join("\n"));
  return parts;
}

export class JsonView {
  #parts = []; // { el, text, columns, isNear, hasColors }
  #observer;

  /** @param {HTMLElement} el scrolls, and shows white space as it is */
  constructor(el) {
    this.el = el;
    this.#observer = new IntersectionObserver((entries) => {
      if (!el.clientHeight) return; // it is hidden, and the next time the same parts are seen first
      const seen = new Map(entries.map(({ target, isIntersecting }) => [target, isIntersecting]));
      for (const part of this.#parts) {
        if (!seen.has(part.el)) continue;
        part.isNear = seen.get(part.el);
        if (part.isNear && !part.hasColors) this.#draw(part);
      }
    }, { root: el, rootMargin: REACH });

    el.addEventListener("keydown", (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || getShortcutKey(e) !== "a") return;
      e.preventDefault(); // or it would select the whole page
      getSelection().selectAllChildren(el);
    });
    el.addEventListener("copy", (e) => {
      const selection = getSelection();
      if (!selection.rangeCount || selection.isCollapsed || !el.contains(selection.getRangeAt(0).commonAncestorContainer)) return;
      e.preventDefault(); // the browser leaves out all parts that it has not drawn
      e.clipboardData.setData("text/plain", this.#getSelectedText(selection.getRangeAt(0)));
    });
  }

  /** All of it. */
  get text() {
    return this.#parts.map(({ text }) => text).join("\n");
  }

  /** Only makes the parts again that are different: variables can change in every frame. */
  show(text) {
    const texts = splitLines(text);
    for (const { el } of this.#parts.splice(texts.length)) {
      this.#observer.unobserve(el);
      el.remove();
    }
    texts.forEach((partText, i) => {
      const part = this.#parts[i] ?? this.#addPart();
      if (part.text === partText) return;
      part.text = partText;
      part.columns = getLongestLine(partText);
      this.#draw(part);
    });
    // All parts are as wide as the longest line of all, or the width would change with those that the browser draws
    this.el.style.setProperty("--columns", Math.max(...this.#parts.map(({ columns }) => columns)));
  }

  #getSelectedText(selected) {
    const texts = [];
    for (const { el } of this.#parts) {
      if (!selected.intersectsNode(el)) continue;
      const range = document.createRange();
      range.selectNodeContents(el);
      if (range.compareBoundaryPoints(Range.START_TO_START, selected) < 0) range.setStart(selected.startContainer, selected.startOffset);
      if (range.compareBoundaryPoints(Range.END_TO_END, selected) > 0) range.setEnd(selected.endContainer, selected.endOffset);
      texts.push(range.toString()); // of the document, no matter what is drawn
    }
    return texts.join("\n");
  }

  #addPart() {
    const el = document.createElement("div");
    const part = { el, text: null, columns: 0, isNear: this.#parts.length === 0, hasColors: false };
    this.#parts.push(part);
    this.el.append(el);
    this.#observer.observe(el);
    return part;
  }

  /** Colors stay when the part is far away again, or a selection in it would get lost. */
  #draw(part) {
    part.hasColors = part.isNear;
    if (part.hasColors) part.el.innerHTML = highlightJson(part.text);
    else part.el.textContent = part.text;
  }
}
