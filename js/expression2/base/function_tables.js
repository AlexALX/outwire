// js/expression2/base/function_tables.js
// The functions and operators of E2 by all signatures that the compiler and a running chip look for. There
// are thousands of them, so all chips of a registry share the tables. Whoever adds something puts an object
// of its own in front of them: Object.create(table).

/**
 * @typedef {object} FunctionTables
 * @property {Record<string, object>} entries for the compiler: { fn, ret, cost, attrs... }
 * @property {Record<string, Function>} funcs for a running chip: only the functions
 * @property {Record<string, string>} returnTypes type ids of what they return, if they return something
 */

const cache = new WeakMap(); // registry -> { revision, tables }

const toPairs = (list) => (list instanceof Map ? [...list] : Object.entries(list ?? {}));

/** Adds functions to a table of the compiler. */
export function addEntries(table, functions) {
  for (const [key, entry] of toPairs(functions)) {
    if (typeof entry === "function") {
      table[key] = { fn: entry, ret: "n", cost: 1 };
    } else if (typeof entry?.fn === "function") {
      const ret = entry.ret === undefined ? entry.rets : entry.ret;
      table[key] = { ...entry, ret: ret === undefined ? "n" : ret };
      if (entry.signature) table[entry.signature] = table[key];
    }
  }
}

function createTables({ operators, functions }) {
  const entries = Object.create(null);
  addEntries(entries, operators);
  addEntries(entries, functions);

  const funcs = Object.create(null);
  const returnTypes = Object.create(null);
  for (const [signature, { fn }] of toPairs(operators)) funcs[signature] = fn;
  for (const [signature, { fn, ret }] of toPairs(functions)) {
    funcs[signature] = fn;
    if (ret) returnTypes[signature] = ret;
  }
  return { entries, funcs, returnTypes };
}

/**
 * @param {object} registry from createCoreRegistry()
 * @returns {FunctionTables} not to be changed
 */
export function getFunctionTables(registry) {
  const { revision } = registry.__e2.registry; // a library may still be added after the first chip
  const cached = cache.get(registry);
  if (cached?.revision === revision) return cached.tables;
  const tables = createTables(registry);
  cache.set(registry, { revision, tables });
  return tables;
}
