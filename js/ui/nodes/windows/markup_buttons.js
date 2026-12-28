// js/ui/nodes/windows/markup_buttons.js
// Buttons below a field for a text with formatting: each shows the signs that it puts into the text. See js/libs/markup_edit.js.

import { editMarkup } from "../../../libs/markup_edit.js";
import { TEXT_COLORS } from "../../../libs/text_markup.js";
import { replaceText } from "../../editor/field/textarea_commands.js";

const BUTTONS = [
  { kind: "heading", signs: "# Title", hint: "Heading. Again: a smaller one, after three of them a usual line" },
  { kind: "bold", signs: "**bold**", hint: "Bold", key: "Ctrl+B" },
  { kind: "italic", signs: "*italic*", hint: "Italic", key: "Ctrl+I" },
  { kind: "struck", signs: "~~struck~~", hint: "Struck out" },
  { kind: "code", signs: "`code`", hint: "Code, of several lines a block" },
  { kind: "list", signs: "- item", hint: "List" },
  { kind: "numbers", signs: "1. item", hint: "Numbered list" },
  { kind: "line", signs: "---", hint: "A line across" },
  { kind: "link", signs: "[text](https://...)", hint: "Link to a web page" }
];
const KEYS = { KeyB: "bold", KeyI: "italic" }; // by their places, so that other layouts work too

const drawButton = ({ kind, signs, hint, key }) => `
  <button type="button" data-markup="${kind}" data-hint="${hint}" ${key ? `data-hint-key="${key}"` : ""} aria-label="${hint}">${signs}</button>`;

const drawSwatch = ([name, color]) => `
  <button type="button" class="color-swatch" data-markup="color" data-color="${name}" style="--swatch-color: ${color}" data-hint="[color=${name}]"
    aria-label="Color ${name}"></button>`;

/** Only what differs is replaced, so that undo goes back by one step and the text does not jump. */
function change(textarea, { text, start, end }) {
  const old = textarea.value;
  if (text === old || text.length > textarea.maxLength) return;
  const shortest = Math.min(old.length, text.length);
  let from = 0, same = 0;
  while (from < shortest && old[from] === text[from]) from += 1;
  while (same < shortest - from && old.at(-1 - same) === text.at(-1 - same)) same += 1;
  if (from + same === text.length && from) from -= 1; // browsers do not insert an empty text
  else if (from + same === text.length && same) same -= 1;
  replaceText(textarea, { start: from, end: old.length - same, text: text.slice(from, text.length - same), cursor: 0 });
  textarea.setSelectionRange(start, end);
}

/** @param {HTMLTextAreaElement} textarea with a maxlength @returns {HTMLElement} the buttons for it */
export function createMarkupButtons(textarea) {
  const el = document.createElement("div");
  el.className = "markup-buttons";
  el.setAttribute("role", "toolbar");
  el.ariaLabel = "Formatting";
  el.innerHTML = `
    ${BUTTONS.map(drawButton).join("")}
    <div class="color-choice" role="group" aria-label="Color of the text">
      ${Object.entries(TEXT_COLORS).map(drawSwatch).join("")}
      <input type="color" value="#ff8800" data-hint="Any other color" aria-label="Any other color" />
    </div>`;
  const apply = (kind, color) => {
    const { value: text, selectionStart: start, selectionEnd: end } = textarea;
    change(textarea, editMarkup({ text, start, end }, kind, color));
  };
  el.addEventListener("click", (e) => {
    const { markup, color } = e.target.closest("[data-markup]")?.dataset ?? {};
    if (markup) apply(markup, color);
  });
  const colorInput = el.querySelector("input");
  colorInput.addEventListener("change", () => apply("color", colorInput.value));
  textarea.addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || !KEYS[e.code]) return;
    e.preventDefault();
    e.stopPropagation();
    apply(KEYS[e.code]);
  });
  return el;
}
