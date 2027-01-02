// js/ui/editor/starfall/syntax_starfall.js
// Colors of Starfall code as in the editor of StarfallEx: this is EDITOR:SyntaxColorLine() of starfall/editor/syntaxmodes/starfall.lua, which goes
// through a code line by line, with the same rules in the same order. Its theme is in css/starfall/starfall_editor.css.

import { escapeHtml } from "../../common/escape_html.js";
import { DIRECTIVES, ENVIRONMENT, LIBRARIES, METHODS } from "./starfall_names.js";

const ANYWHERE = new Set(["function", "if", "elseif", "while", "for", "repeat", "until", "and", "or", "not", "_G", "self"]);
/** What a word is if it is not before a "(", or if it is in ANYWHERE. */
const WORDS = new Map([
  ...["function", "local"].map((word) => [word, "storage-type"]),
  ..."if elseif while for repeat until and or not do goto else break continue then end in return".split(" ").map((word) => [word, "keyword"]),
  ..."nil true false _G self".split(" ").map((word) => [word, "constant"])
]);

// A color that is written as numbers has that color behind it
const NUMBER = "0?[xb]?[\\da-fA-F]+", COMMA = "\\s*,\\s*";
const COLOR_CALL = new RegExp(`(Color\\s*)(\\(\\s*)(${NUMBER})(${COMMA})(${NUMBER})(${COMMA})(${NUMBER})(?:(${COMMA})(${NUMBER}))?(\\s*\\))`, "y");
const SET_COLOR_CALL = new RegExp(`(setRGBA\\s*)(\\(\\s*)(${NUMBER})(${COMMA})(${NUMBER})(${COMMA})(${NUMBER})(${COMMA})(${NUMBER})(\\s*\\))`, "y");

/** The rest of a string or of a comment that goes over several lines: it ends with "ending", but not after a "\". */
function readUntil(line, ending) {
  const from = line.at;
  while (line.at < line.text.length) {
    if (line.text.startsWith(ending, line.at)) {
      line.at += ending.length;
      return { text: line.text.slice(from, line.at), isClosed: true };
    }
    line.at += line.text[line.at] === "\\" ? 2 : 1;
  }
  line.at = line.text.length;
  return { text: line.text.slice(from), isClosed: false };
}

/** One line, and what is drawn of it. */
class Line {
  at = 0;
  #html = "";
  #kind = ""; // of the texts that come next to each other
  #pending = "";

  constructor(text) {
    this.text = text;
  }

  get isAtEnd() {
    return this.at >= this.text.length;
  }

  /** What comes next, if it looks like this. @param {RegExp} pattern with the flag "y" @returns {RegExpExecArray|null} */
  match(pattern) {
    if (this.isAtEnd) return null;
    pattern.lastIndex = this.at;
    const found = pattern.exec(this.text);
    if (found) this.at = pattern.lastIndex;
    return found;
  }

  read(pattern) {
    return this.match(pattern)?.[0] ?? "";
  }

  /** @param {string} kind "": only a text */
  add(kind, text) {
    if (!text) return;
    if (kind !== this.#kind) this.#flush();
    this.#kind = kind;
    this.#pending += text;
  }

  /** The numbers of a color. In the game it is transparent if one of them is none. */
  addColor([, name, open, r, comma1, g, comma2, b, comma3 = "", a = "", close]) {
    this.#flush();
    const numbers = [r, g, b, a || "255"].map(Number), isColor = numbers.every(Number.isFinite);
    const [red, green, blue, alpha] = numbers.map((value) => Math.min(value, 255));
    const style = isColor ? ` style="background: rgb(${red} ${green} ${blue} / ${Math.round(alpha / 2.55)}%)"` : "";
    const draw = (kind, text) => (text ? `<span class="sf-${kind}"${style}>${escapeHtml(text)}</span>` : "");
    const drawNumber = (text) => draw(Number.isFinite(Number(text)) ? "number" : "notfound", text);
    this.#html += [
      draw("function", name), draw("bracket", open), drawNumber(r), draw("notfound", comma1), drawNumber(g), draw("notfound", comma2), drawNumber(b),
      draw("notfound", comma3), drawNumber(a), draw("bracket", close)
    ].join("");
  }

  #flush() {
    if (this.#pending) this.#html += this.#kind ? `<span class="sf-${this.#kind}">${escapeHtml(this.#pending)}</span>` : escapeHtml(this.#pending);
    this.#pending = "";
  }

  get html() {
    this.#flush();
    return this.#html;
  }
}

