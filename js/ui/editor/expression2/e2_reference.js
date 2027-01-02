// js/ui/editor/expression2/e2_reference.js
// What the functions, events and constants of E2 are for, from e2_docs.js. The suggestions of the editor and the E2 Helper use it.

/**
 * @typedef {object} E2Entry
 * @property {"function"|"event"|"constant"} kind
 * @property {string} name
 * @property {string} self type that a method belongs to, "": it is no method
 * @property {{ name: string, type: string }[]} args name: "" if nobody has given it one, type: "..." for any number of any type
 * @property {string} ret type, "": nothing
 * @property {number} cost
 * @property {string} extension the file of Wiremod that it is in
 * @property {boolean} isHere does it work in this project, or only in the game?
 * @property {string} limit what it cannot do in this project although it does it in the game, "": nothing is known
 * @property {string} deprecated why it should not be used any more, "": it can be
 * @property {string} text
 * @property {string} value of a constant
 */

const EMPTY = Object.freeze({ self: "", args: [], ret: "", cost: 0, limit: "", deprecated: "", text: "", value: "" });

/** "nxv2..." -> ["n", "xv2", "..."] */
export const splitTypeIds = (text) => text.match(/\.\.\.|x\w\w|\w/g) ?? [];

/** The fields of a line in e2_docs.js, the last one can have "|" in it too. */
function splitLine(line, count) {
  const fields = line.split("|");
  return [...fields.slice(0, count - 1), fields.slice(count - 1).join("|")];
}

/** "force:vector" @param {{ name: string, type: string }} arg */
export const formatArg = ({ name, type }) => (type === "..." ? `...${name}` : [name, type].filter(Boolean).join(":"));

/** How a function or an event is called, as E2 writes its types: "entity:applyForce(force:vector)". @param {E2Entry} entry */
export function formatEntry({ kind, name, self, args }) {
  if (kind === "constant") return name;
  return `${self && `${self}:`}${name}(${args.map(formatArg).join(", ")})`;
}

export class E2Reference {
  /** @type {E2Entry[]} */ functions = [];
  /** @type {E2Entry[]} */ events = [];
  /** @type {E2Entry[]} */ constants = [];
  /** @type {Map<string, E2Entry[]>} all functions with a name */ byName = new Map();

  /** @param {{ TYPES: object, LIMITS: string[], FUNCTIONS: object, EVENTS: object, CONSTANTS: object }} docs see e2_docs.js */
  constructor({ TYPES, LIMITS, FUNCTIONS, EVENTS, CONSTANTS }) {
    const names = new Map(); // id -> name, the first one: "number" and not "normal"
    for (const [name, id] of Object.entries(TYPES)) if (!names.has(id)) names.set(id, name);
    const getName = (id) => names.get(id) ?? id;
    const readPlace = (flag) => ({ isHere: flag !== "game", limit: LIMITS[flag] ?? "" });
    const readLines = (groups, count, read) => Object.entries(groups).flatMap(([extension, lines]) => (
      lines.map((line) => ({ ...EMPTY, extension, ...read(splitLine(line, count)) }))
    ));

    /** Names of all types. */
    this.types = [...names.values()].filter((name) => name !== "void");
    this.functions = readLines(FUNCTIONS, 7, ([key, argNames, ret, cost, flag, deprecated, text]) => {
      const [, name, self = "", ids] = key.match(/^(\w+)\((?:(\w+):)?(.*)\)$/), list = argNames.split(",");
      return {
        kind: "function", name, self: self && getName(self), ret: ret && getName(ret), cost: Number(cost), ...readPlace(flag), deprecated, text,
        args: splitTypeIds(ids).map((id, i) => ({ name: list[i] ?? "", type: getName(id) }))
      };
    });
    this.events = readLines(EVENTS, 3, ([name, args, flag]) => ({
      kind: "event", name, ...readPlace(flag),
      args: args.split(",").filter(Boolean).map((arg) => arg.split(":")).map(([argName, id]) => ({ name: argName, type: getName(id) }))
    }));
    this.constants = readLines(CONSTANTS, 5, ([name, type, value, game, text]) => (
      { kind: "constant", name, ret: type && getName(type), value, isHere: !game, text }
    ));
    for (const entry of this.functions) {
      if (this.byName.has(entry.name)) this.byName.get(entry.name).push(entry);
      else this.byName.set(entry.name, [entry]);
    }
  }
}

let loading = null;

/** They are only loaded when somebody needs them, once for the page. @returns {Promise<E2Reference>} */
export function loadE2Reference() {
  loading ??= import("./e2_docs.js").then((docs) => new E2Reference(docs)).catch((err) => {
    loading = null; // the next one tries it again
    throw err;
  });
  return loading;
}
