// js/ui/editor/expression2/helper_search.js
// What the E2 Helper finds: functions, events and constants of E2 by their names, descriptions and types.

import { rateName } from "./completion.js";

/** Groups of the list: [title, files of Wiremod that are in it]. What is in none of them is in "Other". */
const GROUPS = [
  ["Core", ["core", "functions", "selfaware", "compat", "gametick"]],
  ["Timers", ["timer"]],
  ["Numbers", ["number", "bitwise", "complex", "unitconv", "easings"]],
  ["Strings", ["string", "serialization", "steamidconv"]],
  ["Arrays and tables", ["array", "table"]],
  ["Vectors and angles", ["vector", "vector2", "angle"]],
  ["Matrices and quaternions", ["matrix", "quaternion"]],
  ["Entities", ["entity", "bone", "weapon", "damage"]],
  ["Players and NPCs", ["player", "npc"]],
  ["Props", ["prop", "constraint", "constraintcore"]],
  ["Finding and rangers", ["find", "ranger"]],
  ["Wires and wirelinks", ["wirelink", "wiring"]],
  ["EGP", ["egpfunctions", "egpobjects"]],
  ["Holograms and effects", ["hologram", "effects", "debug"]],
  ["Colors", ["color"]],
  ["Sounds", ["sound"]],
  ["Chat and console", ["chat", "console"]],
  ["Signals between chips", ["datasignal", "signal", "globalvars", "remote", "remoteupload"]],
  ["Files and web", ["files", "http"]],
  ["Server", ["serverinfo"]]
];
const OTHER = "Other", EVENTS = "Events", CONSTANTS = "Constants";
const KINDS = ["function", "event", "constant"]; // in this order
const groupOf = new Map(GROUPS.flatMap(([title, files]) => files.map((file) => [file, title])));

/** @param {import("./e2_reference.js").E2Entry} entry */
export const getGroup = ({ kind, extension }) => (
  kind === "event" ? EVENTS : kind === "constant" ? CONSTANTS : groupOf.get(extension) ?? OTHER
);

/** Names of all groups, as they are in the list. */
export const GROUP_NAMES = [...GROUPS.map(([title]) => title), OTHER, EVENTS, CONSTANTS];

/** How good an entry goes with the words, less is better, -1: not at all. All of them have to be somewhere. */
function rateEntry(entry, words) {
  let sum = 0;
  for (const word of words) {
    const rate = rateName(entry.name, word);
    if (rate >= 0) sum += entry.name.toLowerCase() === word.toLowerCase() ? 0 : rate + 1;
    else if (entry.name.toLowerCase().includes(word.toLowerCase())) sum += 5;
    else if (entry.text.toLowerCase().includes(word.toLowerCase())) sum += 10;
    else return -1;
  }
  return sum;
}

/**
 * @param {import("./e2_reference.js").E2Reference} reference
 * @param {object} filter
 * @param {string} [filter.query] words in the name or in the description. "entity:pos" is about methods of a type
 * @param {string} [filter.type] that functions work on or take, "": all
 * @param {string} [filter.ret] that they return, "": all, "void": nothing
 * @param {boolean} [filter.isForGame] also what this project does not have
 * @returns {{ name: string, kind: string, group: string, entries: import("./e2_reference.js").E2Entry[] }[]} functions with the same name in one group are one item
 */
export function searchReference(reference, { query = "", type = "", ret = "", isForGame = false }) {
  const [, self = "", rest] = /^\s*(?:([a-z]\w*)\s*:)?(.*)$/s.exec(query.replace(/\(.*$/s, "")), words = rest.split(/[\s,]+/).filter(Boolean);
  const found = new Map();
  for (const entry of [...reference.functions, ...reference.events, ...reference.constants]) {
    if (!isForGame && !entry.isHere) continue;
    if (self && entry.self !== self) continue;
    if (type && entry.self !== type && !entry.args.some((arg) => arg.type === type)) continue;
    if (ret && (ret === "void" ? entry.kind !== "function" || entry.ret : entry.ret !== ret)) continue;
    const rate = rateEntry(entry, words);
    if (rate < 0) continue;
    const group = getGroup(entry), key = `${group} ${entry.kind} ${entry.name}`, item = found.get(key);
    if (item) {
      item.entries.push(entry);
      item.rate = Math.min(item.rate, rate);
    } else found.set(key, { name: entry.name, kind: entry.kind, group, entries: [entry], rate });
  }
  return [...found.values()].sort((a, b) => a.rate - b.rate || KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || a.name.localeCompare(b.name));
}
