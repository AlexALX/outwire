// Highlights JavaScript, for the sources of unit tests. Its colors are in editor.css.
import { span } from "../editor/expression2/syntax_e2.js";

const KEYWORDS = new Set([
  "await", "break", "case", "catch", "class", "const", "continue", "debugger", "default", "delete", "do", "else",
  "export", "extends", "finally", "for", "function", "if", "import", "in", "instanceof", "let", "new", "return",
  "switch", "throw", "try", "typeof", "var", "void", "while", "with", "yield"
]);

// Words that are only keywords in front of something, and names everywhere else
const CONTEXT_KEYWORDS = {
  as: /\s+[\w$]/y,
  async: /\s*(?:function\b|\(|[\w$]+\s*=>|[\w$#*]+\s*\()/y,
  from: /\s*["']/y,
  get: /\s+[\w$#["']+\s*[\](]/y,
  of: /\s+[^\s=,;)]/y,
  set: /\s+[\w$#["']+\s*[\](]/y,
  static: /\s+[\w$#{[*]/y
};

const CONSTANTS = new Set(["true", "false", "null", "undefined", "NaN", "Infinity", "this", "super"]);

const SPACE = /\s+/y;
const COMMENT = /\/\/.*|\/\*[^]*?(?:\*\/|$)/y;
const STRING = /"(?:\\[^]|[^"\\\n])*"?|'(?:\\[^]|[^'\\\n])*'?/y;
const TEMPLATE_TEXT = /(?:\\[^]|\$(?!\{)|[^\\`$])*`?/y;
const NUMBER = /(?:0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?\d+)?)n?/y;
const REGEX = /\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/[a-z]*/y;
const NAME = /#?[\p{ID_Start}$_][\p{ID_Continue}$]*/uy;
const CALL = /\s*\(/y;
const COLON = /\s*:/y;
const OPERATOR = /\.{3}|\?\.|[^]/y;

const VALUE = ")"; // stands for every token that is a value: a "/" after it divides

/** HTML of the code. A token can go over several lines, unlike in highlightE2(). */
export function highlightJs(source) {
  const code = source.replace(/\r\n?/g, "\n");
  const templates = []; // for each open "${" the number of "{" that are open in it
  let html = "";
  let pos = 0;
  let before = ""; // the last token that is no space and no comment

  const match = (pattern, from = pos) => {
    pattern.lastIndex = from;
    return pattern.exec(code)?.[0] ?? "";
  };
  const add = (color, text) => {
    html += span(color, text);
    pos += text.length;
  };

  /** Text of a template up to its end or to the next "${". */
  const addTemplateText = (start) => {
    add("string", start + match(TEMPLATE_TEXT, pos + start.length));
    if (code.startsWith("${", pos)) {
      add("operator", "${");
      templates.push(0);
      before = "{";
    } else {
      before = VALUE;
    }
  };

  const getNameColor = (name) => {
    const end = pos + name.length;
    const isCall = Boolean(match(CALL, end));
    if (before === "." || before === "?.") return isCall ? "function" : "variable";
    if ((before === "{" || before === ",") && name !== "default" && match(COLON, end)) return "variable"; // { key: value }
    if (KEYWORDS.has(name) || (Object.hasOwn(CONTEXT_KEYWORDS, name) && match(CONTEXT_KEYWORDS[name], end))) return "keyword";
    if (CONSTANTS.has(name) || (before !== "new" && /^[A-Z][A-Z\d_]+$/.test(name))) return "constant"; // new URL()
    if (/^[A-Z]/.test(name)) return "typename";
    return isCall ? "function" : "variable";
  };

  while (pos < code.length) {
    const space = match(SPACE);
    html += space;
    pos += space.length;
    if (pos >= code.length) break;

    const char = code[pos];
    const comment = match(COMMENT);
    if (comment) {
      add("comment", comment);
      continue;
    }
    if (char === "`") {
      addTemplateText("`");
      continue;
    }
    if (char === "}" && templates.at(-1) === 0) {
      templates.pop();
      add("operator", "}");
      addTemplateText("");
      continue;
    }

    const name = match(NAME);
    if (name) {
      const color = getNameColor(name);
      add(color, name);
      before = color === "keyword" ? name : VALUE;
      continue;
    }

    const string = match(STRING);
    const number = match(NUMBER);
    const regex = /[)\]}]$/.test(before) ? "" : match(REGEX);
    if (string || number || regex) {
      add(string ? "string" : number ? "number" : "regex", string || number || regex);
      before = VALUE;
      continue;
    }

    if (templates.length && (char === "{" || char === "}")) templates[templates.length - 1] += char === "{" ? 1 : -1;
    before = match(OPERATOR);
    add("operator", before);
  }
  return html;
}
