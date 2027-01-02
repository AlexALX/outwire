// js/ui/editor/assist/completion_list.js
// The list of suggestions at the cursor, with a description of the selected one beside it. Arrows choose, Tab or Enter take one, Escape
// closes the list, and Ctrl+Space opens it without a word.

import { escapeHtml } from "../../common/escape_html.js";
import { getLetterPlace } from "../field/text_range.js";

const GAP = 4; // pixels between the line and the list
const MARGIN = 8; // to the edges of the screen
const MAX_OTHERS = 6; // other functions with the same name in the description
const PAGE = 8; // lines for the keys that go further

const KIND_NAMES = {
  userfunction: "Function of the user", variable: "Variable", constant: "Constant", event: "Event", type: "Type", keyword: "Keyword", directive: "Directive",
  file: "File", library: "Library"
};

/**
 * Below the line, or above it if there is more room. The description is beside the list, or below it on a narrow screen.
 * @param {{ left: number, top: number, bottom: number }} line where the word begins
 * @param {{ width: number, height: number }} size of the list
 * @param {{ width: number, height: number, top?: number }} view what can be seen
 * @returns {{ left: number, top: number, maxHeight: number }}
 */
export function placeList(line, size, { width, height, top = 0 }) {
  const below = top + height - line.bottom - GAP - MARGIN, above = line.top - top - GAP - MARGIN;
  const isBelow = size.height <= below || below >= above, maxHeight = Math.max(isBelow ? below : above, 0), used = Math.min(size.height, maxHeight);
  return {
    left: Math.max(MARGIN, Math.min(line.left, width - size.width - MARGIN)),
    top: isBelow ? line.bottom + GAP : line.top - GAP - used,
    maxHeight
  };
}

/** The letters that go with the word are bold. */
function markWord(name, word, from = 0, to = name.length) {
  const found = word ? name.toLowerCase().lastIndexOf(word.toLowerCase()) : -1; // the end of a path says more
  const start = Math.min(Math.max(found < 0 ? to : found, from), to), end = found < 0 ? to : Math.min(Math.max(found + word.length, start), to);
  const marked = escapeHtml(name.slice(start, end));
  return `${escapeHtml(name.slice(from, start))}${marked && `<b>${marked}</b>`}${escapeHtml(name.slice(end, to))}`;
}

/** If there is no room, the folders are cut and never the name of the file. */
function drawPath(path, typed) {
  const word = typed.replace(/\.txt$/i, ""), at = path.lastIndexOf("/") + 1;
  return `<span class="e2-suggestion-folder">${markWord(path, word, 0, at)}</span><span>${markWord(path, word, at)}</span>`;
}

const drawItem = ({ kind, name, params = "", ret, entries }, word, id) => `
  <div id="${id}" class="e2-suggestion" role="option" aria-selected="false" data-kind="${kind}"${entries?.[0].deprecated ? ' data-is-old="true"' : ""}>
    ${kind === "file" ? drawPath(name, word) : `<span>${markWord(name, word)}<i>${escapeHtml(params)}</i></span>`}<small>${escapeHtml(ret ?? "")}</small>
  </div>`;

function drawInfo({ kind, name, params = "", ret, entries = [], text = "" }, hasLimits, { formatEntry, getNote }) {
  const [entry, ...others] = entries, limit = hasLimits && entry?.limit ? `<p class="e2-suggestion-limit">${escapeHtml(entry.limit)}</p>` : "";
  const returns = (type) => (type ? ` <i>\u2192 ${escapeHtml(type)}</i>` : "");
  if (kind !== "function") {
    const note = text || (kind === "variable" && !ret ? "Its type is not known" : "");
    const about = [KIND_NAMES[kind], entry && getNote(entry)].filter(Boolean).join(" \u00b7 ");
    return `<code>${escapeHtml(`${name}${params}`)}${returns(ret)}</code>${note ? `<p>${escapeHtml(note)}</p>` : ""}${limit}<small>${escapeHtml(about)}</small>`;
  }
  const more = others.slice(0, MAX_OTHERS).map((other) => `<code>${escapeHtml(formatEntry(other))}${returns(other.ret)}</code>`).join("");
  const rest = others.length - MAX_OTHERS;
  return `
    <code>${escapeHtml(formatEntry(entry))}${returns(entry.ret)}</code>
    ${entry.deprecated ? `<p class="e2-suggestion-old">${escapeHtml(entry.deprecated)}</p>` : ""}
    ${entry.text ? `<p>${escapeHtml(entry.text)}</p>` : ""}
    ${limit}
    <small>${escapeHtml(getNote(entry))}</small>
    ${more ? `<hr />${more}` : ""}${rest > 0 ? `<small>and ${rest} more</small>` : ""}`;
}

