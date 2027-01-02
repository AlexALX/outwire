// js/expression2/base/program.js
// Makes a program of the code of a chip: all stages, from the text to the script.

import { normalizeTypeId } from "../../wire/types.js";
import { compile } from "./compiler.js";
import { parseProgram } from "./parser.js";
import { preprocess, PreProcessor } from "./preprocessor.js";

/**
 * @typedef {object} Program
 * @property {string} entryFile
 * @property {string} name "@name" of the code, "" without one
 * @property {object} meta directives of the code, those of its include files are in it after compileProgram()
 * @property {{ code: string, buffer: string, includeFiles: Record<string, string> }} source the code as it was
 *   given, the same after the preprocessor, and its include files by path: ENT.original, ENT.buffer, ENT.inc_files
 * @property {Array<{ name: string, type: string }>} inputs of the code and its include files, type: its id
 * @property {Array<{ name: string, type: string }>} outputs
 * @property {Array<{ name: string, type: string }>} persist
 * @property {Record<string, string>} includeSources include files after the preprocessor, by path
 * @property {object} includeMeta directives of the include files, by path
 * @property {object[]} lineMap file and line of every line of source.buffer
 * @property {Array<{ message: string, trace: { startLine: number, startCol: number } }>} warnings about the code,
 *   those of its include files are only counted. One about a variable that comes from such a file has the `file` in its trace.
 *   compileProgram() adds the most of them
 *
 * Since compileProgram():
 * @property {object[]} tokens
 * @property {object} ast
 * @property {(context: object) => void} script the main code
 * @property {Record<string, Record<string, Function>>} registeredEvents handlers: event -> file -> function
 */

/** Variables of a directive ("inputs", "outputs", "persist") in all files, each of them once. */
function getVariables(metas, directive) {
  const variables = new Map();
  for (const { [directive]: group } of metas) {
    for (const [i, name] of (group?.names ?? []).entries()) {
      if (!variables.has(name)) variables.set(name, { name, type: normalizeTypeId(group.types[i]) || "n" });
    }
  }
  return [...variables.values()];
}

/**
 * The name and the ports of a code by its header alone, also if the code has errors.
 * @param {string} code
 * @returns {{ name: string, inputs: Array<{ name: string, type: string }>, outputs: Array<{ name: string, type: string }> }}
 */
export function readHeader(code) {
  const [meta] = new PreProcessor().Process(code);
  return { name: meta.name || "", inputs: getVariables([meta], "inputs"), outputs: getVariables([meta], "outputs") };
}

/** Outputs and persist variables of a code by its header alone. @returns {Array<{ name: string, type: string }>} */
export function readVariables(code) {
  const [meta] = new PreProcessor().Process(code);
  return ["outputs", "persist"].flatMap((directive) => getVariables([meta], directive));
}

/**
 * First half: headers and include files, that is all what is known of a code before it is compiled.
 * @param {string} code
 * @param {object} registry the functions of E2, from createCoreRegistry()
 * @param {object} [options]
 * @param {string} [options.entryFile] how errors call the code
 * @param {(key: string, entryFile: string, path: string) => string|Promise<string>} [options.loadInclude]
 *   gives the code of an include file
 * @param {Map<string, string>} [options.includeCache] files that loadInclude has brought, for many programs
 * @returns {Promise<Program>}
 */
export async function readProgram(code, registry, { entryFile = "main.txt", loadInclude, includeCache } = {}) {
  const prep = await preprocess(code, { entryFile, knownFuncs: registry.functions, loadInclude, includeCache });
  const metas = [prep.meta, ...Object.values(prep.includeMeta)];
  return {
    entryFile,
    name: prep.meta.name || "",
    meta: prep.meta,
    source: { code, buffer: prep.source, includeFiles: prep.includeFiles },
    inputs: getVariables(metas, "inputs"),
    outputs: getVariables(metas, "outputs"),
    persist: getVariables(metas, "persist"),
    includeSources: prep.includeSources,
    includeMeta: prep.includeMeta,
    lineMap: prep.lineMap,
    warnings: prep.warnings
  };
}

function parseIncludes({ includeSources, includeMeta }) {
  const includes = Object.create(null);
  for (const [path, code] of Object.entries(includeSources)) {
    try {
      const { ast, deltaVars } = parseProgram(code, { entryFile: path });
      includes[path] = [ast, null, deltaVars, { directives: includeMeta[path] }];
    } catch (err) {
      throw new Error(`(${path}) ${err.message}`, { cause: err }); // as ENT:PrepareIncludes()
    }
  }
  return includes;
}

/**
 * Second half: adds the tokens, the AST and the script to a program of readProgram().
 * @param {Program} program
 * @returns {Program} the same one
 */
export function compileProgram(program, registry) {
  const { entryFile, meta, source } = program;
  const { ast, deltaVars, tokens, warnings } = parseProgram(source.buffer, { entryFile });
  const includes = parseIncludes(program);
  const compiled = compile(ast, { directives: meta, dvars: deltaVars, includes, registry, meta, entryFile });
  const { script, registeredEvents } = compiled;
  return Object.assign(program, {
    tokens, ast, script, registeredEvents, warnings: [...program.warnings, ...warnings, ...compiled.warnings]
  });
}

/** Both halves at once, see readProgram() for the options. */
export async function createProgram(code, registry, options = {}) {
  return compileProgram(await readProgram(code, registry, options), registry);
}
