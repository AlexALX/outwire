// js/libs/text_markup.js
// Texts with a bit of formatting, a small part of Markdown, for texts that somebody else may have written. The result is no HTML but a
// tree with the few elements below: whoever shows it makes elements of it and puts texts in as texts, so nothing in it can run.

import { normalizeHexColor } from "./hex_color.js";

/**
 * @typedef {object} MarkupNode
 * @property {"p"|"h3"|"h4"|"h5"|"ul"|"ol"|"li"|"pre"|"hr"|"br"|"span"|"strong"|"em"|"del"|"code"|"a"} tag
 * @property {string} [text]
 * @property {MarkupNode[]} [children]
 * @property {Record<string, string>} [attrs] of links, and the style of a "span" with a color
 */

const HEADINGS = ["h3", "h4", "h5"]; // the text is inside of a page that has bigger ones
const MAX_DEPTH = 6;
const MAX_LINK = 2000;
const PAIRS = [["**", "strong"], ["~~", "del"], ["*", "em"]]; // the longer ones first
const LINK = /\[([^[\]\n]{1,300})\]\(([^()\s]{1,2000})\)/y;
const ADDRESS = /https?:\/\/[^\s<>"'`*[\]()]+/y;
const AFTER_ADDRESS = /[.,;:!?]+$/;
const COLOR = /\[color=(#?\w{1,20})\]/iy;
const COLOR_TAGS = /\\\[|\[(\/?)color(?:=#?\w{1,20})?\]/gi;

/** Names of colors that can be read on the dark page. */
export const TEXT_COLORS = {
  red: "#f06060", orange: "#f0a050", yellow: "#e6cf5c", green: "#4ac274", cyan: "#50d0d0",
  blue: "#5a9cf0", purple: "#a08cf0", pink: "#e07ab8", gray: "#9a9a9a", white: "#ffffff"
};

/** Only names and numbers of colors get into a style. @returns {string} "#rrggbb", "": it is none */
function readColor(text) {
  const name = text.toLowerCase();
  if (Object.hasOwn(TEXT_COLORS, name)) return TEXT_COLORS[name];
  return normalizeHexColor(/^#\w{3}$/.test(name) ? name.replace(/\w/g, "$&$&") : name);
}

/** The "[/color]" of a color whose text starts here, others can be inside. @returns {RegExpExecArray|null} */
function findColorEnd(text, start) {
  let depth = 1;
  COLOR_TAGS.lastIndex = start;
  for (let tag = COLOR_TAGS.exec(text); tag; tag = COLOR_TAGS.exec(text)) {
    if (tag[0] === "\\[") continue; // it is a letter
    depth += tag[1] ? -1 : 1;
    if (!depth) return tag;
  }
  return null;
}

/** Only web pages: a link may not run a script or open a file. @returns {string|null} */
function readAddress(text) {
  if (text.length > MAX_LINK || !URL.canParse(text)) return null;
  const { protocol, href } = new URL(text);
  return protocol === "https:" || protocol === "http:" ? href : null;
}

/** The hint says where it really goes, whatever its text is. @returns {MarkupNode} */
const createLink = (text, href) => ({
  tag: "a", text, attrs: { href, target: "_blank", rel: "noopener noreferrer nofollow", "data-hint": href }
});

const matchAt = (pattern, text, at) => {
  pattern.lastIndex = at;
  return pattern.exec(text);
};

/** Where a mark ends that begins at this place, -1: nowhere. There is no space inside of it at its ends. */
function findEnd(text, mark, start) {
  if (/^\s|^$/.test(text.slice(start, start + 1))) return -1;
  for (let at = text.indexOf(mark, start + 1); at >= 0; at = text.indexOf(mark, at + 1)) {
    if (!/\s/.test(text[at - 1])) return at;
  }
  return -1;
}

/** @returns {MarkupNode[]} */
function parseInline(text, depth = 0) {
  const nodes = [];
  const unclosed = new Set(); // marks without an end behind them, so nobody has to look for it again
  let plain = "";
  const flush = () => {
    plain.split("\n").forEach((line, i) => {
      if (i) nodes.push({ tag: "br" });
      if (line) nodes.push({ tag: "span", text: line });
    });
    plain = "";
  };
  const add = (node) => {
    flush();
    nodes.push(node);
  };

  /** @returns {number} where the text goes on, 0: nothing begins here */
  const readMark = (at) => {
    if (text[at] === "`") {
      const end = unclosed.has("`") ? -1 : text.indexOf("`", at + 1);
      if (end < 0) unclosed.add("`");
      if (end <= at + 1) return 0;
      add({ tag: "code", text: text.slice(at + 1, end) });
      return end + 1;
    }
    const link = text[at] === "[" && matchAt(LINK, text, at);
    if (link) {
      const href = readAddress(link[2]);
      if (!href) return 0;
      add(createLink(link[1], href));
      return at + link[0].length;
    }
    const opening = depth < MAX_DEPTH && text[at] === "[" && matchAt(COLOR, text, at);
    if (opening) {
      const color = readColor(opening[1]), start = at + opening[0].length, end = color && findColorEnd(text, start);
      if (!end) return 0;
      add({ tag: "span", attrs: { style: `color: ${color}` }, children: parseInline(text.slice(start, end.index), depth + 1) });
      return end.index + end[0].length;
    }
    if (text[at] === "h" && !/\w/.test(text[at - 1] ?? "")) {
      const address = matchAt(ADDRESS, text, at)?.[0].replace(AFTER_ADDRESS, "");
      const href = address && readAddress(address);
      if (!href) return 0;
      add(createLink(address, href));
      return at + address.length;
    }
    const [mark, tag] = PAIRS.find(([sign]) => text.startsWith(sign, at)) ?? [];
    if (!mark || depth >= MAX_DEPTH || unclosed.has(mark)) return 0;
    const start = at + mark.length, end = findEnd(text, mark, start);
    if (end < 0) {
      if (/\S/.test(text[start] ?? "")) unclosed.add(mark);
      return 0;
    }
    add({ tag, children: parseInline(text.slice(start, end), depth + 1) });
    return end + mark.length;
  };

  for (let at = 0; at < text.length;) {
    if (text[at] === "\\" && /[\\`*~[\]#-]/.test(text[at + 1] ?? "")) {
      plain += text[at + 1];
      at += 2;
      continue;
    }
    const next = readMark(at);
    if (!next) plain += text[at];
    at = next || at + 1;
  }
  flush();
  return nodes;
}

const LIST_ITEMS = [["ul", /^\s{0,8}[-*]\s+(\S.*)$/], ["ol", /^\s{0,8}\d{1,4}[.)]\s+(\S.*)$/]];

/** What a line is on its own, null: a part of a paragraph. */
function readLine(line) {
  if (/^\s*$/.test(line)) return { type: "empty" };
  if (/^```/.test(line)) return { type: "code" };
  if (/^\s*(?:-{3,}|\*{3,})\s*$/.test(line)) return { type: "line" };
  const heading = /^(#{1,3})\s+(\S.*)$/.exec(line);
  if (heading) return { type: "heading", tag: HEADINGS[heading[1].length - 1], text: heading[2].trimEnd() };
  for (const [tag, pattern] of LIST_ITEMS) {
    const item = pattern.exec(line);
    if (item) return { type: "item", tag, text: item[1].trimEnd() };
  }
  return null;
}

/**
 * Reads "# Title" (up to three signs), "**bold**", "*italic*", "~~struck~~", "`code`", "- item", "1. item", "---", "[text](https://...)",
 * "[color=red]text[/color]" (a name of TEXT_COLORS, "#rgb" or "#rrggbb"), addresses of web pages, and code between lines with "```". Every other line stays a line. A sign after "\" is only a sign.
 * @param {string} source
 * @returns {MarkupNode[]}
 */
export function parseMarkup(source) {
  const lines = String(source ?? "").replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let paragraph = [];
  const endParagraph = () => {
    if (paragraph.length) blocks.push({ tag: "p", children: parseInline(paragraph.join("\n")) });
    paragraph = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const found = readLine(lines[i]);
    if (!found) {
      paragraph.push(lines[i].trim());
      continue;
    }
    endParagraph();
    const { type, tag, text } = found;
    if (type === "line") blocks.push({ tag: "hr" });
    if (type === "heading") blocks.push({ tag, children: parseInline(text) });
    if (type === "item") {
      const last = blocks.at(-1), isNext = last?.tag === tag && readLine(lines[i - 1])?.type === "item";
      if (!isNext) blocks.push({ tag, children: [] });
      blocks.at(-1).children.push({ tag: "li", children: parseInline(text) });
    }
    if (type === "code") {
      const start = i + 1;
      do i += 1; while (i < lines.length && !/^```/.test(lines[i]));
      blocks.push({ tag: "pre", text: lines.slice(start, i).join("\n") });
    }
  }
  endParagraph();
  return blocks;
}

/** @param {MarkupNode} node @returns {string} */
function getNodeText({ tag, text, children = [], attrs }) {
  if (tag === "br") return "\n";
  if (tag === "hr") return "---";
  if (tag === "ul" || tag === "ol") return children.map((item, i) => `${tag === "ul" ? "-" : `${i + 1}.`} ${getNodeText(item)}`).join("\n");
  // An address that is written out is its own text
  if (tag === "a" && !/^https?:/.test(text)) return `${text} (${attrs.href})`;
  return text ?? children.map(getNodeText).join("");
}

/** The same text without its formatting, for where only letters can be shown. @param {string} source see parseMarkup() */
export const toPlainText = (source) => parseMarkup(source).map(getNodeText).join("\n\n");
