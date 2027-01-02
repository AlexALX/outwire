// js/ui/editor/compare/compare_view.js
// The lines of two versions of a code in one list: what is gone, what is new, and a few lines around it.

import { findAuthors, findChanges, pairLines } from "../../../libs/text_diff.js";
import { drawIcon } from "../../common/icons.js";
import { highlightE2 } from "../expression2/syntax_e2.js";

const CONTEXT = 3; // lines around a change that stay the same
const MIN_HIDDEN = 5; // a button instead of less lines is no use
const AUTHORS = {
  first: { name: "site", text: "Changed on the site" },
  second: { name: "user", text: "Changed by you" },
  both: { name: "both", text: "Changed on the site and by you" }
};

/**
 * Marks parts of a text in its HTML.
 * @param {string} html as highlightE2() makes it
 * @param {[number, number][]} ranges starts and ends in the text, in their order
 */
export function markRanges(html, ranges) {
  if (!ranges?.length) return html;
  let out = "", place = 0, index = 0, isMarked = false;
  const mark = (isOn) => {
    if (isOn !== isMarked) out += isOn ? "<mark>" : "</mark>";
    isMarked = isOn;
  };
  for (const [part] of html.matchAll(/<[^>]*>|&[^;]+;|[^]/g)) {
    if (part[0] === "<") mark(false); // a mark cannot go over the end of an element
    else {
      while (ranges[index]?.[1] <= place) index += 1;
      mark(ranges[index]?.[0] <= place);
      place += 1;
    }
    out += part;
  }
  mark(false);
  return out;
}

const drawLine = (html, number, kind = "") =>
  `<div class="compare-line"${kind && ` data-kind="${kind}"`}><i data-number="${number}"></i><code>${html || "<br>"}</code></div>`;

export class CompareView {
  added = 0; // lines
  removed = 0;
  #changes;
  #authors;
  #before;
  #after;
  #beforeHtml;
  #afterHtml;

  /**
   * @param {string} before the original
   * @param {string} after the version of the user
   * @param {object} [names] see highlightE2()
   * @param {typeof highlightE2} [highlight] of another language
   * @param {string|null} [older] what both come from: then each change says who has made it
   */
  constructor(before, after, names, older = null, highlight = highlightE2) {
    this.#before = before.split("\n");
    this.#after = after.split("\n");
    this.#beforeHtml = highlight(before, names).split("\n");
    this.#afterHtml = highlight(after, names).split("\n");
    this.#changes = findChanges(this.#before, this.#after);
    this.#authors = older === null ? [] : findAuthors(older.split("\n"), this.#before, this.#after, this.#changes);
    for (const { added, removed } of this.#changes) {
      this.added += added;
      this.removed += removed;
    }
  }

  /** How many digits the numbers of the lines have. */
  get digits() {
    return String(Math.max(this.#before.length, this.#after.length)).length;
  }

  /** Lines that are the same in both. @param {number} start index in the second code @param {number} end the one behind them */
  drawSame(start, end) {
    return this.#afterHtml.slice(start, end).map((html, i) => drawLine(html, start + i + 1)).join("");
  }

  #drawChange({ before, removed, after, added }, author) {
    const { name, text } = AUTHORS[author] ?? {};
    const label = name ? `<div class="compare-author" data-author="${name}"><i></i><span>${text}</span></div>` : "";
    const pairs = pairLines(this.#before.slice(before, before + removed), this.#after.slice(after, after + added));
    const gone = this.#beforeHtml.slice(before, before + removed)
      .map((html, i) => drawLine(markRanges(html, pairs.removed.get(i)), before + i + 1, "removed"));
    const there = this.#afterHtml.slice(after, after + added)
      .map((html, i) => drawLine(markRanges(html, pairs.added.get(i)), after + i + 1, "added"));
    return [label, ...gone, ...there].join("");
  }

  /** Lines between two changes, those that are far from both are behind a button. */
  #drawBetween(start, end) {
    const from = start === 0 ? 0 : start + CONTEXT, to = end === this.#after.length ? end : end - CONTEXT;
    if (to - from < MIN_HIDDEN) return this.drawSame(start, end);
    const button = `<button type="button" class="compare-hidden" data-from="${from}" data-to="${to}">${drawIcon("down")}${to - from} lines without changes</button>`;
    return this.drawSame(start, from) + button + this.drawSame(to, end);
  }

  /** @returns {string} HTML. A button in it with data-from and data-to stands for lines that drawSame() draws */
  draw() {
    if (!this.#changes.length) return "<p>There is no difference.</p>";
    const parts = [];
    let place = 0;
    for (const [i, change] of this.#changes.entries()) {
      parts.push(this.#drawBetween(place, change.after), this.#drawChange(change, this.#authors[i]));
      place = change.after + change.added;
    }
    parts.push(this.#drawBetween(place, this.#after.length));
    return parts.join("");
  }
}
