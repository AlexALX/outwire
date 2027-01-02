// js/ui/editor/starfall/limit_warnings.js
// Warnings for a chip that works, but not as in the game: which functions and hooks of its codes do nothing or fail here, see scripts/starfall_limits.mjs.
// Lua cannot say it by itself, so this only looks at the codes: a method counts if the type of its value can be seen, or if it is the same for all types.

import { readNames } from "./completion.js";
import { getCandidates, readDirectives } from "./include_files.js";
import { findSelf, findUserFunctions, findValueType, isNameStart, maskTexts, matchAfter, readLastValue, replaceSelf } from "./lua_context.js";
import { formatOwner, loadStarfallReference } from "./starfall_reference.js";

const USE = /(?:([A-Za-z_]\w*)\s*\.\s*)?([A-Za-z_]\w*)|:\s*([A-Za-z_]\w*)(?=\s*[("'{])/g;
const HOOK = /hook\s*\.\s*add\s*\(\s*(["'])( *)\1/g;
const ONLY_GAME = { function: "Only the game has it, a chip gets an error for it here.", event: "Never comes here: only the game has it." };

const getProblem = ({ limit, isHere, kind }) => limit || (isHere ? "" : ONLY_GAME[kind] ?? "Only the game has it.");

/** Files that are no codes. @param {Record<string, string>} files */
function findData(files) {
  const data = new Set();
  for (const [path, code] of Object.entries(files)) {
    try {
      for (const include of readDirectives(code).data) for (const place of getCandidates(include, path)) data.add(place);
    } catch {
      // the chip says what is wrong with them
    }
  }
  return data;
}

/** @returns {{ entry: import("./starfall_reference.js").StarfallEntry, at: number }[]} what a code uses that is not as in the game */
function findUses(code, reference, includes, userNames) {
  const text = maskTexts(code), found = [];
  let names = null; // reading them takes a while, and most codes do not need it
  const getNames = () => (names ??= readNames(code, code.length, reference, includes));
  const isReplaced = (name) => getNames().variables.has(name) && !new RegExp(`\\blocal\\s+${name}\\s*=\\s*${name}\\b`).test(text);

  const findMethod = (name, at) => {
    const all = reference.methods.filter((entry) => entry.name === name);
    if (!all.some(getProblem)) return null;
    const { own, known } = getNames(), owner = replaceSelf(readLastValue(text.slice(0, at)), findSelf(own, at)), type = findValueType(owner, known);
    if (type === "table" || (!type && userNames.has(name))) return null;
    const entry = type && reference.getMethods(type).find((item) => item.name === name);
    if (entry) return entry;
    const fitting = type ? all.filter(({ self }) => reference.getTypes(self).includes(type)) : all; // an entity can be a player
    return fitting.length && fitting.every(getProblem) ? fitting[0] : null;
  };

  for (const { index, 1: library = "", 2: name, 3: method } of matchAfter(text, USE, (before, { 3: method }) => (method ? before !== ":" : isNameStart(before)))) {
    if (method) {
      const entry = findMethod(method, index);
      if (entry) found.push({ entry, at: index + 1 });
      continue;
    }
    const entry = reference.findMember(library, name);
    if (entry && getProblem(entry) && !isReplaced(library || name) && (library || !/^\s*=(?!=)/.test(text.slice(index + name.length)))) found.push({ entry, at: index });
  }
  for (const { 0: call, 2: spaces, index } of matchAfter(text, HOOK, isNameStart)) {
    const at = index + call.length - 1 - spaces.length, name = code.slice(at, at + spaces.length);
    const entry = reference.hooks.find((item) => item.name.toLowerCase() === name.toLowerCase()); // the original does not look at the case
    if (entry) found.push({ entry, at });
  }
  return found.filter(({ entry }) => getProblem(entry));
}

/**
 * @param {Record<string, string>} files all codes of a chip by their paths
 * @param {string} mainFile
 * @param {import("./starfall_reference.js").StarfallReference} reference
 * @returns {{ text: string, place: { file: string, line: number, column: number } }[]} each function once for a file, at its first place, file: "" for the main one
 */
export function findLimitWarnings(files, mainFile, reference) {
  const data = findData(files), paths = Object.keys(files).filter((path) => !data.has(path) && path !== mainFile).sort();
  const userNames = new Set([mainFile, ...paths].flatMap((path) => findUserFunctions(maskTexts(files[path] ?? "")).map(({ name }) => name)));
  return [mainFile, ...paths].flatMap((path) => {
    const code = files[path] ?? "", others = Object.fromEntries(Object.entries(files).filter(([name]) => name !== path && !data.has(name)));
    const uses = new Map();
    for (const { entry, at } of findUses(code, reference, others, userNames).sort((a, b) => a.at - b.at)) {
      const use = uses.get(entry);
      if (use) use.count += 1;
      else uses.set(entry, { at, count: 1 });
    }
    return Array.from(uses, ([entry, { at, count }]) => {
      const before = code.slice(0, at).split("\n"), line = before.length, column = before.at(-1).length + 1, isMain = path === mainFile;
      const name = entry.kind === "event" ? `hook "${entry.name}"` : `${formatOwner(entry)}${entry.name}${entry.kind === "function" ? "()" : ""}`;
      const where = `${isMain ? "" : `${path}: `}Line ${line}, Col ${column}`;
      return { text: `${where}: ${name}${count > 1 ? `, ${count} times` : ""}: ${getProblem(entry)}`, place: { file: isMain ? "" : path, line, column } };
    });
  });
}

/** The same with the descriptions of the functions, which are loaded for it. Without them there are no warnings, a chip runs all the same. */
export async function readLimitWarnings(files, mainFile) {
  try {
    return findLimitWarnings(files, mainFile, await loadStarfallReference());
  } catch (err) {
    console.warn("No warnings for the chip:", err);
    return [];
  }
}
