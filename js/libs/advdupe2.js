// js/libs/advdupe2.js
// Dupe files of Advanced Duplicator 2 (advdupe2/sh_codec.lua). A decoded dupe looks the same
// as the JSON that the console command advdupe2_to_json of the game makes: tables are objects
// or arrays, a vector is "[x y z]" and an angle is "{pitch yaw roll}". encodeDupe() turns
// strings and keys back by the rules of util.JSONToTable.
//
// For its strings see lua/byte_text.js, for codes of E2 readDupeCode(). Files of the old Advanced Duplicator are read too, but not written.

import { decodeOldDupe, isOldDupeFile } from "./advdupe1.js";
import { decodeByteText, encodeByteText, fromLetters, toLetters } from "./lua/byte_text.js";
import { compressLzma, decompressLzma } from "./lzma.js";

const SIGNATURE = "AD2F";
const REVISION = 5;
const MAX_SIZE = 32e6; // AdvDupe2.MaxDupeSize
const MAX_DEPTH = 128; // AdvDupe2.MaxDecodeDepth
const CHECK = "\r\n\t\n"; // shows that nobody has changed the line ends

const TABLE = 255;
const ARRAY = 254;
const TRUE = 253;
const FALSE = 252;
const NUMBER = 251;
const VECTOR = 250;
const ANGLE = 249;
const LONG_STRING = 248;
const REFERENCE = 247;
const END = 246; // 0 in revision 4

const VECTOR_TEXT = /^(?:\[(\S+) (\S+) (\S+)\]|\{(\S+) (\S+) (\S+)\})$/;
const DAMAGED =
  "This AdvDupe2 file is damaged: it was saved in a text editor or sent as text. Copy the original file.";

const textDecoder = new TextDecoder();
const textEncoder = new TextEncoder();

/**
 * Code of an E2 in a dupe, its field `_original`: Wiremod writes the byte 163 for quotes and 128 for the
 * ends of lines, see MakeWireExpression2(). Letters that have such a byte in them stay as they are.
 */
export function readDupeCode(original) {
  return original.replace(/\udca3/gu, '"').replace(/\udc80/gu, "\n");
}

/** The other way round. */
export const encodeDupeCode = (code) => code.replaceAll('"', "\udca3").replaceAll("\n", "\udc80");

/**
 * What is in a table of a dupe, by its keys as texts. A table with the keys 1, 2, 3... comes as an array.
 * @returns {[string, any][]}
 */
export const listEntries = (table) =>
  (Array.isArray(table) ? table.map((value, i) => [String(i + 1), value]) : Object.entries(table ?? {}));

/** A dupe of AdvDupe2, or the same as JSON. @param {Uint8Array} bytes */
export function readDupeFile(bytes) {
  if (isDupeFile(bytes)) return decodeDupe(bytes);
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error("This is not an AdvDupe2 file.");
  }
}

/** One of AdvDupe2 or of the old Advanced Duplicator. */
export function isDupeFile(bytes) {
  return isOldDupeFile(bytes) || textDecoder.decode(bytes.subarray(0, SIGNATURE.length)) === SIGNATURE;
}

function readInfo(bytes, end) {
  const parts = textDecoder.decode(bytes.subarray(6, end)).split("\x01");
  const info = {};
  for (let i = 0; i + 1 < parts.length; i += 2) info[parts[i]] = parts[i + 1];
  return info;
}

/** The binary tree of tables of revision 4 or 5. */
function readTables(bytes, revision) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = revision === 4 ? 0 : END;
  const tables = [];
  let at = 0;
  let depth = 0;

  const readNumber = () => {
    at += 8;
    return view.getFloat64(at - 8, true);
  };
  const readTriple = () => `${readNumber()} ${readNumber()} ${readNumber()}`;
  const readString = (length) => {
    if (at + length > bytes.length) throw new Error("The file is cut off.");
    at += length;
    return decodeByteText(bytes.subarray(at - length, at));
  };
  const readLongString = () => {
    if (revision === 4) {
      const text = readString(bytes.indexOf(0, at) - at);
      at += 1;
      return text;
    }
    at += 4;
    return readString(view.getUint32(at - 4, true));
  };
  const readTable = (isArray) => {
    const table = isArray ? [] : {};
    tables.push(table);
    depth += 1;
    if (depth > MAX_DEPTH) throw new Error("The tables of the file are nested too deeply.");
    for (let key = readValue(); key !== undefined; key = readValue()) {
      if (isArray) table.push(key);
      else table[key] = readValue();
    }
    depth -= 1;
    return table;
  };

  /** Undefined: the end of a table. */
  function readValue() {
    const type = view.getUint8(at);
    at += 1;
    if (type === end) return undefined;
    switch (type) {
      case TABLE:
      case ARRAY:
        return readTable(type === ARRAY);
      case TRUE:
        return true;
      case FALSE:
        return false;
      case NUMBER:
        return readNumber();
      case VECTOR:
        return `[${readTriple()}]`;
      case ANGLE:
        return `{${readTriple()}}`;
      case LONG_STRING:
        return readLongString();
      case REFERENCE: {
        at += 2;
        const table = tables[view.getInt16(at - 2, true) - 1];
        if (revision === 4) tables.push(null); // it counts references too
        return table ?? {};
      }
      default:
        return readString(type);
    }
  }
  return readValue();
}

