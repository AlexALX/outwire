// js/ui/editor/expression2/signatures.js
// Which function is called at the cursor, with which arguments, and which one of them is written now, for the hint above the line.

import {
  createReturnTypes, findIncludedFunctions, findTextAtEnd, findUserFunctions, findValueType, findVariables, hideTexts, maskTexts
} from "./code_context.js";
import { KEYWORDS } from "./keywords.js";

const WRONG = 10; // how bad an argument of another type is
const MAX_BEFORE = 200; // letters before a bracket that are looked at

/**
 * The call whose brackets are around a place.
 * @param {string} code
 * @param {number} position of the cursor
 * @returns {{ name: string, nameStart: number, start: number, owner: string|null, args: string[] }|null} start: of the bracket, owner: the text
 *   before the ":" of a method, args: those that are written already, before the one with the cursor
 */
export function findCall(code, position) {
  const before = code.slice(0, position);
  if (!["", '"'].includes(findTextAtEnd(before))) return null;
  const text = maskTexts(before);
  let depth = 0, commas = [];
  for (let i = text.length - 1; i >= 0; i--) {
    const sign = text[i];
    if (sign === ")" || sign === "]" || sign === "}") depth += 1;
    else if (sign === "," && depth === 0) commas.unshift(i);
    else if (sign === "(" || sign === "[" || sign === "{") {
      if (depth > 0) {
        depth -= 1;
        continue;
      }
      if (sign === "{") return null; // the call would be around a block
      const head = text.slice(Math.max(0, i - MAX_BEFORE), i), found = sign === "(" ? /\b([A-Za-z_]\w*)\s*$/.exec(head) : null;
      if (!found) { // an index, or brackets of a formula: they may be in a call
        commas = [];
        continue;
      }
      const [, name] = found, isDeclared = /\b(?:function|event)\b[^(){}\n]*$/.test(head);
      if (!/^[a-z]/.test(name) || KEYWORDS.has(name) || isDeclared) return null;
      const nameStart = i - found[0].length, colon = /:\s*$/.exec(text.slice(0, nameStart));
      return {
        name, nameStart, start: i,
        owner: colon && hideTexts(code.slice(0, colon.index)),
        args: commas.map((comma, n) => hideTexts(code.slice((n ? commas[n - 1] : i) + 1, comma)).trim())
      };
    }
  }
  return null;
}

/** The arguments of a function of the user: "A:string, [B C]:vector, ...D:array" */
export const readParams = (params) => Array.from(
  params.matchAll(/(\.\.\.)?\s*(?:\[([^\]]*)\]|([A-Z]\w*))(?:\s*:\s*([a-z]\w*))?/g),
  ([, rest, group, name, type = "number"]) => (group?.match(/\w+/g) ?? [name]).map((item) => ({ name: item, type: rest ? "..." : type }))
).flat();

const toEntry = ({ name, self, ret, params }) => ({ kind: "function", name, self, ret, args: readParams(params), text: "", deprecated: "", isHere: true });
const isVariadic = ({ args }) => args.at(-1)?.type === "...";

/** How bad a function goes with what is written already. @param {string[]} types of the arguments, "": not known */
function rateArgs(entry, types) {
  const { args, deprecated } = entry, isOpen = isVariadic(entry), hasPlace = args.length > types.length || isOpen;
  const wrong = types.filter((type, i) => type && args[i] && args[i].type !== "..." && args[i].type !== type).length;
  return (hasPlace ? 0 : 100) + wrong * WRONG + (isOpen ? 2 : 0) + (deprecated ? 1 : 0);
}

/**
 * The functions that the call at the cursor can mean, those that fit first.
 * @param {object} options see findSuggestions()
 * @returns {{ start: number, nameStart: number, items: { entry: import("./e2_reference.js").E2Entry, active: number }[] }|null} active: the argument
 *   with the cursor, -1: the function has no such one
 */
export function findSignatures({ code, position, reference, includes = null }) {
  const call = findCall(code, position);
  if (!call) return null;
  const { name, owner, args, start, nameStart } = call;
  const userFunctions = [...findUserFunctions(code), ...findIncludedFunctions(includes)];
  const all = [...userFunctions.filter((item) => item.name === name).map(toEntry), ...reference.byName.get(name) ?? []];
  if (!all.length) return null;

  const getReturnType = createReturnTypes(reference, userFunctions);
  let variables = null;
  const known = { get: (variable) => (variables ??= findVariables(hideTexts(code), getReturnType)).get(variable) };
  const getType = (text) => {
    if (/^-?\d[\w.]*$/.test(text)) return "number";
    const value = findValueType(text, getReturnType, known);
    return value.start === 0 ? value.type : ""; // more than one value: a formula
  };

  let list = all.filter(({ self }) => !self);
  if (owner !== null) {
    const { type } = findValueType(owner, getReturnType, known), methods = all.filter(({ self }) => self && (!type || self === type));
    if (methods.length) list = methods; // or it is "A ? B : name()"
  }
  if (list.some(({ isHere }) => isHere)) list = list.filter(({ isHere }) => isHere);
  if (!list.length) return null;
  const types = args.map(getType);
  const rated = list.map((entry) => ({ entry, rate: rateArgs(entry, types) })).sort((a, b) => a.rate - b.rate);
  const fitting = rated.filter(({ rate }) => rate < WRONG); // or all of them: the user may change what is written
  const items = (fitting.length ? fitting : rated).map(({ entry }) => {
    const active = isVariadic(entry) ? Math.min(args.length, entry.args.length - 1) : args.length;
    return { entry, active: active < entry.args.length ? active : -1 };
  });
  return { start, nameStart, items };
}
