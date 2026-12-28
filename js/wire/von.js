// js/wire/von.js
// vON 1.3.4 (lua/wire/von.lua): writes tables of Lua as texts and reads them. A table of Lua is a Map here.
//
// Copyright 2012-2014 Alexandru-Mihai Maftei aka Vercas, https://github.com/vercas/vON
// The terms of use are in licenses/vON.txt.

import { luaNumberToString, luaToNumber } from "../libs/lua/tostring.js";
import { Angle, isAngle } from "../world/angle.js";
import { isValidEntity } from "../world/entities.js";
import { isEntityValue } from "../world/tostring.js";
import { isVec, makeVec } from "../world/vector.js";

const writeNumbers = (list) => list.map((number) => luaNumberToString(number)).join(",");

/** Types with a ";" after their values: the letter of the type and the text of a value. */
const WRITERS = {
  number: { letter: "n", write: (number) => writeNumbers([number]) },
  Entity: { letter: "e", write: (ent) => String(isValidEntity(ent) ? ent.entIndex : 0) },
  Vector: { letter: "v", write: ({ x, y, z }) => writeNumbers([x, y, z]) },
  Angle: { letter: "a", write: ({ p, y, r }) => writeNumbers([p, y, r]) }
};

function getType(value) {
  if (value instanceof Map) return "table";
  if (isVec(value)) return "Vector";
  if (isAngle(value)) return "Angle";
  if (value === null || isEntityValue(value)) return "Entity";
  return typeof value;
}

function writeString(text) {
  const escaped = text.replaceAll('"', '\\"');
  // Otherwise a "\" at the end would make its quote a part of the text
  return text.endsWith("\\") ? `"${escaped}v"` : `'${escaped}"`;
}

/**
 * @param {string|null} lastType of the value before, the letter of the same type is not written again
 * @param {boolean} isEnd something else ends the value, so it needs no ";"
 */
function writeValue(value, lastType, isEnd) {
  const type = getType(value);
  if (type === "table") return writeTable(value);
  if (type === "string") return writeString(value);
  if (type === "boolean") return `${type === lastType ? "" : "b"}${value ? 1 : 0}`;
  if (!WRITERS[type]) throw new Error(`vON: No serializer defined for type "${type}"!`);
  const { letter, write } = WRITERS[type];
  return `${type === lastType ? "" : letter}${write(value)}${isEnd ? "" : ";"}`;
}

/** First the values with the keys 1, 2, 3..., without these keys, then "~" and all others as key:value. */
function writeTable(table, isMain = false) {
  let text = "";
  let lastType = null;
  const add = (value, isEnd) => {
    text += writeValue(value, lastType, isEnd);
    lastType = getType(value);
  };

  let length = 0;
  while (table.has(length + 1)) length += 1;
  for (let i = 1; i <= length; i++) add(table.get(i), i === length && !isMain);

  const keys = [...table.keys()].filter((key) => !(Number.isInteger(key) && key >= 1 && key <= length));
  if (keys.length > 0) text += "~";
  keys.forEach((key, i) => {
    add(key, true);
    text += ":";
    add(table.get(key), i === keys.length - 1 && !isMain);
  });
  return isMain ? text : `{${text}}`;
}

/** von.serialize(). Throws if there is something in the table that cannot be written. */
export const serialize = (table) => writeTable(table, true);

const TYPES_BY_LETTER = Object.freeze({
  "$": "reference",
  n: "number",
  b: "boolean",
  "'": "string",
  '"': "oldString",
  "{": "table",
  e: "Entity",
  p: "Entity", // a player in older texts
  v: "Vector",
  a: "Angle"
});

class Reader {
  #text;
  #getEntity;
  #pos = 0;
  #tables = new Map(); // tables that begin with a number: "$1" means the one with "#1#"

  constructor(text, getEntity) {
    this.#text = text;
    this.#getEntity = getEntity;
  }

