// js/ui/editor/field/code_editor.js
// A text field for code: with colors, the numbers of its lines and a few keys of the editor in the game. It knows no language by itself.
// Suggestions and the helper are options that it gets, see assist/: without them their code is not loaded.

import { getShortcutKey, isHelperKey } from "../../common/keyboard_shortcuts.js";
import { CodeLayer } from "./code_layer.js";
import { attachIncludeLink } from "./include_link.js";
import { duplicateLineOrSelection, insertIndent, replaceText } from "./textarea_commands.js";

const FOUND_TIME = 1800; // ms that a line is lit after goTo()
const TAB_SIZE = 4; // as in css/expression2/e2_editor.css

export class CodeEditor {
  #layer;
  #includeLink = null;
  #completion = null;
  #helper;
  #names;
  #includes = null;
  #onCursor;
  #isDrawPlanned = false;
  #place = { top: 0, left: 0 }; // where it is scrolled to

  /**
   * @param {HTMLElement} element an empty one that becomes the editor. It needs css/expression2/e2_editor.css and has the size
   *   that the page gives it, without a height it is as high as the code
   * @param {object} options
   * @param {import("./code_layer.js").FieldLanguage} options.language
   * @param {string} [options.code]
   * @param {object} [options.names] what exists, for example a registry of E2, see highlightE2()
   * @param {(code: string) => void} [options.onInput] the user has changed the code
   * @param {(line: number, column: number) => void} [options.onCursor] where the cursor is, both count from 1
   * @param {(field: object) => object} [options.completion] suggestions and arguments while the user types, see createCompletion()
   * @param {{ open: (editor: CodeEditor) => void }} [options.helper] F1 or Ctrl+Q opens it, see createE2Helper(). A page that has these keys
   *   for all of it does not need it
   * @param {(path: string) => void} [options.onOpenInclude] the user wants to see the file of an #include, path: as it is written there
   */
  constructor(element, { language, code = "", names, onInput, onCursor, completion, helper, onOpenInclude }) {
    /** What was given as the element. */
    this.element = element;
    element.classList.add("e2-editor");
    if (language.theme) element.classList.add(language.theme);
    element.innerHTML = `
      <div class="e2-gutter"></div>
      <div class="e2-editor-stack">
        <pre class="e2-code" aria-hidden="true"></pre>
        <textarea spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="${language.title} code"></textarea>
      </div>
    `;
    /** The text field itself, for focus, selection, more keys and "readOnly". Change its text with setCode(). */
    this.textarea = element.querySelector("textarea");
    this.#layer = new CodeLayer({
      highlightEl: element.querySelector(".e2-code"),
      gutterEl: element.querySelector(".e2-gutter"),
      highlight: language.highlight
    });
    this.#names = names;
    this.#onCursor = onCursor;
    this.#helper = helper;

    this.textarea.addEventListener("input", () => {
      this.#planDraw();
      onInput?.(this.code);
    });
    this.textarea.addEventListener("scroll", () => {
      const { scrollTop: top, scrollLeft: left } = this.textarea;
      this.#place = { top, left };
      this.#syncScroll();
    });
    if (onOpenInclude) {
      // After the listener for "scroll", which moves the text that it measures
      this.#includeLink = attachIncludeLink({
        textarea: this.textarea, highlightEl: this.#layer.highlightEl, find: language.findIncludePath, onOpen: onOpenInclude
      });
    }
    if (completion) {
      this.#completion = completion({
        parent: element, textarea: this.textarea, highlightEl: this.#layer.highlightEl,
        getIncludes: () => this.#includes, onMove: () => this.#showCursor()
      });
    }
    this.textarea.addEventListener("click", () => this.#showCursor());
    this.textarea.addEventListener("keyup", () => this.#showCursor());
    this.textarea.addEventListener("keydown", (event) => this.#onKeyDown(event));
    this.setCode(code);
  }

  get code() {
    return this.textarea.value;
  }

  /**
   * Shows another code from its start.
   * @param {string} code
   * @param {Map|object|string[]|null} [includes] see setIncludes()
   */
  setCode(code, includes = null) {
    this.#includeLink?.hide();
    this.#completion?.close();
    this.textarea.value = code;
    this.textarea.setSelectionRange(0, 0);
    this.textarea.scrollTop = 0;
    this.textarea.scrollLeft = 0;
    this.#place = { top: 0, left: 0 };
    this.setIncludes(includes);
  }

  /** Call it when the editor can be seen again: the browser forgets where a hidden one was scrolled to. */
  restoreView() {
    const { top, left } = this.#place;
    this.textarea.scrollTop = top;
    this.textarea.scrollLeft = left;
    this.#syncScroll();
    this.#showCursor();
  }

  /** Puts the cursor at a place, both count from 1, and scrolls to it. The line is lit for a moment, yellow for a warning. @returns {HTMLElement} the line */
  goTo(line, column = 1, { isWarning = false } = {}) {
    const { textarea } = this, lines = this.code.split("\n"), index = Math.min(Math.max(line, 1), lines.length) - 1;
    const before = lines[index].slice(0, Math.max(column, 1) - 1);
    const position = lines.slice(0, index).reduce((sum, { length }) => sum + length + 1, before.length);
    textarea.setSelectionRange(position, position);
    this.#draw(); // the last letters may not be there yet

    const lineEl = this.#layer.highlightEl.children[index], area = textarea.getBoundingClientRect(), { top, width } = lineEl.getBoundingClientRect();
    const countColumns = (text) => [...text].reduce((sum, letter) => sum + (letter === "\t" ? TAB_SIZE - (sum % TAB_SIZE) : 1), 0);
    const left = width * (countColumns(before) / (countColumns(lines[index]) || 1));
    textarea.scrollTop += top - area.top - textarea.clientHeight / 3;
    textarea.scrollLeft = left > textarea.clientWidth * 0.8 ? left - textarea.clientWidth / 2 : 0;
    const color = isWarning ? "var(--e2-found-warning)" : "var(--e2-found)";
    lineEl.animate({ backgroundColor: [color, color, "transparent"] }, FOUND_TIME);
    this.#syncScroll();
    this.#showCursor();
    return lineEl;
  }

  /** The word at the cursor, or what is selected. */
  getWord() {
    const { selectionStart, selectionEnd } = this.textarea, { code } = this;
    if (selectionStart !== selectionEnd) return code.slice(selectionStart, selectionEnd);
    return /\w*$/.exec(code.slice(0, selectionStart))[0] + /^\w*/.exec(code.slice(selectionEnd))[0];
  }

  /**
   * Writes a text instead of the word at the cursor if it is the beginning of the name, or a part of it that the user has looked for, or else at
   * the cursor. The user can undo it.
   * @param {string} name
   * @param {(rest: string, before: string) => { text: string, cursor: number }} getText see getInsertion(), before: the code before the text
   */
  insertName(name, getText) {
    const { selectionStart, selectionEnd } = this.textarea, { code } = this;
    const before = /\w*$/.exec(code.slice(0, selectionStart))[0], after = /^\w*/.exec(code.slice(selectionEnd))[0];
    const word = before + after, at = name.toLowerCase().indexOf(word.toLowerCase()), isPart = at > 0 && /^[a-z]\w\w/.test(word); // no variable
    const isWord = selectionStart === selectionEnd && (at === 0 || isPart);
    const start = isWord ? selectionStart - before.length : selectionStart, end = isWord ? selectionEnd + after.length : selectionEnd;
    const insertion = { start, end, ...getText(code.slice(end), code.slice(0, start)) };
    if (this.#completion) this.#completion.insert(insertion);
    else replaceText(this.textarea, insertion);
  }

  /** The codes of the files from #include: functions in them are not red. */
  setIncludes(includes) {
    this.#includes = includes;
    this.#draw();
  }

  #planDraw() {
    if (this.#isDrawPlanned) return;
    this.#isDrawPlanned = true;
    requestAnimationFrame(() => {
      this.#isDrawPlanned = false;
      this.#draw();
    });
  }

  #draw() {
    this.#layer.show(this.code, this.#names, this.#includes);
    this.#syncScroll();
    this.#showCursor();
    this.#completion?.update();
  }

  #syncScroll() {
    const { highlightEl, gutterEl } = this.#layer;
    const { scrollTop, scrollLeft } = this.textarea;
    highlightEl.scrollTop = scrollTop;
    highlightEl.scrollLeft = scrollLeft;
    gutterEl.scrollTop = scrollTop;
  }

  #showCursor() {
    if (!this.#onCursor) return;
    const lines = this.code.slice(0, this.textarea.selectionStart).split("\n");
    this.#onCursor(lines.length, lines.at(-1).length + 1);
  }

  #onKeyDown(event) {
    if (this.#completion?.handleKey(event)) {
      event.preventDefault();
      event.stopPropagation(); // Escape would also close a dialog around the editor
      return;
    }
    if (this.#helper && isHelperKey(event)) {
      event.preventDefault();
      if (!event.repeat) this.#helper.open(this);
      return;
    }
    if (event.altKey || this.textarea.readOnly) return;
    const isControl = event.ctrlKey || event.metaKey;
    if (isControl && getShortcutKey(event) === "d") {
      event.preventDefault();
      duplicateLineOrSelection(this.textarea);
    } else if (event.key === "Tab" && !isControl) {
      event.preventDefault();
      insertIndent(this.textarea);
    }
  }
}