let lists = 0; // for ids

export class CompletionList {
  #textarea;
  #highlightEl;
  #options;
  #reference = null;
  #found = null; // see findSuggestions()
  #selected = 0;
  #hasChosen = false; // with the arrows: then Enter always takes it
  #isAsked = false;
  #isWaiting = false; // the user has typed something, the text is not drawn yet
  #isInserting = false;

  /**
   * @param {object} options
   * @param {HTMLElement} options.parent of the list
   * @param {HTMLTextAreaElement} options.textarea
   * @param {HTMLElement} options.highlightEl below it, with an element for each line, see CodeLayer
   * @param {import("../expression2/e2_assist.js").CodeAssist} options.assist the language
   * @param {() => Promise<object>} options.load its reference
   * @param {() => object|null} options.getIncludes see findSuggestions()
   * @param {() => object|null} [options.getFiles] see findSuggestions()
   * @param {(insertion: { start: number, end: number, text: string, cursor: number }) => void} options.insert see InsertedEnds
   * @param {boolean} [options.isForGame] see findSuggestions(), without what functions cannot do here
   * @param {() => boolean} [options.isOn] false: only Ctrl+Space opens it
   */
  constructor({ parent, textarea, highlightEl, ...options }) {
    this.#textarea = textarea;
    this.#highlightEl = highlightEl;
    this.#options = options;
    this.el = document.createElement("div");
    Object.assign(this.el, { className: "e2-suggestions", hidden: true });
    this.el.innerHTML = `<div class="e2-suggestion-list" role="listbox" id="e2Suggestions${++lists}" aria-label="Suggestions"></div><div class="e2-suggestion-info"></div>`;
    [this.listEl, this.infoEl] = this.el.children;
    parent.append(this.el);
    textarea.setAttribute("aria-autocomplete", "list");
    textarea.setAttribute("aria-controls", this.listEl.id);

    textarea.addEventListener("input", (e) => {
      const isTyped = !this.#isInserting && (/^(insertText|insertCompositionText)$/.test(e.inputType) || (this.isOpen && e.inputType.startsWith("delete")));
      this.#isWaiting = isTyped && (this.isOpen || (options.isOn?.() ?? true));
      if (!this.#isWaiting) this.close();
    });
    for (const type of ["blur", "click"]) textarea.addEventListener(type, () => this.close());
    textarea.addEventListener("scroll", () => { // also when the user types at the end of a long line
      if (this.isOpen) this.#place();
    });
    window.addEventListener("resize", () => this.close());
    for (const type of ["pointerdown", "mousedown"]) {
      this.el.addEventListener(type, (e) => {
        if (e.pointerType !== "touch") e.preventDefault(); // the text field keeps the focus
      });
    }
    this.listEl.addEventListener("click", (e) => {
      const index = [...this.listEl.children].indexOf(e.target.closest("[role=option]"));
      if (index >= 0) this.#accept(index);
    });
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

  /** Shows everything that can be at the cursor. */
  open() {
    this.#isAsked = true;
    return this.#show();
  }

  close() {
    this.#isWaiting = false;
    this.#isAsked = false;
    if (!this.isOpen) return;
    this.el.hidden = true;
    this.#found = null;
    this.#textarea.removeAttribute("aria-activedescendant");
  }

  /** @param {KeyboardEvent} event @returns {boolean} was this key for the list? */
  handleKey(event) {
    const { key } = event;
    if (event.isComposing) return false;
    if ((event.ctrlKey || event.metaKey) && event.code === "Space") {
      this.open();
      return true;
    }
    if (!this.isOpen || ["Shift", "Control", "Alt", "Meta"].includes(key)) return false;
    if (event.ctrlKey || event.metaKey || event.altKey) {
      this.close();
      return false;
    }
    if (this.#isWaiting) { // the list is still that of the last letter
      this.update();
      if (!this.isOpen) return false;
    }
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: PAGE, PageUp: -PAGE }[key];
    if (step) this.#select(step, Math.abs(step) === 1);
    else if (key === "Escape") this.close();
    else if (key === "Tab" && !event.shiftKey) this.#accept(this.#selected);
    else if (key === "Enter" && !event.shiftKey) {
      // Whoever has typed a whole name wants a new line, but not in the quotes of a path
      const { items, word } = this.#found, isReady = !word || items.some(({ name }) => name === word);
      if (isReady && !this.#hasChosen && items[0].kind !== "file" && !items[0].isInText) {
        this.close();
        return false;
      }
      this.#accept(this.#selected);
    } else {
      if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(key)) this.close();
      return false;
    }
    return true;
  }

