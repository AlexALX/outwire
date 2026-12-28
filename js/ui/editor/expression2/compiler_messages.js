// js/ui/editor/expression2/compiler_messages.js
// Errors and warnings of the compiler as texts, and which place in a code they are about.

const THROUGH_INCLUDE = /^\[Compiler Error\] .+?: include '.+?' -> (?=\[Compiler Error\])/; // the place in the included file follows
// Each has the file, the line and the column. Without a file it is the code itself
const PLACES = [
  /^\((.+?)\) \[\w+ Error\] Line (\d+), Col (\d+)/,
  /^\[\w+ Error\] ()Line (\d+), Col (\d+)/,
  /^\[(?:Compiler|Preprocessor) Error\] (.+?):(\d+)(?::(\d+))?: /,
  /^\[E2 Error\] \((?:(.+?):)?(\d+):(\d+)\) /
];

/** An error without what everybody knows: that it is one, and through which file it came. */
export const shortenError = (text) => text.replace(THROUGH_INCLUDE, "").replace(/^\[\w+ Error\] /, "");

/**
 * Where an error is.
 * @param {string} text of the error
 * @returns {{ file: string, line: number, column: number }|null} file: as the compiler calls it, "": the code itself. null: it does not say it
 */
export function findErrorPlace(text) {
  const own = text.replace(THROUGH_INCLUDE, "");
  const [, file = "", line, column = 1] = PLACES.map((place) => place.exec(own)).find(Boolean) ?? [];
  return line === undefined ? null : { file, line: Number(line), column: Number(column) };
}

/**
 * The warnings of a program about the code itself. Those of included files say little, as the main file can set their variables, so they
 * are only counted, and what the main code says about their variables is left out.
 * @param {{ message: string, trace?: { file?: string, startLine: number, startCol: number }|null }[]} warnings those of a Program
 * @returns {Array<{ text: string, place: ReturnType<typeof findErrorPlace> }>}
 */
export function listWarnings(warnings) {
  return warnings.filter(({ trace }) => !trace?.file).map(({ message, trace }) => (trace ? {
    text: `Line ${trace.startLine}, Col ${trace.startCol}: ${message}`,
    place: { file: "", line: trace.startLine, column: trace.startCol }
  } : { text: message, place: null }));
}

export function formatMappedError(err, lineMap) {
  const msg = err?.message || String(err);
  const match = msg.match(/Line (\d+),\s*Col (\d+)/i);
  if (msg.startsWith("(")) return msg; // the line of an include file, which it names
  if (!match || !Array.isArray(lineMap) || lineMap.length === 0) {
    return msg;
  }
  const idx = Number(match[1]) - 1;
  const entry = lineMap[idx];
  if (!entry) return msg;
  return `${msg} (${entry.file}:${entry.line})`;
}
