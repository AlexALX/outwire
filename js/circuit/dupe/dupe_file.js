// js/circuit/dupe/dupe_file.js
// The AdvDupe2 file that a circuit was made of. The circuit keeps it, also when it is saved: a blueprint does not have everything that the
// game needs, so the way back is this file with the changes of the user, see dupe_export.js.

import { decodeBase64, encodeBase64 } from "../../libs/base64.js";
import { readDupeCircuit } from "./dupe_circuit.js";
import { hashBytes } from "../../libs/text_hash.js";

/**
 * @typedef {object} DupeFile
 * @property {string} id the same for the same file. Cards know by it which file they come from, see "gamePlace" in circuit_node.js
 * @property {string} name with its extension
 * @property {Uint8Array} bytes as the user had it, of AdvDupe2 or JSON, see readDupeFile()
 * @property {boolean} withProps are props without wires in the circuit too?
 */

/** @param {{ name: string, bytes: Uint8Array, withProps?: boolean }} file @returns {DupeFile} */
export const createDupeFile = ({ name, bytes, withProps = false }) => ({ id: hashBytes(bytes), name, bytes, withProps });

/** For a blueprint. @param {DupeFile} file */
export const packDupeFile = ({ id, name, bytes, withProps }) => ({ id, name, ...(withProps ? { withProps } : {}), data: encodeBase64(bytes) });

/** @param {any} packed what a blueprint has @returns {DupeFile|null} null: there is none, or it is damaged */
export function unpackDupeFile(packed) {
  if (typeof packed?.data !== "string" || !packed.data) return null;
  try {
    const { id, name, withProps, data } = packed;
    return { id: String(id ?? ""), name: String(name || "circuit.txt"), bytes: decodeBase64(data), withProps: withProps === true };
  } catch {
    return null;
  }
}

/**
 * The circuit of a file, which keeps the file.
 * @param {object} dupe what is in the file, see readDupeFile() @param {{ name: string, bytes: Uint8Array, withProps?: boolean }} source
 * @param {Map<string, Function>} entityClasses
 * @param {string} name of the circuit
 * @returns {{ blueprint: object, summary: import("./dupe_circuit.js").DupeSummary }}
 */
export function readFileCircuit(dupe, source, entityClasses, name) {
  const file = createDupeFile(source), { withProps, id } = file;
  const { blueprint, summary } = readDupeCircuit(dupe, entityClasses, { name, withProps, file: id });
  return { blueprint: { ...blueprint, dupe: packDupeFile(file) }, summary };
}