  async #show() {
    const { load } = this.#options;
    if (!this.#reference) {
      try {
        this.#reference = await load();
      } catch {
        return; // the next letter tries it again
      }
      if (document.activeElement !== this.#textarea) return;
    }
    const found = this.#find();
    if (!found) return this.close();
    this.#found = found;
    this.#hasChosen = false;
    this.listEl.innerHTML = found.items.map((item, i) => drawItem(item, found.word, `${this.listEl.id}-${i}`)).join("");
    this.el.hidden = false;
    this.listEl.scrollTop = 0;
    this.#mark(0);
  }

  #find() {
    const { value: code, selectionStart: position, selectionEnd, readOnly } = this.#textarea, { assist, getIncludes, getFiles, isForGame } = this.#options;
    if (position !== selectionEnd || readOnly) return null;
    return assist.findSuggestions({
      code, position, reference: this.#reference, includes: getIncludes(), files: getFiles?.(), isForGame, isAsked: this.#isAsked
    });
  }

  #select(step, isRound) {
    const { length } = this.#found.items, next = this.#selected + step;
    this.#hasChosen = true;
    this.#mark(isRound ? (next + length) % length : Math.max(0, Math.min(length - 1, next)));
  }

  #mark(index) {
    this.listEl.children[this.#selected]?.setAttribute("aria-selected", "false");
    this.#selected = index;
    const option = this.listEl.children[index];
    option.setAttribute("aria-selected", "true");
    this.#textarea.setAttribute("aria-activedescendant", option.id);
    this.infoEl.innerHTML = drawInfo(this.#found.items[index], !this.#options.isForGame, this.#options.assist);
    this.infoEl.scrollTop = 0;
    option.scrollIntoView({ block: "nearest" });
    this.#place();
  }

  #place() {
    const line = getLetterPlace(this.#textarea, this.#highlightEl, this.#found.start), area = this.#textarea.getBoundingClientRect();
    if (!line || line.bottom <= area.top || line.top >= area.bottom) return this.close();
    const { style } = this.el, view = window.visualViewport ?? { width: window.innerWidth, height: window.innerHeight, offsetTop: 0 };
    style.maxHeight = "";
    const { offsetWidth, offsetHeight } = this.el;
    const { left, top, maxHeight } = placeList(line, { width: offsetWidth, height: offsetHeight }, { width: view.width, height: view.height, top: view.offsetTop });
    Object.assign(style, { left: `${left}px`, top: `${top}px`, maxHeight: `${maxHeight}px` });
  }

  #accept(index) {
    const { items, start, end } = this.#found, { text, cursor } = this.#options.assist.getInsertion(items[index], this.#textarea.value.slice(end));
    this.close();
    this.#isInserting = true;
    this.#options.insert({ start, end, text, cursor });
    this.#isInserting = false;
    this.#isWaiting = /[ :".]$/.test(text.slice(0, cursor)) && (this.#options.isOn?.() ?? true); // "event " and '#include "' have names of their own, and so has a library
  }
}