/** Line ends in these files are those of Windows, whatever they stand for. Apart from that they are of revision 4. */
function convertRevision3(bytes) {
  const letters = toLetters(bytes).split(/\r\r\n\t\r\n|\r\n\t\n/).map((part) => part.replaceAll("\r\n", "\n")).join(CHECK);
  return fromLetters(`${SIGNATURE}\x04${letters.slice(SIGNATURE.length + 1)}`);
}

/**
 * @param {Uint8Array} bytes
 * @returns {object} Entities, Constraints, HeadEnt, Description
 */
export function decodeDupe(bytes) {
  if (!isDupeFile(bytes)) throw new Error("This is not an AdvDupe2 file.");
  if (isOldDupeFile(bytes)) return decodeOldDupe(bytes);
  const revision = bytes[4];
  if (revision === 3) return decodeDupe(convertRevision3(bytes));
  if (revision !== 4 && revision !== 5) {
    throw new Error(`AdvDupe2 files of revision ${revision} are not supported. Save it again in the game.`);
  }
  const infoEnd = bytes.indexOf(2, 6);
  if (infoEnd === -1 || readInfo(bytes, infoEnd).check !== CHECK) throw new Error(DAMAGED);
  const packed = bytes.subarray(infoEnd + 2);
  // Notepad writes spaces instead of zeros, and this one is in every header of LZMA
  if (packed[1] === 0x20) throw new Error(DAMAGED);
  try {
    return readTables(decompressLzma(packed, MAX_SIZE), revision);
  } catch (err) {
    throw new Error(`Cannot read the AdvDupe2 file: ${err.message}`, { cause: err });
  }
}

/** util.JSONToTable makes numbers of the keys that look like numbers. */
function parseKey(key) {
  const number = Number(key);
  return String(number) === key ? number : key;
}

function writeTables(root) {
  let bytes = new Uint8Array(1 << 16);
  let view = new DataView(bytes.buffer);
  let at = 0;

  const reserve = (length) => {
    if (at + length <= bytes.length) return;
    const bigger = new Uint8Array(Math.max(bytes.length * 2, at + length));
    bigger.set(bytes);
    bytes = bigger;
    view = new DataView(bytes.buffer);
  };
  const writeByte = (byte) => {
    reserve(1);
    bytes[at++] = byte;
  };
  const writeNumber = (number) => {
    reserve(8);
    view.setFloat64(at, number, true);
    at += 8;
  };
  const writeString = (text) => {
    const triple = VECTOR_TEXT.exec(text)?.slice(1).filter((part) => part !== undefined).map(Number);
    if (triple && !triple.some(Number.isNaN)) {
      writeByte(text[0] === "[" ? VECTOR : ANGLE);
      triple.forEach(writeNumber);
      return;
    }
    const encoded = encodeByteText(text);
    if (encoded.length < END) {
      writeByte(encoded.length);
    } else {
      writeByte(LONG_STRING);
      reserve(4);
      view.setUint32(at, encoded.length, true);
      at += 4;
    }
    reserve(encoded.length);
    bytes.set(encoded, at);
    at += encoded.length;
  };
  const writeValue = (value) => {
    if (typeof value === "number") {
      writeByte(NUMBER);
      writeNumber(value);
    } else if (typeof value === "boolean") {
      writeByte(value ? TRUE : FALSE);
    } else if (typeof value === "string") {
      writeString(value);
    } else if (Array.isArray(value)) {
      writeByte(ARRAY);
      value.forEach(writeValue);
      writeByte(END);
    } else {
      writeByte(TABLE);
      for (const [key, item] of Object.entries(value)) {
        writeValue(parseKey(key));
        writeValue(item);
      }
      writeByte(END);
    }
  };
  writeValue(root);
  return bytes.subarray(0, at);
}

/** Who made a dupe and when, see AdvDupe2.GenerateDupeStamp(). */
function createStamp(date) {
  const format = (options) => new Intl.DateTimeFormat("en-US", options).format(date);
  const day = String(date.getDate()).padStart(2, "0");
  const offset = -date.getTimezoneOffset();
  const pad = (number) => String(Math.floor(number)).padStart(2, "0");
  return {
    name: "e2_js",
    date: `${day} ${format({ month: "long" })} ${date.getFullYear()}`,
    time: format({ hour: "2-digit", minute: "2-digit", hour12: true }).replace(/\s/g, " "),
    timezone: `${offset < 0 ? "-" : "+"}${pad(Math.abs(offset) / 60)}${pad(Math.abs(offset) % 60)}`
  };
}

/**
 * @param {object} dupe see decodeDupe()
 * @returns {Uint8Array} a file for data/advdupe2 of the game
 */
export function encodeDupe(dupe, date = new Date()) {
  const tables = writeTables(dupe);
  if (tables.length > MAX_SIZE) throw new Error("There is too much data for AdvDupe2: the game takes up to 32 MB.");
  const packed = compressLzma(tables);
  const info = Object.entries({ ...createStamp(date), size: packed.length, check: CHECK });
  const header = textEncoder.encode(
    `${SIGNATURE}${String.fromCharCode(REVISION)}\n${info.flat().join("\x01")}\x01\x02\n`
  );
  const bytes = new Uint8Array(header.length + packed.length);
  bytes.set(header);
  bytes.set(packed, header.length);
  return bytes;
}
