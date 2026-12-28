// Blueprint file format: optional info block (name / author / version), JSON
// text layout, optional compression as a zip file and the generated download file name.

import { createZip, isZip, readZip } from "../libs/zip.js";

const INFO_FIELDS = ["name", "author", "version"];

// Objects/arrays nested deeper than this are written on one line: an entity's
// config values, E2 variables and DHDD memory stay compact, while the file
// itself (entities, wires, fields of an entity) stays readable and diffable.
const PRETTY_DEPTH = 4;

/** Trimmed, non-empty info fields only ({} when there are none). */
export function normalizeBlueprintInfo(raw) {
  const info = {};
  if (!raw || typeof raw !== "object") return info;
  for (const key of INFO_FIELDS) {
    const value = raw[key];
    if (typeof value !== "string" && typeof value !== "number") continue;
    const text = String(value).trim();
    if (text) info[key] = text;
  }
  return info;
}

/** File name without the blueprint extensions (.json, .zip). */
export function stripBlueprintExtension(fileName) {
  return String(fileName ?? "").replace(/(\.json)?(\.zip)?$/i, "");
}

/** Text without the characters that file names cannot have. */
export function toFileNamePart(text) {
  return String(text ?? "")
    .trim()
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "")
    .replace(/\s+/g, "_");
}

/**
 * Download file name: "<name>_v<version>", else the fallback name (e.g. the
 * imported file), else "circuit_world"; ".json" or ".zip" is appended. A name
 * can have folders before it: "Power/Boost".
 */
export function blueprintFileName(info = {}, { compress = false, fallback = "" } = {}) {
  const name = toFileNamePart(String(info.name ?? "").split("/").pop());
  const rawVersion = toFileNamePart(info.version);
  const version = rawVersion && !/^v/i.test(rawVersion) ? `v${rawVersion}` : rawVersion;
  const base =
    [name, version].filter(Boolean).join("_") ||
    toFileNamePart(stripBlueprintExtension(fallback)) ||
    "circuit_world";
  return `${base}${compress ? ".zip" : ".json"}`;
}

/** Makes sure a user-typed file name ends with the right extension. */
export function withBlueprintExtension(fileName, { compress = false } = {}) {
  const base = toFileNamePart(stripBlueprintExtension(fileName)) || "circuit_world";
  return `${base}${compress ? ".zip" : ".json"}`;
}

function stringifyValue(value, depth, indent) {
  if (value === null || typeof value !== "object" || depth >= PRETTY_DEPTH) {
    return JSON.stringify(value) ?? "null";
  }
  if (typeof value.toJSON === "function") {
    return stringifyValue(value.toJSON(), depth, indent);
  }

  const inner = `${indent}  `;
  if (Array.isArray(value)) {
    if (value.length === 0) return "[]";
    const items = value.map((item) =>
      item === undefined || typeof item === "function" ? "null" : stringifyValue(item, depth + 1, inner)
    );
    return `[\n${inner}${items.join(`,\n${inner}`)}\n${indent}]`;
  }

  const entries = [];
  for (const [key, item] of Object.entries(value)) {
    if (item === undefined || typeof item === "function") continue;
    entries.push(`${JSON.stringify(key)}: ${stringifyValue(item, depth + 1, inner)}`);
  }
  if (entries.length === 0) return "{}";
  return `{\n${inner}${entries.join(`,\n${inner}`)}\n${indent}}`;
}

/** JSON text of a blueprint: indented on top, compact for deep values. */
export function stringifyBlueprint(data) {
  return stringifyValue(data, 0, "");
}

/**
 * Blueprint object -> file bytes: UTF-8 JSON, or a zip file with it.
 * @param {object} data
 * @param {{ compress?: boolean, fileName?: string }} [options] fileName: of the zip file, the one in it is called the same
 */
export async function encodeBlueprintFile(data, { compress = false, fileName = "" } = {}) {
  const text = stringifyBlueprint(data);
  return compress ? createZip([{ path: withBlueprintExtension(fileName), content: text }]) : new TextEncoder().encode(text);
}

/** How big the file of a blueprint gets. @returns {Promise<{ json: number, zip: number }>} bytes, without and with compression */
export async function measureBlueprintFile(data) {
  const [json, zip] = await Promise.all([false, true].map((compress) => encodeBlueprintFile(data, { compress })));
  return { json: json.length, zip: zip.length };
}

/** The only .json file in a zip file, wherever it is there. Those that macOS adds have the same extension. */
async function readZippedJson(bytes, options) {
  const found = readZip(bytes, options).filter(({ path }) => /\.json$/i.test(path) && !path.startsWith("__MACOSX/"));
  if (found.length !== 1) throw new Error(`The zip file has ${found.length || "no"} .json files, a blueprint has one`);
  return found[0].read();
}

/**
 * File contents (bytes, Blob or text) -> blueprint JSON text; a zip file is detected.
 * @param {{ maxSize?: number }} [options] maxSize: how many bytes may be unpacked, see readZip()
 */
export async function decodeBlueprintFile(source, options) {
  if (typeof source === "string") return source;
  let bytes;
  if (source instanceof Uint8Array) {
    bytes = source;
  } else if (source instanceof ArrayBuffer) {
    bytes = new Uint8Array(source);
  } else if (typeof source?.arrayBuffer === "function") {
    bytes = new Uint8Array(await source.arrayBuffer());
  } else {
    throw new Error("Unsupported blueprint file contents");
  }

  if (isZip(bytes)) bytes = await readZippedJson(bytes, options);
  return new TextDecoder().decode(bytes);
}
