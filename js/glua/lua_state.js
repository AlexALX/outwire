// js/glua/lua_state.js
// Lua for JavaScript: runs GLua code and passes values and functions between both. It knows neither the game nor Starfall.
// The interpreter is lua51_glua, Lua 5.1 with the syntax of Garry's Mod: external/lua51/, which only "npm run fetch-sf" brings.
//
//   const lua = await createLuaState({ loadLua: async () => (await import(".../external/lua51/lua51.mjs")).default });
//   lua.globals.set("add", (a, b) => a + b);
//   lua.run("return add(1, 2), 'text'"); // [3, "text"]
//
// This is the border of the sandbox. Lua only ever gets functions that our code hands over on purpose: in globals.set() and as arguments of run() and
// call(). A function in the result of a function is an error, because a lookup by a name of a script ("constructor") would give it Function().
//
// Strings of Lua are bytes, they become texts as decodeByteText() makes them. Tables, functions and everything else that Lua keeps come as a LuaRef.

import { decodeByteText, encodeByteText } from "../libs/lua/byte_text.js";

const REGISTRY = -10000, GLOBALS = -10002; // pseudo-indices of lua.h
const FIRST_UPVALUE = GLOBALS - 1;
const ALL_RESULTS = -1;
const GC_COLLECT = 2, GC_COUNT = 3;
const TYPES = ["nil", "boolean", "userdata", "number", "string", "table", "function", "userdata", "thread"];
const ERROR_RUN = 2; // the only error that comes through the handler

const DEFAULT_MEMORY = 256 * 1024 * 1024;

// Runs where the error is, so that the traceback still has the functions that have led to it
const ERROR_HANDLER = `
  local tostring, traceback = tostring, debug.traceback
  return function(err) return { err, tostring(err), traceback("", 2) } end`;

/** An error of a code in Lua. */
export class LuaError extends Error {
  name = "LuaError";

  /**
   * @param {string} message
   * @param {*} [value] what error() got, which can be a table too
   * @param {string} [traceback]
   */
  constructor(message, value = message, traceback = "", options) {
    super(message, options);
    this.value = value;
    this.traceback = traceback;
  }
}

/** What a function for Lua returns if it has not exactly one result: return new LuaResults(a, b). */
export class LuaResults {
  constructor(...values) {
    this.values = values;
  }
}

/** Something that Lua keeps: a table, a function, a thread or a userdata. Lua does not collect it as long as this object is there. */
export class LuaRef {
  /** Only LuaState makes them. */
  constructor(lua, id, type) {
    this.lua = lua;
    this.id = id;
    this.type = type;
  }

  /** A field of a table, without its metatable. */
  get(key) {
    return this.lua.getField(this, key);
  }

  /** Changes a field of a table, without its metatable. */
  set(key, value) {
    this.lua.setField(this, key, value);
  }

  /** @returns {[*, *][]} all fields of a table with their keys */
  entries() {
    return this.lua.listFields(this);
  }

  /** Calls a function. @returns {Array} its results */
  call(...args) {
    return this.lua.call(this, ...args);
  }
}

// An error of Lua on its way through functions of JavaScript to the pcall() that waits for it. Nothing here may stop it.
const isLuaJump = (err) => err instanceof WebAssembly.Exception;

const isPlainObject = (value) => [Object.prototype, null].includes(Object.getPrototypeOf(value));

