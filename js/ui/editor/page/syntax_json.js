// js/ui/editor/page/syntax_json.js
// Highlights JSON, for the variables, the tokens and the AST of a chip. Its colors are in editor_page.css.

import { escapeHtml } from "../../common/escape_html.js";
import { span } from "../expression2/syntax_e2.js";

// Strings with a colon behind them are keys. Brackets and commas have the color of the text itself
const TOKENS = /("[^"\\\n]*(?:\\.[^"\\\n]*)*"?)(?=(\s*:)?)|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(true|false|null)\b/g;

/** HTML of a text. It can be a part of JSON that starts and ends between two lines. */
export function highlightJson(text) {
  let html = "";
  let pos = 0;
  for (const match of text.matchAll(TOKENS)) {
    const [token, string, colon, number] = match;
    html += escapeHtml(text.slice(pos, match.index));
    html += span(string ? (colon ? "key" : "string") : number ? "number" : "constant", token);
    pos = match.index + token.length;
  }
  return html + escapeHtml(text.slice(pos));
}
