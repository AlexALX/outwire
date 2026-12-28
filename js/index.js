// js/index.js
// E2 for other projects, the only file that they have to import. It works in Node and in browsers.
//
//   import { createE2 } from "./js/index.js";
//   const e2 = createE2();
//   const chip = await e2.createChip(`@outputs Count\ninterval(1000) Count++ print("Count: " + Count)`);
//   e2.start();

import { createProgram } from "./expression2/base/program.js";
import { createChip } from "./expression2/chip/chip.js";
import { getQuotas } from "./expression2/chip/quotas.js";
import { createCoreRegistry } from "./expression2/core/init.js";

// Makers of values for inputs: arrays, tables, vectors and angles
export { createE2Table } from "./wire/types.js";
export { toE2Array } from "./wire/wirelib.js";
export { Angle } from "./world/angle.js";
export { makeVec, makeVec2, makeVec4 } from "./world/vector.js";

/**
 * A world with E2 in it. Chips of one world see each other, different worlds share nothing.
 * @param {object} [options] these ones and all of createCoreRegistry(): sound, files, http, tickIntervalMs...
 *   Without them there is no sound, files are only kept in memory and HTTP requests fail
 * @param {(key: string, entryFile: string, path: string) => string|Promise<string>} [options.loadInclude]
 *   gives the code of a file for #include
 * @param {(text: string) => void} [options.onPrint] what chips write to the chat
 * @param {(err: Error) => void} [options.onError] a chip has stopped with an error. That of its first run
 *   comes from createChip() instead
 */
export function createE2({
  loadInclude,
  onPrint = (text) => console.log(text),
  onError = (err) => console.error(err.message),
  ...options
} = {}) {
  const registry = createCoreRegistry(options);
  const { world } = registry;
  const { clock } = world;
  world.chat.subscribeOutput(({ text }) => onPrint(text));
  getQuotas(registry); // so their convars exist from the start

  return {
    /** The functions, types and events of E2, for editors and for whoever adds some. */
    registry,
    /** Players, entities, chat, convars and the clock. */
    world,

    /**
     * A new chip that runs this code. Rejects if the code has an error or fails in its first run.
     * - chip.vars: its variables by their names
     * - chip.ports.setInput(name, value): gives an input a value and executes the chip
     * - chip.entity: what other chips see of it, for example as a wirelink
     * - chip.upload(await e2.createProgram(code)): new code for the same chip
     * - chip.remove()
     * @param {string} code
     * @param {object} [chipOptions] those of createChip() in expression2/chip/chip.js
     * @returns {Promise<import("./expression2/chip/chip.js").Chip>}
     */
    createChip: (code, chipOptions = {}) => createChip(code, registry, { loadInclude, onError, ...chipOptions }),

    /** Compiles a code without running it. Rejects if it has an error. */
    createProgram: (code, programOptions = {}) => createProgram(code, registry, { loadInclude, ...programOptions }),

    /** Lets time pass, one tick of the world: timers, events... For tests and for games with their own loop. */
    step: (ms = clock.tickIntervalMs) => clock.step(ms),

    /** Makes time pass by itself until stop(). */
    start: () => clock.start(),
    stop: () => clock.stop()
  };
}
