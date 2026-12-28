// js/ui/editor/field/text_range.js
// Where a part of a text is on the screen. The text field of the editor does not say it, so it is measured in the colored text below it.

/** A part of the text of an element, which has more elements in it, null: it has no such part. @returns {Range|null} */
export function getTextRange(el, start, end) {
  const range = document.createRange(), walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let before = 0, hasStart = false;
  while (walker.nextNode()) {
    const { currentNode: node } = walker, { length } = node.data;
    if (!hasStart && start < before + length) {
      range.setStart(node, start - before);
      hasStart = true;
    }
    if (hasStart && end <= before + length) {
      range.setEnd(node, end - before);
      return range;
    }
    before += length;
  }
  return null;
}

/**
 * Where a letter of the code is on the screen, with the height of its line.
 * @param {HTMLTextAreaElement} textarea
 * @param {HTMLElement} highlightEl below it, with an element for each line, see CodeLayer
 * @param {number} position in the code
 * @returns {{ left: number, top: number, bottom: number }|null}
 */
export function getLetterPlace(textarea, highlightEl, position) {
  const before = textarea.value.slice(0, position), index = before.split("\n").length - 1, lineEl = highlightEl.children[index];
  if (!lineEl) return null; // it is not drawn yet
  const column = position - (before.lastIndexOf("\n") + 1), { left, top, bottom } = lineEl.getBoundingClientRect();
  const height = parseFloat(getComputedStyle(highlightEl).lineHeight), middle = (top + bottom) / 2;
  const range = column > 0 ? getTextRange(lineEl, column - 1, column) : null;
  return { left: range ? range.getBoundingClientRect().right : left, top: middle - height / 2, bottom: middle + height / 2 };
}
