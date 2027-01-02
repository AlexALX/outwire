// js/ui/editor/assist/inserted_ends.js
// What a suggestion has written behind its name does not get in the way: a ")" that the user types too does not come twice, and a space
// goes away if a sign follows that needs none, as in "function entity:foo()".

import { replaceText } from "../field/textarea_commands.js";

const PAIRS = { ")": "(", '"': '"' };
const NO_SPACE_BEFORE = [":", ",", ")", "]", "Enter"];

/** Does what is typed end the pair, or something that the user has begun in it? @param {string} inside the text in the pair @param {import("../expression2/e2_assist.js").CodeAssist} assist */
export function endsPair(sign, inside, { hideTexts, findTextAtEnd }) {
  if (sign === '"') return !inside.includes('"');
  const text = hideTexts(inside);
  return !findTextAtEnd(inside) && text.split("(").length <= text.split(")").length;
}

export class InsertedEnds {
  #textarea;
  #assist;
  #pairs = []; // { sign, start, after }: where its text begins, and how many letters are behind the cursor
  #space = -1; // the place behind it

  /** @param {HTMLTextAreaElement} textarea @param {() => void} onSkip the cursor went over a sign instead of writing it @param {import("../expression2/e2_assist.js").CodeAssist} assist */
  constructor(textarea, onSkip, assist) {
    this.#textarea = textarea;
    this.#assist = assist;
    for (const type of ["blur", "click"]) textarea.addEventListener(type, () => this.clear());
    textarea.addEventListener("beforeinput", (e) => { // phones have no useful keydown
      if (e.inputType !== "insertText" || !this.#skip(e.data)) return;
      e.preventDefault();
      onSkip();
    });
  }

  clear() {
    this.#pairs = [];
    this.#space = -1;
  }

  /** Writes a suggestion into the code. @param {{ start: number, end: number, text: string, cursor: number }} insertion see replaceText() */
  insert(insertion) {
    const textarea = this.#textarea, { start, text, cursor } = insertion, position = start + cursor;
    replaceText(textarea, insertion);
    const sign = text[cursor];
    if (PAIRS[sign] && text[cursor - 1] === PAIRS[sign]) this.#pairs.push({ sign, start: position, after: textarea.value.length - position });
    this.#space = text.endsWith(" ") && cursor === text.length ? position : -1;
  }

  /** The key replaces the space. @param {KeyboardEvent} event */
  handleKey({ key, ctrlKey, metaKey, altKey }) {
    if (["Shift", "Control", "Alt", "Meta"].includes(key)) return;
    const { selectionStart, selectionEnd, value } = this.#textarea, place = this.#space;
    this.#space = -1;
    if (ctrlKey || metaKey || altKey || place < 0 || !NO_SPACE_BEFORE.includes(key)) return;
    if (selectionStart === place && selectionEnd === place && value[place - 1] === " ") this.#textarea.setSelectionRange(place - 1, place);
  }

  #skip(sign) {
    const { selectionStart, selectionEnd, value } = this.#textarea, after = value.length - selectionStart;
    const index = this.#pairs.findIndex((pair) => pair.after === after && pair.sign === sign);
    if (index < 0 || selectionStart !== selectionEnd || value[selectionStart] !== sign) return false;
    if (!endsPair(sign, value.slice(this.#pairs[index].start, selectionStart), this.#assist)) return false;
    this.#pairs.length = index;
    this.#textarea.setSelectionRange(selectionStart + 1, selectionStart + 1);
    return true;
  }
}
