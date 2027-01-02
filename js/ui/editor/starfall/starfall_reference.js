// js/ui/editor/starfall/starfall_reference.js
// What the functions, methods, hooks and constants of Starfall are for, from starfall_docs.js. The suggestions of the editor and the Starfall Helper use it.

/**
 * @typedef {object} StarfallEntry
 * @property {"function"|"event"|"constant"|"directive"|"library"} kind event: a hook, library: also a table with constants
 * @property {string} name
 * @property {string} self library, table or type that it belongs to, "": none
 * @property {boolean} isMethod self is a type
 * @property {{ name: string, type: string, text: string }[]} args type: "..." for any number of any type, "number?": it can be left out
 * @property {{ type: string, text: string }[]} returns
 * @property {string} ret types of all that it returns
 * @property {"shared"|"server"|"client"} realm where it is
 * @property {boolean} isHere does it work in this project, or only in the game?
 * @property {string} limit what it cannot do in this project although it does it in the game, "": nothing is known
 * @property {string} text
 */

const REALMS = ["shared", "server", "client"];
const LUA_TYPES = ["any", "boolean", "function", "number", "string", "table", "thread"];

/** "Entity|table?" -> ["Entity", "table"], without "nil" */
export const splitTypes = (type) => type.replace(/^\.\.\./, "").split("|").map((name) => name.replace(/\?$/, "")).filter((name) => name && name !== "nil");

/** "pos: Vector" @param {{ name: string, type: string }} arg */
export const formatArg = ({ name, type }) => (type.startsWith("...") ? type : [name, type].filter(Boolean).join(": "));

/** What stands before the name: "hologram." or "Entity:" @param {StarfallEntry} entry */
export const formatOwner = ({ self, isMethod }) => self && `${self}${isMethod ? ":" : "."}`;

/** "hologram.create(pos: Vector, ...)" @param {StarfallEntry} entry */
export function formatEntry(entry) {
  const { kind, name, args } = entry, params = args.map(formatArg).join(", ");
  if (kind === "directive") return `--@${name}${args.length ? ` ${args[0].name}` : ""}`;
  return `${formatOwner(entry)}${name}${kind === "function" || kind === "event" ? `(${params})` : ""}`;
}

export class StarfallReference {
  /** @type {StarfallEntry[]} without methods */ functions = [];
  /** @type {StarfallEntry[]} */ methods = [];
  /** @type {StarfallEntry[]} */ hooks = [];
  /** @type {StarfallEntry[]} */ constants = [];
  /** @type {StarfallEntry[]} */ directives = [];
  /** @type {Map<string, StarfallEntry>} libraries and tables with constants by their names, as "render" or "KEY" */ libraries = new Map();
  /** @type {Map<string, StarfallEntry[]>} what is in them, "": what needs no library */ members = new Map([["", []]]);
  /** @type {Map<string, string>} type -> the one that it has all methods of, "": none */ parents;
  /** Names of types for a search. @type {string[]} */ types;

  /** @param {object} docs see starfall_docs.js */
  constructor({ TYPES, LIMITS, DIRECTIVES, HOOKS, LIBRARIES, FUNCTIONS, METHODS, CONSTANTS }) {
    const read = ([name, text, realm = 0, args = [], returns = [], flag = ""], kind, self = "", isMethod = false) => ({
      kind, name, self, isMethod, text, realm: REALMS[realm],
      args: args.map(([argName, type = "", about = ""]) => ({ name: argName, type, text: about })),
      returns: returns.map(([type, about = ""]) => ({ type, text: about })), ret: returns.map(([type]) => type).join(", "),
      isHere: flag !== "game", limit: LIMITS[flag] ?? ""
    });
    const addMember = (entry) => {
      if (!this.members.has(entry.self)) this.members.set(entry.self, []);
      this.members.get(entry.self).push(entry);
    };
    this.parents = new Map(Object.entries(TYPES));
    this.types = [...new Set([...LUA_TYPES, ...this.parents.keys()])].sort();
    this.directives = DIRECTIVES.map((line) => read(line, "directive")).map((entry) => ({ // "Path path to the file"
      ...entry, args: entry.args.map(({ name, type, text }) => ({ name: type || "text", type: "", text: `${name} ${text}` }))
    }));
    this.hooks = HOOKS.map((line) => read(line, "event"));
    for (const [name, line] of Object.entries(LIBRARIES)) this.libraries.set(name, read(line, "library"));
    for (const [self, lines] of Object.entries(FUNCTIONS)) this.functions.push(...lines.map((line) => read(line, "function", self)));
    for (const [self, lines] of Object.entries(METHODS)) this.methods.push(...lines.map((line) => read(line, "function", self, true)));
    for (const [self, [line, fields]] of Object.entries(CONSTANTS)) {
      const table = read(line, "library");
      if (self && !this.libraries.has(self)) this.libraries.set(self, { ...table, name: self });
      const { realm, isHere } = table;
      this.constants.push(...fields.map(([name, text = ""]) => ({ ...read([name, text || (self && table.text)], "constant", self), realm, isHere })));
    }
    for (const entry of [...this.functions, ...this.constants]) addMember(entry);
  }

  /** A type and those that it has the methods of. */
  getTypes(type) {
    const list = [];
    for (let name = type; name; name = this.parents.get(name)) list.push(name);
    return list;
  }

  /** What a type can do. Strings have the functions of their library. @returns {StarfallEntry[]} */
  getMethods(type) {
    if (type === "string") return (this.members.get("string") ?? []).filter(({ kind }) => kind === "function").map(toStringMethod);
    const types = this.getTypes(type), names = new Set();
    // A method of the type itself goes before the one of its parent
    return types.flatMap((self) => this.methods.filter((entry) => entry.self === self)).filter(({ name }) => !names.has(name) && names.add(name));
  }

  /** @returns {StarfallEntry|null} */
  findMember(self, name) {
    return this.members.get(self)?.find((entry) => entry.name === name) ?? null;
  }
}

/** string.rep(str, count) -> ("x"):rep(count) */
export const toStringMethod = (entry) => ({ ...entry, self: "string", isMethod: true, args: entry.args.slice(1) });

let loading = null;

/** They are only loaded when somebody needs them, once for the page. @returns {Promise<StarfallReference>} */
export function loadStarfallReference() {
  loading ??= import("./starfall_docs.js").then((docs) => new StarfallReference(docs)).catch((err) => {
    loading = null; // the next one tries it again
    throw err;
  });
  return loading;
}