export class LuaState {
  #module;
  #main;
  #thread; // where Lua runs now: the main one or a coroutine
  #trampoline; // one function of C for all functions of JavaScript, its upvalue says which one is meant
  #functions = [];
  #functionIds = new Map();
  #handler = null;
  #lastError = null; // of a function of JavaScript, with its text in Lua
  #isBroken = false;
  #unused = new FinalizationRegistry((id) => {
    if (this.#isUsable) this.#module._luaL_unref(this.#main, REGISTRY, id);
  });

  /** Use createLuaState(). */
  constructor(module, memoryLimit) {
    this.#module = module;
    this.#main = this.#thread = module._luaW_newstate(memoryLimit);
    if (!this.#main) throw new RangeError("The memory limit is too small for Lua.");
    this.#trampoline = module.addFunction((thread) => this.#callFunction(thread), "ii");
    module._lua_pushvalue(this.#main, GLOBALS);
    /** The table _G. */
    this.globals = this.#pop(this.#main);
    [this.#handler] = this.run(ERROR_HANDLER, "=error handler");
  }

  /** How much memory the values of Lua take, in bytes. */
  get memory() {
    this.#check();
    return this.#module._lua_gc(this.#main, GC_COUNT, 0) * 1024;
  }

  /** Frees the memory of all values that nothing uses any more. */
  collectGarbage() {
    this.#check();
    this.#module._lua_gc(this.#main, GC_COLLECT, 0);
  }

  /**
   * Compiles a code. Throws a LuaError if it has a mistake.
   * @param {string|Uint8Array} code
   * @param {string} [name] of the chunk, as in Lua: "@path" for a file, "=name" for other names
   * @returns {LuaRef} a function that runs it
   */
  load(code, name = "=code") {
    this.#check();
    const module = this.#module, thread = this.#thread;
    const status = this.#withBytes(code, (at, size) =>
      this.#withBytes(name, (nameAt) => module._luaL_loadbuffer(thread, at, size, nameAt)));
    const result = this.#pop(thread);
    if (status) throw new LuaError(result);
    return result;
  }

  /** Runs a code. @returns {Array} what it returns */
  run(code, name, ...args) {
    return this.call(this.load(code, name), ...args);
  }

  /** Calls a function of Lua. Throws a LuaError if it fails. @param {LuaRef} fn @returns {Array} its results */
  call(fn, ...args) {
    this.#check();
    const module = this.#module, thread = this.#thread;
    const top = module._lua_gettop(thread);
    try {
      module._lua_checkstack(thread, args.length + 3);
      this.#push(thread, this.#handler);
      this.#push(thread, fn);
      for (const arg of args) this.#push(thread, arg);
    } catch (err) {
      if (!isLuaJump(err)) module._lua_settop(thread, top);
      throw err;
    }
    const status = this.#runProtected(thread, args.length, this.#handler ? top + 1 : 0);
    const results = [];
    const end = module._lua_gettop(thread);
    for (let i = top + 2; i <= end; i += 1) results.push(this.#read(thread, i));
    module._lua_settop(thread, top);
    if (status) throw this.#makeError(status, results[0]);
    return results;
  }

  /** See LuaRef. */
  getField(table, key) {
    const thread = this.#pushTable(table);
    this.#push(thread, key);
    this.#module._lua_rawget(thread, -2);
    const value = this.#pop(thread);
    this.#drop(thread);
    return value;
  }

  /** See LuaRef. */
  setField(table, key, value) {
    if (key === undefined || key === null || Number.isNaN(key)) throw new TypeError(`${key} cannot be a key of a table.`);
    const thread = this.#pushTable(table);
    const top = this.#module._lua_gettop(thread);
    try {
      this.#push(thread, key);
      this.#push(thread, value);
      this.#module._lua_rawset(thread, -3);
    } finally {
      this.#module._lua_settop(thread, top - 1);
    }
  }

  /** See LuaRef. */
  listFields(table) {
    const module = this.#module, thread = this.#pushTable(table);
    const fields = [];
    this.#push(thread, null);
    while (module._lua_next(thread, -2)) {
      fields.push([this.#read(thread, -2), this.#read(thread, -1)]);
      this.#drop(thread);
    }
    this.#drop(thread);
    return fields;
  }

  /** Frees everything. Nothing of this state can be used after that. */
  close() {
    if (!this.#isUsable) return;
    if (this.#thread !== this.#main) throw new Error("Lua cannot be closed while it runs.");
    this.#module._lua_close(this.#main);
    this.#main = this.#thread = 0;
    this.#functions = [];
    this.#functionIds.clear();
  }

  get #isUsable() {
    return this.#main !== 0 && !this.#isBroken;
  }

  #check() {
    if (this.#isBroken) throw new Error("Lua has crashed, it needs a new state.");
    if (!this.#main) throw new Error("Lua is already closed.");
  }

  #runProtected(thread, count, handlerAt) {
    try {
      return this.#module._lua_pcall(thread, count, ALL_RESULTS, handlerAt);
    } catch (err) {
      // Not an error of a script, those end in lua_pcall(): nobody knows what is left of the state
      if (!isLuaJump(err)) this.#isBroken = true;
      throw err;
    }
  }

  #makeError(status, result) {
    if (status !== ERROR_RUN || !(result instanceof LuaRef)) return new LuaError(String(result));
    const [value, text, traceback] = [1, 2, 3].map((i) => result.get(i));
    const last = this.#lastError;
    const cause = last && last.text === value ? last.err : undefined;
    this.#lastError = null;
    return new LuaError(String(text), value, String(traceback).trim(), cause && { cause });
  }

  /** Lua calls a function of JavaScript: its arguments are on the stack, and the result says how many values to take from there. */
  #callFunction(thread) {
    const module = this.#module, caller = this.#thread;
    this.#thread = thread;
    try {
      const args = [];
      for (let i = 1, count = module._lua_gettop(thread); i <= count; i += 1) args.push(this.#read(thread, i));
      const fn = this.#functions[module._lua_tonumber(thread, FIRST_UPVALUE)];
      const result = fn(...args); // not as a method of the list, it would be `this`
      const results = result instanceof LuaResults ? result.values : [result];
      module._lua_checkstack(thread, results.length + 1);
      for (const value of results) this.#push(thread, value, false);
      return results.length;
    } catch (err) {
      if (isLuaJump(err) || this.#isBroken) throw err;
      this.#pushError(thread, err);
    } finally {
      this.#thread = caller;
    }
    return module._lua_error(thread); // never comes back, so it has to be outside of the try
  }

  #pushError(thread, err) {
    const module = this.#module;
    if (err instanceof LuaError) {
      this.#push(thread, err.value, false); // it goes on as it was
      return;
    }
    module._luaL_where(thread, 1);
    this.#push(thread, err instanceof Error ? err.message : String(err));
    module._lua_concat(thread, 2);
    this.#lastError = { text: this.#read(thread, -1), err };
  }

  #pushTable(table) {
    this.#check();
    if (table.type !== "table") throw new TypeError(`A ${table.type} of Lua has no fields.`);
    this.#module._lua_checkstack(this.#thread, 4);
    this.#push(this.#thread, table);
    return this.#thread;
  }

  #drop(thread) {
    this.#module._lua_settop(thread, -2);
  }

  #pop(thread) {
    const value = this.#read(thread, -1);
    this.#drop(thread);
    return value;
  }

  /** @param {boolean} [canHaveFunctions] false for what functions of JavaScript return, see the beginning of this file */
  #push(thread, value, canHaveFunctions = true) {
    const module = this.#module;
    if (value === undefined || value === null) module._lua_pushnil(thread);
    else if (typeof value === "number") module._lua_pushnumber(thread, value);
    else if (typeof value === "boolean") module._lua_pushboolean(thread, value ? 1 : 0);
    else if (typeof value === "string" || value instanceof Uint8Array) {
      this.#withBytes(value, (at, size) => module._lua_pushlstring(thread, at, size));
    } else if (typeof value === "function") {
      if (!canHaveFunctions) throw new TypeError("Lua cannot get a function of JavaScript.");
      module._lua_pushnumber(thread, this.#getFunctionId(value));
      module._lua_pushcclosure(thread, this.#trampoline, 1);
    } else if (value instanceof LuaRef) {
      if (value.lua !== this) throw new TypeError("This value belongs to another state of Lua.");
      module._lua_rawgeti(thread, REGISTRY, value.id);
    } else if (Array.isArray(value)) this.#pushNewTable(thread, value.map((item, i) => [i + 1, item]), canHaveFunctions);
    else if (value instanceof Map) this.#pushNewTable(thread, value, canHaveFunctions);
    else if (isPlainObject(value)) this.#pushNewTable(thread, Object.entries(value), canHaveFunctions);
    else throw new TypeError(`Lua cannot get a ${value.constructor?.name ?? typeof value}.`);
  }

  #pushNewTable(thread, fields, canHaveFunctions) {
    const module = this.#module;
    module._lua_checkstack(thread, 4);
    module._lua_createtable(thread, 0, 0);
    for (const [key, value] of fields) {
      this.#push(thread, key, canHaveFunctions);
      this.#push(thread, value, canHaveFunctions);
      module._lua_rawset(thread, -3);
    }
  }

  // The same function always has the same number. It is never forgotten, so functions are for what lives as long as the state.
  #getFunctionId(fn) {
    let id = this.#functionIds.get(fn);
    if (id === undefined) {
      id = this.#functions.push(fn) - 1;
      this.#functionIds.set(fn, id);
    }
    return id;
  }

  #read(thread, index) {
    const module = this.#module;
    const type = TYPES[module._lua_type(thread, index)];
    switch (type) {
      case "nil": case undefined: return undefined;
      case "boolean": return module._lua_toboolean(thread, index) !== 0;
      case "number": return module._lua_tonumber(thread, index);
      case "string": {
        const size = module._lua_objlen(thread, index), at = module._lua_tolstring(thread, index, 0);
        return decodeByteText(module.HEAPU8.subarray(at, at + size));
      }
      default: {
        module._lua_checkstack(thread, 2);
        module._lua_pushvalue(thread, index);
        const id = module._luaL_ref(thread, REGISTRY);
        const ref = new LuaRef(this, id, type);
        this.#unused.register(ref, id);
        return ref;
      }
    }
  }

  /** Gives a function the place of a text in the memory of Lua and its size. There is a zero behind it, as C wants it. */
  #withBytes(text, use) {
    const module = this.#module;
    const bytes = typeof text === "string" ? encodeByteText(text) : text;
    const at = module._malloc(bytes.length + 1);
    if (!at) throw new RangeError("There is no memory left for Lua.");
    try {
      module.HEAPU8.set(bytes, at);
      module.HEAPU8[at + bytes.length] = 0;
      return use(at, bytes.length);
    } finally {
      module._free(at);
    }
  }
}

/**
 * A new Lua, with nothing of the game and without access to files. Each one has a memory of its own, they share nothing.
 * @param {object} options
 * @param {() => Promise<Function>} options.loadLua brings what lua51.mjs exports
 * @param {number} [options.memoryLimit] in bytes. What is above it is an error of the script, "not enough memory"
 * @param {(line: string) => void} [options.onPrint] what print() of Lua writes
 */
export async function createLuaState({ loadLua, memoryLimit = DEFAULT_MEMORY, onPrint = console.log }) {
  const createModule = await loadLua();
  return new LuaState(await createModule({ print: onPrint }), memoryLimit);
}
