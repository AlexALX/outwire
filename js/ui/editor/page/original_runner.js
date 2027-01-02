// js/ui/editor/page/original_runner.js
// The same as e2_runner.js with the original code of Wiremod, see js/wiremod/. Every start makes a new chip, as starfall_runner.js does it. It only loads
// when the user wants it: createSwitchedRunner() has both, and is what the page knows.

import { WireExpression2Entity } from "../../../entities/gmod_wire_expression2.js";
import { CircuitWorld } from "../../../circuit/circuit_world.js";
import { describeLoad, getQuotas } from "../../../expression2/chip/quotas.js";
import { removeSpawned } from "../../../world/spawned.js";
import { listWarnings } from "../expression2/compiler_messages.js";

const { className } = WireExpression2Entity;
const VARS_INTERVAL = 250; // ms of the world, to read them from Lua takes a while

/**
 * @param {object} options
 * @param {object} options.registry its world is that of the chip
 * @param {import("../../../wiremod/wiremod.js").Wiremod} options.wiremod
 * @param {(path: string) => Promise<string>} options.loadInclude @param {Map<string, string>} options.includeCache see readProgram()
 * @param {(vars: Record<string, any>) => void} options.showVars
 * @param {() => boolean} options.isVarsShown can somebody see them?
 * @param {(text: string) => void} options.onError the running chip has stopped with it
 */
export function createOriginalRunner({ registry, wiremod, loadInclude, includeCache, showVars, isVarsShown, onError }) {
  const { clock, entities } = registry.world;
  const world = new CircuitWorld(new Map([[className, WireExpression2Entity]]), {
    e2: { registry, loadInclude: (key) => loadInclude(key), includeCache }, wiremod
  });
  const quotas = getQuotas(registry); // their convars with our descriptions, before Lua makes them
  const { circuit } = entities; // the E2 of this project has none on this page
  let chip = null; // null: nothing was started, or it was stopped
  let isStarting = false;
  let sinceVars = 0;

  world.subscribe(({ type, entity }) => {
    if (type === "entity:error" && entity === chip && !isStarting) onError(chip.lastError);
  });
  const isRunning = () => Boolean(chip?.valid && !isStarting && chip.chip.isRunning);

  function updateVars() {
    sinceVars = 0;
    if (isRunning() && isVarsShown()) showVars(wiremod.readAllVariables(chip));
  }
  clock.onThink((deltaMs) => {
    sinceVars += deltaMs;
    if (sinceVars >= VARS_INTERVAL) updateVars();
  });

  function stop() {
    isStarting = false;
    if (chip) world.removeEntity(chip.id);
    chip = null;
  }

  return {
    get chipName() { return chip?.shownName ?? ""; },
    get isRunning() { return isRunning(); },
    get isStarting() { return isStarting; },

    /** See CodeRunner. */
    async run(code, { entryFile, isOld, onIncludes, onCompiled }) {
      stop();
      isStarting = true;
      entities.circuit = circuit;
      try {
        await wiremod.start();
        if (isOld()) return;
        const entity = await world.spawnEntity(className, { config: { code, codeFile: { path: entryFile } }, deferCompile: true });
        if (isOld()) return void world.removeEntity(entity.id);
        chip = entity;
        await entity.compile(world).catch(() => {}); // see lastError
        if (isOld()) return;
        onIncludes(entity.includeFiles);
        const { lastError } = entity;
        if (!lastError || lastError.startsWith("[E2 Error]")) { // it has compiled. The chip does not keep its warnings, so that is done once more
          const startMs = performance.now(), warnings = listWarnings(entity.chip.readWarnings());
          onCompiled({ warnings, compileTime: performance.now() - startMs });
        }
        if (lastError) throw new Error(lastError);
      } finally {
        if (!isOld()) isStarting = false;
      }
      updateVars();
    },

    stop,
    describeLoad() {
      const { ops, cpu } = describeLoad({ ...chip.chip.load, quotas });
      return [ops, cpu];
    },
    updateOutputs: updateVars,

    /** Frees the memory of Lua, the next start begins anew. */
    close() {
      stop();
      wiremod.close();
      removeSpawned(registry.world);
      entities.circuit = null;
    }
  };
}
