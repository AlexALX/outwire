// js/ui/editor/field/code_layer.js
// What an editor of code draws below its textarea: the code with colors, and the numbers of its lines.

/**
 * @typedef {object} FieldLanguage what a text field has to know of its language: E2_FIELD or STARFALL_FIELD
 * @property {string} title "E2"
 * @property {(code: string, names?: object, includes?: object|null) => string} highlight HTML of a code, names: what exists, if the language asks for it
 * @property {string} theme class of the elements that codes are in, "": they look as E2
 * @property {(line: string) => { path: string, start: number, end: number }|null} findIncludePath the path of an included file in a line, and where it is there
 */

/**
 * The lines that make the difference between two texts.
 * @param {string[]} before
 * @param {string[]} after
 * @returns {{ start: number, removed: number, added: number }}
 */
export function findChangedLines(before, after) {
  const shorter = Math.min(before.length, after.length);
  let start = 0;
  while (start < shorter && before[start] === after[start]) start += 1;
  let end = 0;
  while (end < shorter - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end += 1;
  return { start, removed: before.length - start - end, added: after.length - start - end };
}

export class CodeLayer {
  #lines = []; // HTML of each line, every one of them has an element of its own in highlightEl

  #highlight;

  /** @param {{ highlightEl: HTMLElement, gutterEl: HTMLElement, highlight: FieldLanguage["highlight"] }} options */
  constructor({ highlightEl, gutterEl, highlight }) {
    this.#highlight = highlight;
    this.highlightEl = highlightEl;
    this.gutterEl = gutterEl;
  }

  /**
   * Shows a code. Only the lines that look different are made again: a big program has more than ten
   * thousand elements, and with all of them every letter that is typed would take a while.
   * @param {string} code
   * @param {object} [names] see highlight() of FieldLanguage, as the next one
   * @param {Map|object|string[]|null} [includeSources]
   */
  show(code, names, includeSources) {
    const lines = this.#highlight(code, names, includeSources).split("\n");
    if (lines.length !== this.#lines.length) {
      this.gutterEl.textContent = lines.map((_, i) => i + 1).join("\n");
    }

    const { start, removed, added } = findChangedLines(this.#lines, lines);
    this.#lines = lines;
    if (!removed && !added) return;
    const range = document.createRange();
    range.setStart(this.highlightEl, start);
    range.setEnd(this.highlightEl, start + removed);
    range.deleteContents();
    const html = lines.slice(start, start + added).map((line) => `<span>${line}\n</span>`).join("");
    range.insertNode(range.createContextualFragment(html));
  }
}
