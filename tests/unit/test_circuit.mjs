// A circuit without a page for the tests.
import { readFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { CircuitWorld } from "../../js/circuit/circuit_world.js";

const EXAMPLES = new URL("../../samples/expression2/", import.meta.url);

export const loadExample = (path) =>
  readFile(new URL(/\.txt$/i.test(path) ? path : `${path}.txt`, EXAMPLES), "utf8");

/**
 * @param {Record<string, string>|((path: string) => Promise<string>)} [files] scripts for #include and remoteUpload()
 * @param {Map<string, Function>} [entityClasses]
 */
export function createTestCircuit(files = {}, entityClasses = ENTITY_CLASSES) {
  const registry = createCoreRegistry();
  const loadInclude = async (key, _entryFile, path) => {
    if (typeof files === "function") return files(path || key);
    if (!Object.hasOwn(files, key)) throw new Error(`No file ${key}`);
    return files[key];
  };
  const world = new CircuitWorld(entityClasses, { e2: { registry, loadInclude } });
  return {
    registry,
    world,
    spawnChip: (code) => world.spawnEntity("gmod_wire_expression2", { config: { code } }),
    step(ms = 15) {
      registry.world.clock.step(ms);
    },
    /** Lets everything happen that E2 does after an execution: in the next tick, and with files. */
    async settle() {
      registry.world.clock.step(15);
      await wait(30);
    }
  };
}
