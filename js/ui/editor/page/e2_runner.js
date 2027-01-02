// js/ui/editor/page/e2_runner.js
// The E2 chip of the editor page, and the tabs of the output that only E2 has: variables, tokens and AST.

import { compileProgram, readProgram } from "../../../expression2/base/program.js";
import { VariantLookup } from "../../../expression2/base/tokenizer.js";
import { Chip } from "../../../expression2/chip/chip.js";
import { describeLoad } from "../../../expression2/chip/quotas.js";
import { isEntityValue, luaEntityToString } from "../../../world/tostring.js";
import { createE2Helper } from "../assist/e2_helper.js";
import { findErrorPlace, formatMappedError, listWarnings, shortenError } from "../expression2/compiler_messages.js";
import { JsonView } from "./json_view.js";

/**
 * What the editor page has to know of a chip. starfall_runner.js is the same for Starfall, switched_runner.js for E2 in both ways.
 * @typedef {object} CodeRunner
 * @property {object|null} names see CodeEditor
 * @property {{ completion: object, open: Function }} helper
 * @property {any} checker see ChangedChip in ../languages/e2_dupes.js
 * @property {boolean} readsSavedFiles the chip reads the files that it includes as they are saved, not as they are in their tabs
 * @property {string} requestId by which the window "Web Request" knows the chip
 * @property {string} chipName what the running chip calls itself, "": nothing
 * @property {boolean} isRunning
 * @property {boolean} isStarting it takes a while
 * @property {(code: string, options: RunOptions) => Promise<void>} run instead of what runs now. It fails with the text of an error, isPrinted
 *   of it: the console has it already
 * @property {() => void} stop
 * @property {() => string[]} describeLoad how much the running chip uses
 * @property {(text: string) => { file: string, line: number, column: number }|null} findErrorPlace
 * @property {(text: string) => string} shortenError
 * @property {Record<string, { text: string, clear: () => void }>} outputs further tabs of the output by their names
 * @property {() => void} updateOutputs one of them can be seen now
 */
/**
 * @typedef {object} RunOptions
 * @property {string} entryFile how errors call the code
 * @property {() => boolean} isOld the user has stopped it or started another one meanwhile
 * @property {(includes: Map<string, string>) => void} onIncludes codes of the included files
 * @property {(files: Map<string, { url: string, code: string }>) => void} [onWebFiles] included files from the Internet by their paths: no file here has them
 * @property {(result: { warnings: object[], compileTime: number }) => void} onCompiled it has no mistakes and runs next, compileTime: ms
 */

const CHIP_ID = "editor:main";

/** Variables and programs as JSON, whatever is in them. */
export function safeStringify(value, space = 2) {
  const seen = new WeakSet();
  try {
    const out = JSON.stringify(
      value,
      (_key, val) => {
        if (val instanceof Map) return Object.fromEntries(val.entries());
        if (val instanceof Set) return Array.from(val.values());
        if (typeof val === "bigint") return val.toString();
        if (typeof val === "function") return `[Function ${val.name || "anonymous"}]`;
        if (val && typeof val === "object") {
          if (isEntityValue(val)) return luaEntityToString(val); // the whole world hangs on it
          if (seen.has(val)) {
            const tag = val.id !== undefined ? `#${val.id}` : val.constructor?.name || "Object";
            return `[Circular ${tag}]`;
          }
          seen.add(val);
        }
        return val;
      },
      space
    );
    return out ?? String(value);
  } catch (err) {
    return `[Unserializable: ${err?.message || String(err)}]`;
  }
}

function getErrorText(err, lineMap) {
  try {
    return formatMappedError(err, lineMap);
  } catch {
    return err?.message || err?.stack || String(err);
  }
}

/**
 * @param {object} options
 * @param {object} options.registry the functions of E2 with their world
 * @param {(path: string) => Promise<string>} options.loadInclude @param {Map<string, string>} options.includeCache see readProgram()
 * @param {(name: string) => HTMLElement} options.getView element of a tab of the output
 * @param {(name: string) => boolean} options.isShown can this tab be seen?
 * @param {(chip: Chip) => void} options.onPrinted it may have written something, see ConsoleLog.takePrinted()
 * @param {(text: string) => void} options.onError the running chip has stopped with it
 * @returns {CodeRunner}
 */
export function createE2Runner({ registry, loadInclude, includeCache, getView, isShown, onPrinted, onError }) {
  const outputs = Object.fromEntries(["vars", "tokens", "ast"].map((name) => [name, new JsonView(getView(name))]));
  let program = null; // the last one without mistakes
  let isUpdatePlanned = false;

  const chip = new Chip(registry, {
    id: CHIP_ID,
    onExecuted: () => {
      onPrinted(chip);
      updateVars();
    },
    onError: (err) => {
      onPrinted(chip); // what it has printed before the error
      onError(getErrorText(err, chip.program.lineMap));
    }
  });

  /** Shows the variables of the chip if their tab is open, once for all executions until the next frame. */
  function updateVars() {
    if (isUpdatePlanned || !isShown("vars")) return;
    isUpdatePlanned = true;
    requestAnimationFrame(() => {
      isUpdatePlanned = false;
      if (chip.context) outputs.vars.show(safeStringify(chip.vars));
    });
  }

  /** Tokens and AST of a big program are long texts, so they are only made for who looks at them. */
  function showProgram() {
    const { tokens, ast } = program ?? {};
    if (tokens && isShown("tokens")) {
      outputs.tokens.show(safeStringify(tokens.map(({ variant, value, trace, whitespaced }) => ({
        variant: VariantLookup[variant] || variant, value, trace, whitespaced
      }))));
    }
    if (ast && isShown("ast")) outputs.ast.show(safeStringify(ast));
  }

  return {
    names: registry,
    helper: createE2Helper(),
    checker: registry,
    readsSavedFiles: true,
    requestId: CHIP_ID,
    isStarting: false,
    get chipName() { return chip.entity?.gateName ?? ""; },
    get isRunning() { return chip.isRunning; },

    async run(code, { entryFile, isOld, onIncludes, onCompiled }) {
      const startMs = performance.now();
      let lineMap = [];
      chip.stop();
      program = null;
      try {
        const read = await readProgram(code, registry, { entryFile, loadInclude, includeCache });
        if (isOld()) return;
        onIncludes(read.includeSources);
        ({ lineMap } = read);
        compileProgram(read, registry);
        program = read;
        onCompiled({ warnings: listWarnings(read.warnings), compileTime: performance.now() - startMs });
        chip.upload(read);
      } catch (err) {
        throw new Error(getErrorText(err, lineMap), { cause: err });
      } finally {
        if (!isOld()) showProgram();
      }
    },

    stop: () => chip.stop(),

    describeLoad() {
      const { ops, cpu } = describeLoad(chip.context);
      return [ops, cpu];
    },

    findErrorPlace,
    shortenError,
    outputs,
    updateOutputs() {
      updateVars();
      showProgram();
    }
  };
}