/** The name and the brackets after "function" at the start of a line. */
function drawFunction(line, closing, closingKind) {
  const [, spaces = "", name = ""] = line.match(/(\s*)([a-zA-Z]\w*)/y) ?? [];
  line.add("", spaces);
  line.add("userfunction", name);
  line.add("bracket", line.read(/\(/y));
  line.add(closingKind, line.read(closing));
}

function drawWord(line, word) {
  const known = WORDS.get(word), isCalled = line.text[line.at] === "(";
  if (known && (!isCalled || ANYWHERE.has(word))) return line.add(known, word);
  const own = ENVIRONMENT.get(word);
  if (own) return line.add(own === "constant" ? "constant" : /^\s*[({'"]/.test(line.text.slice(line.at)) ? "function" : "notfound", word);
  const library = LIBRARIES.get(word);
  if (!library) return line.add("identifier", word);
  line.add("library", word);
  const dot = line.read(/\./y);
  if (!dot) return;
  line.add("operator", dot);
  const color = word === "render" ? line.match(SET_COLOR_CALL) : null;
  if (color) return line.addColor(color);
  const member = line.read(/[a-zA-Z]\w*/y);
  line.add(library.get(member) ?? "identifier", member);
}

/** A comment of one line: everything from a directive on has its color. */
function drawComment(line, start) {
  line.add("comment", start + line.read(/[^@]*/y));
  const word = line.read(/\S*/y);
  line.add(DIRECTIVES.has(word.slice(1)) ? "directive" : "comment", word + line.read(/.*/y));
}

const WORD_TOKENS = [[/0[xb][a-fA-F\d]+/y, "number"], [/::[^:]*::/y, "string"], [/\d[\d.e]*/y, "number"]];
const OTHER_TOKENS = [[/[><!~]=/y, "operator"], [/\.\.\./y, "constant"], [/[-+/*^%#=.><]/y, "operator"], [/[{}[\]()]/y, "bracket"]];

/** @returns {{ kind: string, ending: string }|null} what goes on in the next line */
function drawToken(line) {
  const color = line.match(COLOR_CALL);
  if (color) return void line.addColor(color);
  for (const [pattern, kind] of WORD_TOKENS) {
    const text = line.read(pattern);
    if (text) return void line.add(kind, text);
  }
  const [, colon, method] = line.match(/(:)([a-zA-Z]\w*)/y) ?? [];
  if (method) {
    line.add("operator", colon);
    return void line.add(METHODS.has(method) ? "method" : "identifier", method);
  }
  const word = line.read(/[a-zA-Z_]\w*/y);
  if (word) return void drawWord(line, word);

  const block = line.match(/(--)?\[(=*)\[|\/\*/y);
  if (block) {
    const [start, dashes, equals] = block, isC = start === "/*", kind = isC || dashes ? "comment" : "string", ending = isC ? "*/" : `]${equals}]`;
    const { text, isClosed } = readUntil(line, ending);
    line.add(kind, start + text);
    return isClosed ? null : { kind, ending };
  }
  const quote = line.read(/["']/y);
  if (quote) return void line.add("string", quote + readUntil(line, quote).text);
  const comment = line.read(/--/y);
  if (comment) return void drawComment(line, comment);
  const slashes = line.read(/\/\/.*/y);
  if (slashes) return void line.add("comment", slashes);
  for (const [pattern, kind] of OTHER_TOKENS) {
    const text = line.read(pattern);
    if (text) return void line.add(kind, text);
  }
  line.add("notfound", line.read(/[^]/yu));
}

/** HTML of a code. @param {string} source @returns {string} as many lines as the code has, each with its own elements */
export function highlightStarfall(source) {
  let open = null; // a string or a comment that the line before has not ended
  return String(source ?? "").replace(/\r\n?/g, "\n").split("\n").map((text) => {
    const line = new Line(text);
    if (open) {
      const { kind, ending } = open;
      // Only strings know "\" here
      const end = text.indexOf(ending), rest = kind === "string" ? readUntil(line, ending) : { text: end < 0 ? text : text.slice(0, end + ending.length), isClosed: end >= 0 };
      line.at = rest.text.length;
      line.add(kind, rest.text);
      if (rest.isClosed) open = null;
    }
    line.add("", line.read(/ */y));
    const start = line.read(/function/y);
    if (start) {
      line.add("storage-type", start);
      line.add("", line.read(/ */y));
      drawFunction(line, /\) */y, "notfound");
    }
    line.add("", line.read(/ */y));
    const [, local, spaces, word, after] = line.match(/(local)(\s*)(function)(\s+)/y) ?? [];
    if (local) {
      line.add("keyword", local);
      line.add("", spaces);
      line.add("storage-type", word);
      line.add("", after);
      drawFunction(line, /\)/y, "bracket");
    }
    while (!line.isAtEnd) {
      line.add("", line.read(/\s+/y));
      if (!line.isAtEnd) open = drawToken(line) ?? null;
    }
    return line.html;
  }).join("\n");
}
