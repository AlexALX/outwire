// js/ui/editor/starfall/helper_search.js
// What the Starfall Helper finds: functions, methods, hooks, directives, libraries and constants by their names, descriptions and types.

import { rateEntry } from "../../common/rate_names.js";
import { splitTypes } from "./starfall_reference.js";

const HOOKS = "Hooks", DIRECTIVES = "Directives", BUILT_IN = "Built in", CONSTANTS = "Constants";
const KINDS = ["library", "function", "event", "constant", "directive"]; // in this order

const getGroup = ({ kind, self, name }, reference) => {
  if (kind === "event") return HOOKS;
  if (kind === "directive") return DIRECTIVES;
  if (kind === "library") return hasFunctions(reference, name) ? name : CONSTANTS;
  return kind === "constant" ? CONSTANTS : self || BUILT_IN;
};
const hasFunctions = (reference, library) => (reference.members.get(library) ?? []).some(({ kind }) => kind === "function");

/** Names of all groups, as they are in the list: libraries, then types, which begin with a capital letter. */
export const getGroups = (reference) => [
  HOOKS, DIRECTIVES, BUILT_IN, ...[...reference.libraries.keys()].filter((name) => hasFunctions(reference, name)).sort(),
  ...[...reference.parents.keys()].sort(), CONSTANTS
];

/**
 * @param {import("./starfall_reference.js").StarfallReference} reference
 * @param {{ query?: string, type?: string, ret?: string, isForGame?: boolean }} filter query: also "hologram.create" and "entity:pos", type: that functions
 *   are for or take, "": all, ret: that they return, "void": nothing
 * @returns {{ name: string, kind: string, group: string, entries: import("./starfall_reference.js").StarfallEntry[] }[]}
 */
export function searchReference(reference, { query = "", type = "", ret = "", isForGame = false }) {
  const [, owner = "", rest] = /^\s*(?:(\w+)\s*[.:])?(.*)$/s.exec(query.replace(/--@/, "").replace(/\(.*$/s, "")), words = rest.split(/[\s,]+/).filter(Boolean);
  const hasType = (text, name) => splitTypes(text).includes(name), found = new Map();
  for (const entry of [...reference.libraries.values(), ...reference.functions, ...reference.methods, ...reference.hooks, ...reference.constants, ...reference.directives]) {
    const { kind, name, self, text, args, returns } = entry;
    if (!isForGame && !entry.isHere) continue;
    if (owner && self.toLowerCase() !== owner.toLowerCase()) continue;
    if (type && !(entry.isMethod && self === type) && !args.some((arg) => hasType(arg.type, type))) continue;
    if (ret && (ret === "void" ? kind !== "function" || returns.length : !returns.some((value) => hasType(value.type, ret)))) continue;
    const rate = rateEntry({ name, text: `${self} ${text}` }, words);
    if (rate < 0) continue;
    const group = getGroup(entry, reference), key = `${kind} ${self} ${name}`, item = found.get(key);
    if (item) item.entries.push(entry);
    else found.set(key, { name, kind, group, entries: [entry], rate });
  }
  return [...found.values()].sort((a, b) => a.rate - b.rate || KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || a.name.localeCompare(b.name));
}
