// js/libs/markup_edit.js
// What the buttons of an editor do to a text with the signs of text_markup.js.

/** @typedef {{ text: string, start: number, end: number }} Edited a text and what is selected in it */
/** @typedef {"heading"|"bold"|"italic"|"struck"|"code"|"list"|"numbers"|"line"|"link"|"color"} MarkupKind */

const SIGNS = { bold: "**", italic: "*", struck: "~~", code: "`" };
const LINE_START = /^\s*(?:#{1,3}|[-*]|\d{1,4}[.)])\s+/;
const LINE_ACROSS = /^\s*(?:-{3,}|\*{3,})\s*$/;
const COLOR_START = /^\[color=#?\w+\]/i;
const COLOR_START_BEFORE = /\[color=#?\w+\]$/i;
const COLOR_END = "[/color]";
const SAMPLE = "text"; // stands where nothing was selected, the next letter replaces it

/** Puts "ins" instead of "length" letters at each place. isWide: what comes in at the ends of the selection belongs to it. */
function applyEdits(text, edits, start, end, isWide = false) {
  let result = "", at = 0;
  for (const { from, length, ins } of edits) {
    result += text.slice(at, from) + ins;
    at = from + length;
  }
  /** Where a place is now, isAfter: behind what comes in at the same place. */
  const move = (place, isAfter) => edits.reduce((moved, { from, length, ins }) => (
    from < place || (from === place && isAfter) ? moved + ins.length - Math.min(length, place - from) : moved
  ), place);
  const newStart = move(start, !isWide);
  return { text: result + text.slice(at), start: newStart, end: Math.max(newStart, move(end, isWide || start === end)) };
}

/** Pieces of the selection that can be formatted: one for each line, without its sign and the spaces around. */
function getPieces(text, start, end) {
  const pieces = [];
  let from = start;
  for (const line of text.slice(start, end).split("\n")) {
    const isWhole = from === 0 || text[from - 1] === "\n";
    const sign = isWhole ? LINE_START.exec(line)?.[0].length ?? 0 : 0;
    const content = line.slice(sign), a = from + sign + content.length - content.trimStart().length;
    if (content.trim() && !(isWhole && LINE_ACROSS.test(line))) pieces.push([a, a + content.trim().length]);
    from += line.length + 1;
  }
  return pieces;
}

const countStars = (text, pattern) => pattern.exec(text)?.[0].length ?? 0;

/** How long the signs of a kind are at the ends of these texts, null: there are none. "***" is both bold and italic. */
function getSigns(kind, opening, closing, isInside) {
  if (kind === "color") {
    const length = (isInside ? COLOR_START : COLOR_START_BEFORE).exec(opening)?.[0].length;
    const isClosed = isInside ? closing.endsWith(COLOR_END) : closing.startsWith(COLOR_END);
    return length && isClosed ? [length, COLOR_END.length] : null;
  }
  const sign = SIGNS[kind];
  if (sign[0] === "*") {
    const counts = [countStars(opening, isInside ? /^\*+/ : /\*+$/), countStars(closing, isInside ? /\*+$/ : /^\*+/)];
    return counts.every((count) => (kind === "bold" ? count >= 2 : count % 2)) ? [sign.length, sign.length] : null;
  }
  const isThere = isInside ? opening.startsWith(sign) && closing.endsWith(sign) : opening.endsWith(sign) && closing.startsWith(sign);
  return isThere ? [sign.length, sign.length] : null;
}

/** The signs that a piece already has, in it or around it. @returns {{ outer: number[], inner: number[] }|null} */
function findSigns(text, [a, b], kind) {
  const content = text.slice(a, b), inside = getSigns(kind, content, content, true);
  if (inside && content.length > inside[0] + inside[1]) {
    const inner = content.slice(inside[0], -inside[1]);
    const others = kind === "italic" ? inner.replaceAll("**", "") : inner;
    if (!others.includes(kind === "color" ? COLOR_END : SIGNS[kind])) return { outer: [a, b], inner: [a + inside[0], b - inside[1]] };
  }
  const around = getSigns(kind, text.slice(0, a), text.slice(b), false);
  return around && { outer: [a - around[0], b + around[1]], inner: [a, b] };
}

function editInline(text, start, end, kind, color) {
  const opening = kind === "color" ? `[color=${color}]` : SIGNS[kind], closing = kind === "color" ? COLOR_END : opening;
  const pieces = getPieces(text, start, end);
  if (!pieces.length) {
    const at = end + opening.length;
    return { text: text.slice(0, end) + opening + SAMPLE + closing + text.slice(end), start: at, end: at + SAMPLE.length };
  }
  if (kind === "code" && pieces.length > 1) {
    const [from, to] = getLines(text, start, end);
    return applyEdits(text, [{ from, length: 0, ins: "```\n" }, { from: to, length: 0, ins: "\n```" }], from, to);
  }
  const found = pieces.map((piece) => findSigns(text, piece, kind));
  const isOff = found.every((signs) => signs && (kind !== "color" || text.slice(signs.outer[0], signs.inner[0]).toLowerCase() === opening.toLowerCase()));
  const edits = pieces.flatMap(([a, b], i) => {
    const signs = found[i];
    if (!signs) return [{ from: a, length: 0, ins: opening }, { from: b, length: 0, ins: closing }];
    const { outer, inner } = signs;
    const first = { from: outer[0], length: inner[0] - outer[0], ins: isOff ? "" : opening };
    return [first, { from: inner[1], length: outer[1] - inner[1], ins: isOff ? "" : closing }];
  });
  const isWide = pieces.length > 1, side = isWide ? "outer" : "inner"; // of several lines all signs, so that the next click finds them
  return applyEdits(text, edits, found[0]?.[side][0] ?? pieces[0][0], found.at(-1)?.[side][1] ?? pieces.at(-1)[1], isWide);
}

/** From the start of the first selected line to the end of the last one. */
function getLines(text, start, end) {
  const last = end > start && text[end - 1] === "\n" ? end - 1 : end;
  const to = text.indexOf("\n", last);
  return [start ? text.lastIndexOf("\n", start - 1) + 1 : 0, to < 0 ? text.length : to];
}

const LINE_SIGNS = { heading: /^#{1,3}\s+/, list: /^\s*[-*]\s+/, numbers: /^\s*\d{1,4}[.)]\s+/ };

function editLines(text, start, end, kind) {
  const [first, to] = getLines(text, start, end);
  const lines = [];
  for (let from = first; from <= to;) {
    const next = text.indexOf("\n", from), lineEnd = next < 0 || next > to ? to : next;
    lines.push({ from, line: text.slice(from, lineEnd) });
    from = lineEnd + 1;
  }
  const used = lines.length > 1 ? lines.filter(({ line }) => line.trim()) : lines;
  const signs = used.map(({ line }) => LINE_SIGNS[kind].exec(line)?.[0]);
  let getSign = (i) => (kind === "numbers" ? `${i + 1}. ` : "- ");
  if (kind === "heading") {
    const level = (signs[0]?.trim().length ?? 0) + 1; // a smaller one each time, and then none
    getSign = () => (level > 3 ? "" : `${"#".repeat(level)} `);
  } else if (used.length && signs.every(Boolean)) {
    getSign = () => "";
  }
  const edits = used.map(({ from, line }, i) => ({ from, length: LINE_START.exec(line)?.[0].length ?? 0, ins: getSign(i) }));
  if (start === end) return applyEdits(text, edits, start, end);
  const edited = applyEdits(text, edits, first, to);
  return { ...edited, start: first };
}

function insertLine(text, end) {
  const [first, to] = getLines(text, end, end), ins = `${text.slice(first, to).trim() ? "\n" : ""}---\n`;
  const at = to + ins.length;
  return { text: text.slice(0, to) + ins + (text[to] === "\n" ? text.slice(to + 1) : text.slice(to)), start: at, end: at };
}

function insertLink(text, start, end) {
  const selected = text.slice(start, end).trim().replace(/\s*\n\s*/g, " ");
  const isAddress = /^https?:\/\/\S+$/i.test(selected);
  const label = isAddress ? SAMPLE : selected || SAMPLE, address = isAddress ? selected : "https://";
  const at = isAddress ? start + 1 : start + label.length + 3; // what is still to be written gets selected
  return { text: `${text.slice(0, start)}[${label}](${address})${text.slice(end)}`, start: at, end: at + (isAddress ? label : address).length };
}

/**
 * Formats what is selected, or takes the formatting away if it is already there. Without a selection a sample comes in.
 * @param {Edited} edited
 * @param {MarkupKind} kind
 * @param {string} [color] a name or "#rrggbb"
 * @returns {Edited}
 */
export function editMarkup({ text, start, end }, kind, color = "red") {
  if (kind === "line") return insertLine(text, end);
  if (kind === "link") return insertLink(text, start, end);
  return kind in LINE_SIGNS ? editLines(text, start, end, kind) : editInline(text, start, end, kind, color);
}
