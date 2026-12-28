// js/ui/editor/field/code_layer.js
// What an editor of E2 code draws below its textarea: the code with colors, and the numbers of its lines.

import { highlightE2 } from "../expression2/syntax_e2.js";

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

  /** @param {{ highlightEl: HTMLElement, gutterEl: HTMLElement }} elements */
  constructor({ highlightEl, gutterEl }) {
    this.highlightEl = highlightEl;
    this.gutterEl = gutterEl;
  }

  /**
   * Shows a code. Only the lines that look different are made again: a big program has more than ten
   * thousand elements, and with all of them every letter that is typed would take a while.
   * @param {string} code
   * @param {object} [names] see highlightE2(), as the next one
   * @param {Map|object|string[]|null} [includeSources]
   */
  show(code, names, includeSources) {
    const lines = highlightE2(code, names, includeSources).split("\n");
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
