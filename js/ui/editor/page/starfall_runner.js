// js/ui/editor/page/starfall_runner.js
// The same as e2_runner.js for Starfall: a chip that is in no circuit. Every start makes a new one, and a stop removes it from the world with all
// that it has made there.

import { CircuitWorld } from "../../../circuit/circuit_world.js";
import { StarfallProcessorEntity } from "../../../entities/starfall_processor.js";
import { createStarfallHelper } from "../assist/starfall_helper.js";
import { createChecker, findErrorPlace, shortenError } from "../starfall/chip_errors.js";
import { collectFiles } from "../starfall/include_files.js";
import { readLimitWarnings } from "../starfall/limit_warnings.js";

const { className } = StarfallProcessorEntity;

/**
 * @param {object} options
 * @param {object} options.registry its world is that of the chip
 * @param {import("../../../starfallex/starfall.js").Starfall} options.starfall
 * @param {string} options.requestId see CodeRunner
 * @param {(path: string) => Promise<string|null>} options.readFile the code of a file with changes that are not saved, null: there is none
 * @param {() => Promise<string[]>} options.listFiles paths of all files
 * @param {(url: string) => Promise<string>} options.loadCode a code from the Internet that a file includes
 * @param {(text: string) => void} options.onError the running chip has stopped with it. Starfall writes errors of chips into the console by itself
 * @returns {import("./e2_runner.js").CodeRunner}
 */
export function createStarfallRunner({ registry, starfall, requestId, readFile, listFiles, loadCode, onError }) {
  const world = new CircuitWorld(new Map([[className, StarfallProcessorEntity]]), { e2: { registry }, starfall });
  let chip = null; // null: nothing was started, or it was stopped
  let isStarting = false;

  /** The error of the chip, with the functions that have led to it. */
  const getError = () => [chip.lastError, chip.lastTraceback].filter(Boolean).join("\n");
  world.subscribe(({ type, entity }) => {
    if (type === "entity:error" && entity === chip && !isStarting) onError(getError());
  });

  function stop() {
    isStarting = false;
    if (chip) world.removeEntity(chip.id);
    chip = null;
  }

  return {
    names: null,
    helper: createStarfallHelper(),
    checker: createChecker(starfall),
    readsSavedFiles: false,
    requestId,
    get chipName() { return chip?.gateName ?? ""; },
    get isRunning() { return Boolean(chip?.valid && !isStarting && !chip.lastError); },
    get isStarting() { return isStarting; },

    async run(code, { entryFile, isOld, onWebFiles = () => {}, onCompiled }) {
      stop();
      isStarting = true;
      try {
        const paths = await listFiles();
        const { files, web } = await collectFiles(entryFile, code, { read: readFile, list: () => paths, load: loadCode });
        if (isOld()) return;
        onWebFiles(new Map(Array.from(web, ([path, url]) => [path, { url, code: files[path] }])));
        const warnings = await readLimitWarnings(files, entryFile); // not later: nobody would hear of an error meanwhile
        if (isOld()) return;
        const entity = await world.spawnEntity(className, { config: { files, mainFile: entryFile }, deferCompile: true });
        if (isOld()) return void world.removeEntity(entity.id);
        chip = entity;
        await entity.compile(world).catch(() => {}); // see lastError
        if (isOld()) return;
        if (chip.lastError) throw Object.assign(new Error(getError()), { isPrinted: chip.starfall !== null });
        onCompiled({ warnings, compileTime: null });
      } finally {
        if (!isOld()) isStarting = false;
      }
    },

    stop,
    describeLoad: () => chip.describeCpu(),
    findErrorPlace,
    shortenError: (text) => shortenError(text.split("\n")[0]),
    outputs: {},
    updateOutputs() {}
  };
}
