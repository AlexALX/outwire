// The buttons of the editor for messages: "<" and ">" are the ends of the selection, "|" is a cursor.
import test from "node:test";
import assert from "node:assert/strict";

import { editMarkup } from "../../js/libs/markup_edit.js";

function edit(marked, kind, color) {
  const start = marked.search(/[<|]/), text = marked.replace(/[<>|]/g, "");
  const end = marked.includes(">") ? marked.indexOf(">") - 1 : start;
  const { text: now, start: a, end: b } = editMarkup({ text, start, end }, kind, color);
  return a === b ? `${now.slice(0, a)}|${now.slice(a)}` : `${now.slice(0, a)}<${now.slice(a, b)}>${now.slice(b)}`;
}
const check = (kind, cases, color) => {
  for (const [from, to] of cases) assert.equal(edit(from, kind, color), to, `${kind}: ${from}`);
};

test("signs come around the selection and go away again", () => {
  check("bold", [["a <b> c", "a **<b>** c"], ["a **<b>** c", "a <b> c"], ["a <**b**> c", "a <b> c"], ["a|", "a**<text>**"], ["a< b >c", "a **<b>** c"]]);
  check("bold", [["*<a>*", "***<a>***"], ["***<a>***", "*<a>*"], ["<**a** b **c**>", "**<**a** b **c**>**"]]);
  check("italic", [["**<a>**", "***<a>***"], ["***<a>***", "**<a>**"], ["*<a>*", "<a>"], ["<*a **b** c*>", "<a **b** c>"]]);
  check("struck", [["<a>", "~~<a>~~"], ["~~<a>~~", "<a>"]]);
  check("code", [["<a>", "`<a>`"], ["`<a>`", "<a>"], ["x\n<a\nb>\ny", "x\n```\n<a\nb>\n```\ny"]]);
});

test("each line gets its own signs, behind those of the line", () => {
  check("bold", [["<- a\n\n- b>", "- <**a**\n\n- **b**>"], ["- <**a**\n\n- **b**>", "- <a\n\n- b>"], ["<# a>", "# **<a>**"], ["<a\n---\nb>", "<**a**\n---\n**b**>"]]);
});

test("colors come, change and go", () => {
  check("color", [["<a>", "[color=red]<a>[/color]"], ["[color=red]<a>[/color]", "<a>"], ["[color=blue]<a>[/color]", "[color=red]<a>[/color]"],
    ["<[color=#112233]a[/color]>", "[color=red]<a>[/color]"], ["|", "[color=red]<text>[/color]"]]);
  check("color", [["<a>", "[color=#ff8800]<a>[/color]"]], "#ff8800");
});

test("lines become headings and lists", () => {
  check("heading", [["a|b", "# a|b"], ["# a|b", "## a|b"], ["## a|b", "### a|b"], ["### a|b", "a|b"], ["|", "# |"], ["- a|", "# a|"]]);
  check("list", [["x\n<a\n\nb>\ny", "x\n<- a\n\n- b>\ny"], ["<- a\n- b>", "<a\nb>"], ["1. a|", "- a|"], ["<a\n>b", "<- a>\nb"]]);
  check("numbers", [["<a\n- b\nc>", "<1. a\n2. b\n3. c>"], ["1. |a", "|a"]]);
});

test("lines and links come in", () => {
  check("line", [["a|b\nc", "ab\n---\n|c"], ["|", "---\n|"], ["a\n|\nb", "a\n---\n|b"]]);
  check("link", [["see <the site>.", "see [the site](<https:// >).".replace(" >", ">")], ["|", "[text](<https://>)"], ["<https://a.b/c>", "[<text>](https://a.b/c)"]]);
});
