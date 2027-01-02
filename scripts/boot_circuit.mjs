// Runs a circuit with a computer without a browser: loads the world, sits down at the
// keyboard, presses the first button (the power) and prints what the EGP screen shows
// every time it changes. Time is simulated, so a minute takes a few seconds.
//   node scripts/boot_circuit.mjs [world.json] [seconds] [--lua]
// --lua: the chips run the original code of Wiremod (npm run fetch-wire). At the end it says how long a tick has taken.
//   node scripts/boot_circuit.mjs nodes/bios_with_egp_cd.json 60
import { readdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createCoreRegistry } from "../js/expression2/core/init.js";
import { ENTITY_CLASSES } from "../js/entities/index.js";
import { CONTRAPTION_CLASSES } from "../js/contraptions/index.js";
import { importBlueprint } from "../js/circuit/blueprint.js";
import { CircuitWorld } from "../js/circuit/circuit_world.js";
import { Wiremod } from "../js/wiremod/wiremod.js";

const TICK_MS = 15;
const SAMPLES = new URL("../samples/expression2/", import.meta.url);

const [file = "nodes/bios_with_egp_cd.json", seconds = "60"] = process.argv.slice(2).filter((arg) => arg !== "--lua");
const isLua = process.argv.includes("--lua");

let time = 0;
const registry = createCoreRegistry();

function loadSample(key, path) {
  const name = path || key;
  return readFile(new URL(name.endsWith(".txt") ? name : `${name}.txt`, SAMPLES), "utf8");
}

const WIREMOD = new URL("../external/wiremod/", import.meta.url);
const wiremod = isLua ? new Wiremod({
  world: registry.world,
  loadLua: async () => (await import(new URL("../external/lua51/lua51.mjs", import.meta.url))).default,
  loadScripts: async () => new Map(readdirSync(WIREMOD, { recursive: true }).filter((name) => name.endsWith(".lua"))
    .map((name) => name.replaceAll("\\", "/")).map((name) => [name, readFileSync(new URL(name, WIREMOD), "utf8")])),
  onPrint: () => {},
  onError: (text) => console.error(text)
}) : null;

const world = new CircuitWorld(new Map([...ENTITY_CLASSES, ...CONTRAPTION_CLASSES]), {
  wiremod,
  e2: { registry, loadInclude: (key, _entry, path) => loadSample(key, path) }
});

const { importedCount, errors } = await importBlueprint(world, await readFile(file, "utf8"));
console.log(`${file}: ${importedCount} entities`, errors?.length ? errors : "");

const entities = [...world.entities.values()];
const chips = entities.filter((entity) => entity.className === "gmod_wire_expression2");
const screen = entities.find((entity) => String(entity.className).includes("egp"));
const keyboard = entities.find((entity) => entity.id.includes("keyboard"));
const power = entities.find((entity) => entity.id.includes("button"));

async function run(ms) {
  for (let passed = 0; passed < ms; passed += TICK_MS) {
    time += TICK_MS;
    registry.world.clock.step(TICK_MS);
    await new Promise((resolve) => setImmediate(resolve));
    const broken = chips.find((chip) => chip.lastError);
    if (broken) throw new Error(`${world.getDisplayName(broken)}: ${broken.lastError}`);
  }
}

const READ_SCREEN = `local texts = {} for _, object in ipairs(Entity(...).RenderTable) do texts[#texts + 1] = object.text end return table.concat(texts, "\\n")`;
const readScreen = () => (isLua ? wiremod.client.run(READ_SCREEN, "=screen", screen.entIndex)[0]
  : screen.RenderTable.map((object) => object.text).filter(Boolean).join("\n"));

let exitCode = 0;
try {
  if (!screen || !power) throw new Error("The circuit needs an EGP screen and a button");
  await run(500);
  keyboard?.playerAttach(world);
  power.pressDown(world);
  await run(100);
  power.pressUp(world);

  const start = performance.now();
  let shown = "";
  for (const end = time + Number(seconds) * 1000; time < end; ) {
    await run(60);
    const text = readScreen();
    if (text !== shown) console.log(`\n--- ${(time / 1000).toFixed(2)} s\n${text}`);
    shown = text;
  }
  if (isLua) console.log(`\n${((performance.now() - start) / (Number(seconds) * 1000 / TICK_MS)).toFixed(2)} ms for a tick of ${TICK_MS} ms`);
} catch (err) {
  console.error(`\nStopped at ${(time / 1000).toFixed(2)} s: ${err.message}`);
  exitCode = 1;
}
process.exit(exitCode);