  #fail(message) {
    throw new Error(`vON: ${message} Char#${this.#pos + 1}`);
  }

  /** The text from here to one of these characters, which is the next one to read. */
  #readTo(pattern) {
    pattern.lastIndex = this.#pos;
    const end = pattern.exec(this.#text)?.index;
    if (end === undefined) this.#fail("Definition started... Found no end.");
    const part = this.#text.slice(this.#pos, end);
    this.#pos = end;
    return part;
  }

  #readNumbers(count) {
    const parts = this.#readTo(/[;:}~]/g).split(",");
    // The "n" of "nan" may have been taken for the letter of the type
    const numbers = parts.map((part) => (part === "an" ? NaN : luaToNumber(part)));
    if (numbers.length !== count || numbers.some((number) => number == null)) this.#fail("Not a valid number!");
    return numbers;
  }

  /** A quote after a "\" belongs to the text. */
  #readString() {
    let text = "";
    for (;;) {
      const part = this.#readTo(/"/g);
      this.#pos += 1;
      if (!part.endsWith("\\")) return text + part;
      text += `${part.slice(0, -1)}"`;
    }
  }

  #readBoolean() {
    const letter = this.#text[this.#pos];
    if (letter !== "0" && letter !== "1") this.#fail("Invalid value on boolean type...");
    this.#pos += 1;
    return letter === "1";
  }

  #readReference() {
    const [id] = this.#readNumbers(1);
    return this.#tables.get(id) ?? this.#fail("Table reference does not point to a (yet) known table!");
  }

  #readType(type) {
    switch (type) {
      case "number": return this.#readNumbers(1)[0];
      case "boolean": return this.#readBoolean();
      case "string": return this.#readString();
      case "oldString": return this.#readString().slice(0, -1);
      case "table": return this.readTable();
      case "Entity": return this.#getEntity(this.#readNumbers(1)[0]) ?? null;
      case "Vector": return makeVec(...this.#readNumbers(3));
      case "Angle": return new Angle(...this.#readNumbers(3));
      default: return this.#readReference();
    }
  }

  /** @returns {[any, string|null]} the value, undefined for nil, and its type for the next one */
  #readValue(lastType) {
    const letter = this.#text[this.#pos];
    if (letter === "@") {
      this.#pos += 1;
      return [undefined, lastType];
    }
    const newType = Object.hasOwn(TYPES_BY_LETTER, letter) ? TYPES_BY_LETTER[letter] : null;
    if (newType) this.#pos += 1;
    const type = newType ?? lastType ?? this.#fail("Malformed data... Can't find a proper type definition.");
    if (this.#pos >= this.#text.length) this.#fail("Reached end of string, cannot form proper variable.");
    return [this.#readType(type), type];
  }

  readTable(isMain = false) {
    const table = new Map();
    let lastType = null;
    let key;
    let length = 0; // of the values without a key
    let hasKeys = false;
    let isValueNext = false;
    const read = () => {
      const [value, type] = this.#readValue(lastType);
      lastType = type;
      return value;
    };

    if (this.#text[this.#pos] === "#") {
      this.#pos += 1;
      const id = luaToNumber(this.#readTo(/#/g));
      if (id == null || this.#tables.has(id)) this.#fail("Malformed table! Wrong reference ID!");
      this.#pos += 1;
      this.#tables.set(id, table);
    }

    for (;;) {
      if (this.#pos >= this.#text.length) {
        if (isMain) return table;
        this.#fail("Reached end of string, incomplete table definition.");
      }
      const letter = this.#text[this.#pos];
      if ("};~".includes(letter) || (letter === ":" && hasKeys && !isValueNext)) {
        this.#pos += 1;
        if (letter === "}") return table;
        if (letter === "~") hasKeys = true;
        if (letter === ":") isValueNext = true;
      } else if (!hasKeys) {
        length += 1;
        const value = read();
        if (value !== undefined) table.set(length, value);
      } else if (isValueNext) {
        const value = read();
        if (key === undefined) this.#fail("Malformed table... A value without a key?");
        if (value !== undefined) table.set(key, value);
        key = undefined;
        isValueNext = false;
      } else if (key !== undefined) {
        this.#fail("Malformed table... Two keys declared successively?");
      } else {
        key = read();
      }
    }
  }
}

/**
 * von.deserialize(). Throws if the text is damaged.
 * @param {(entIndex: number) => object|null} getEntity Entity() of the game
 * @returns {Map<any, any>}
 */
export const deserialize = (text, getEntity) => new Reader(text, getEntity).readTable(true);
