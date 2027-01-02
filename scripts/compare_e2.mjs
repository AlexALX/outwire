// Compares the E2 of this project with the original one of Wiremod, which runs in the Lua of the game (e2_original.mjs):
// first all functions and operators (what they return, their cost), then codes: whether they run, what they print, their
// outputs and @persist variables, and their cost. Each code runs for some ticks in a chip of its own, nothing is wired to it.
//   node scripts/compare_e2.mjs                          functions, the E2 tests and the examples
//   node scripts/compare_e2.mjs functions                only functions
//   node scripts/compare_e2.mjs my_code.txt samples/expression2/examples/     only these codes, also those of folders
// Options: --ticks=40, --missing lists functions that are not here, --messages also compares the texts of errors
// It needs "npm run fetch-wire". Both get the same time and the same random numbers. What still differs without
// being a mistake: everything that has the order of pairs() in it, which Lua does not promise (texts of vON, handlers of include files).
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { getFunctionTables } from "../js/expression2/base/function_tables.js";
import { createProgram } from "../js/expression2/base/program.js";
import { Chip } from "../js/expression2/chip/chip.js";
import { createCoreRegistry } from "../js/expression2/core/init.js";
import { isE2Table } from "../js/wire/types.js";
import { isAngle } from "../js/world/angle.js";
import { Entity } from "../js/world/entities.js";
import { isVec, isVec2 } from "../js/world/vector.js";
import { getMissingFiles, OriginalE2 } from "./e2_original.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const SAMPLES = join(ROOT, "samples/expression2");
const USUAL_CODES = ["tests/expression2", "external/tests", "samples/expression2"].map((path) => join(ROOT, path));
const TICK_MS = 15;
const COST_TOLERANCE = 1e-6;
const MAX_TEXT = 160; // of a value in the list of differences

const args = process.argv.slice(2), options = new Map(args.filter((arg) => arg.startsWith("--")).map((arg) => arg.slice(2).split("=")));
const unknown = [...options.keys()].filter((name) => !["ticks", "missing", "messages"].includes(name));
const ticks = Number(options.get("ticks") ?? 40);
const paths = args.filter((arg) => !arg.startsWith("--") && arg !== "functions");
const wantsFunctions = args.includes("functions") || !paths.length, wantsCodes = paths.length > 0 || !args.includes("functions");

const { log } = console;
const fail = (text) => {
  log(text);
  process.exit(2);
};
if (unknown.length || !Number.isInteger(ticks) || ticks < 0) fail(`Unknown option: ${unknown.join(", ") || `ticks=${options.get("ticks")}`}`);
const missingPath = paths.find((path) => !existsSync(path));
if (missingPath) fail(`There is no ${missingPath}`);
const missingFiles = getMissingFiles();
if (missingFiles) fail(missingFiles);

// Values as the same texts that e2_original.mjs makes of those of Lua

const toNumber = (value) => {
  if (!Number.isFinite(value)) return Number.isNaN(value) ? "nan" : value > 0 ? "inf" : "-inf";
  if (value === 0) return "0";
  const [digits, exponent] = value.toExponential(8).split("e"), power = Number(exponent);
  if (power >= -4 && power < 9) return String(Number(value.toPrecision(9)));
  return `${Number(digits)}e${power < 0 ? "-" : "+"}${String(Math.abs(power)).padStart(2, "0")}`; // as "%.9g"
};
const toList = (kind, values) => `${kind}(${values.map(toNumber).join(",")})`;
/** Single bytes over 127 are letters here and special characters in texts of Lua, see js/libs/lua/byte_text.js. */
const unifyBytes = (text) => text.replace(/[\udc80-\udcff]/gu, (byte) => String.fromCharCode(byte.charCodeAt(0) - 0xdc00));
const joinFields = (fields) => fields.sort((a, b) => (a < b ? -1 : 1)).join(",");

/** An array of Lua does not know the types of its values. */
function guessKind(value) {
  if (typeof value === "number") return "n";
  if (typeof value === "string") return "s";
  if (value instanceof Entity) return "e";
  if (isAngle(value)) return "a";
  if (isVec(value)) return "v";
  return isE2Table(value) ? "t" : "?";
}

function describeValue(value, kind, parents = new Set()) {
  if (["e", "xwl"].includes(kind)) return value?.valid ? `e(${value.entIndex})` : "e(none)";
  if (value === undefined || value === null) return "nil";
  const inside = () => new Set(parents).add(value);
  switch (kind) {
    case "n": return toNumber(value);
    case "s": return `"${value}"`;
    case "v": return toList("v", [value.x, value.y, value.z]);
    case "a": return toList("a", [value.p, value.y, value.r]);
    case "xv2": return toList(kind, [value.x, value.y]);
    case "xv4": return toList(kind, [value.x, value.y, value.z, value.w]);
    case "q": return toList(kind, [value.r, value.i, value.j, value.k]);
    case "c": case "m": case "xm2": case "xm4": return toList(kind, [...value]);
    case "r": {
      if (parents.has(value)) return "...";
      const fields = [];
      value.forEach((item, i) => item !== undefined && fields.push(`${i}=${describeValue(item, guessKind(item), inside())}`));
      return `r(${joinFields(fields)})`;
    }
    case "t": {
      if (parents.has(value)) return "...";
      const list = (values, types, toKey) => joinFields(Object.keys(types).map((key) => `${toKey(key)}=${describeValue(values[key], types[key], inside())}`));
      return `t(${list(value.n, value.ntypes, (key) => toNumber(Number(key)))};${list(value.s, value.stypes, (key) => `"${key}"`)})`;
    }
    default: return kind;
  }
}

// Time and random numbers, the same ones for every run

const START_MS = performance.now(), START_DATE = Date.now();
let passedMs = 0, seed = 1;
function resetChance() {
  passedMs = 0;
  seed = 1;
}
function simulateChance() {
  performance.now = () => START_MS + passedMs;
  Date.now = () => START_DATE + passedMs;
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

// Functions

const normalizeSignature = (signature) => signature.replace(/[,\s]/g, "");

/** @returns {number} how many are different */
function compareFunctions(original, registry) {
  const here = new Map(Object.entries(getFunctionTables(registry).entries).map(([key, entry]) => [normalizeSignature(key), entry]));
  const differences = [], missing = new Map();
  const functions = original.listFunctions();
  for (const { signature, ret, cost, extension } of functions) {
    const entry = here.get(normalizeSignature(signature));
    if (!entry) {
      const name = extension || "operators";
      missing.set(name, [...(missing.get(name) ?? []), signature]);
      continue;
    }
    if ((entry.ret || "") !== ret) differences.push(`${signature} returns "${entry.ret || ""}" and not "${ret}"`);
    if (entry.cost !== cost) differences.push(`${signature} costs ${entry.cost} and not ${cost}`);
  }
  // Most operators are there for each type, the first one is enough to find all of them
  for (const [name, list] of Object.entries(Object.groupBy(differences.sort(), (line) => line.slice(0, line.indexOf("("))))) {
    log(`DIFF ${list[0]}${list.length > 1 ? `, and ${list.length - 1} more of ${name}()` : ""}`);
  }
  const groups = [...missing].sort(([a], [b]) => (a < b ? -1 : 1)), count = groups.reduce((sum, [, list]) => sum + list.length, 0);
  log(`functions and operators: ${functions.length} in Wiremod, ${count} of them not here, ${differences.length} differences`);
  log(`  not here: ${groups.map(([name, list]) => `${name} ${list.length}`).join(", ")}`);
  if (options.has("missing")) for (const [name, list] of groups) log(`  ${name}: ${list.sort().join(" ")}`);
  return differences.length;
}

// Codes

const wait = (world) => {
  for (let i = 0; i < ticks; i += 1) {
    passedMs += TICK_MS;
    world.clock.step(TICK_MS);
  }
};
const readCode = (path) => readFileSync(path, "utf8").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
const listCodes = (path) => (statSync(path).isDirectory()
  ? readdirSync(path, { recursive: true }).filter((name) => /\.txt$/i.test(name) && !/\.lua\.txt$/i.test(name)).sort().map((name) => join(path, name))
  : [path]);

/** An #include is looked for in the examples, which are the folder expression2/ of the game, and beside the code. */
function findInclude(key, path, folder) {
  const name = path || key, file = name.endsWith(".txt") ? name : `${name}.txt`;
  const found = [SAMPLES, folder].map((place) => join(place, file)).find((place) => existsSync(place));
  if (!found) throw new Error(`There is no include file ${name}`);
  return readCode(found);
}

/** Wiremod knows an include file by its name as the codes write it, with or without ".txt". */
function nameIncludes(code, files) {
  const named = {};
  for (const text of [code, ...Object.values(files)]) {
    for (const [, name] of text.matchAll(/#include\s+"([^"\n]+)"/g)) {
      const file = files[name.endsWith(".txt") ? name : `${name}.txt`];
      if (file !== undefined) named[name] = file;
    }
  }
  return named;
}

/** The same as OriginalE2.run(), and the include files that the code needs. */
async function runHere(registry, code, folder) {
  const { world } = registry, printed = [], result = { error: "", printed, variables: {}, firstCost: 0, totalCost: 0, includes: {} };
  let program;
  try {
    program = await createProgram(code, registry, { loadInclude: (key, _entry, path) => (result.includes[path || key] = findInclude(key, path, folder)) });
  } catch (err) {
    world.entities.remove(world.entities.createEntity({ className: "gmod_wire_expression2" })); // the original has a chip already: numbers and time stay the same
    wait(world);
    return { ...result, includes: nameIncludes(code, result.includes), error: err.message };
  }
  result.includes = nameIncludes(code, program.source.includeFiles);
  const stopListening = world.chat.subscribeOutput(({ destination, text }) => destination === "chat" && printed.push(text));
  let error = "";
  const chip = new Chip(registry, { ownerId: world.localPlayer.steamId, onError: (err) => (error ||= err.message) });
  const { think } = chip;
  chip.think = function countCost() { // the context forgets its cost when a tick is over
    if (this.context && !this.entity?.error) result.totalCost += this.context.prf;
    return think.call(this);
  };
  try {
    chip.upload(program);
    result.firstCost = chip.context.prf;
  } catch (err) {
    error ||= err.message;
  }
  wait(world); // also after an error, so that the time of both worlds stays the same
  result.totalCost += chip.context.prf;
  if (!error) {
    for (const { name, type } of [...program.outputs, ...program.persist]) result.variables[name] = describeValue(chip.vars[name], type);
  }
  stopListening();
  chip.remove();
  return { ...result, error };
}

const shorten = (text) => (text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}...` : text);
const isSameCost = (a, b) => Math.abs(a - b) <= COST_TOLERANCE * Math.max(1, a, b);
/** "Expression 2 (generic): Runtime error 'text' at line 1, char 2" -> "text" */
const getErrorText = (text) => text.match(/^Expression 2 \(.*?\): (?:\w+ error '(.*)' at line|(.*?)(?: \(at line|$))/s)?.slice(1).find(Boolean) ?? text;

/** @returns {string[]} what is different: here / in Wiremod */
function findDifferences(here, there) {
  const describe = (what, a, b) => `${what}: ${shorten(a)} / ${shorten(b)}`;
  if (Boolean(here.error) !== Boolean(there.error)) return [describe("runs", here.error || "yes", there.error || "yes")];
  const list = [];
  if (here.error) {
    if (options.has("messages") && !here.error.includes(getErrorText(there.error))) list.push(describe("error", here.error, there.error));
    return list;
  }
  const count = Math.max(here.printed.length, there.printed.length);
  for (let i = 0; i < count; i += 1) {
    if (here.printed[i] !== undefined && there.printed[i] !== undefined && unifyBytes(here.printed[i]) === unifyBytes(there.printed[i])) continue;
    list.push(describe(`printed line ${i + 1}`, here.printed[i] ?? "nothing", there.printed[i] ?? "nothing"));
    break; // the others are only moved for the most part
  }
  for (const [name, value] of Object.entries(there.variables)) {
    if (unifyBytes(here.variables[name] ?? "nothing") !== unifyBytes(value)) list.push(describe(name, here.variables[name] ?? "nothing", value));
  }
  if (!isSameCost(here.firstCost, there.firstCost)) list.push(`cost of the first run: ${here.firstCost} / ${there.firstCost}`);
  else if (!isSameCost(here.totalCost, there.totalCost)) list.push(`cost of all ticks: ${here.totalCost} / ${there.totalCost}`);
  return list;
}

/** @returns {Promise<number>} how many codes are different */
async function compareCodes(original, registry, path) {
  const files = listCodes(path);
  let different = 0, failed = 0;
  for (const file of files) {
    const code = readCode(file);
    resetChance();
    const here = await runHere(registry, code, dirname(file));
    resetChance();
    const there = await original.run(code, here.includes, wait);
    const list = findDifferences(here, there);
    if (here.error && there.error) failed += 1;
    if (!list.length) continue;
    different += 1;
    log(`DIFF ${relative(ROOT, file).replaceAll("\\", "/")}\n${list.map((line) => `     ${line}`).join("\n")}`);
  }
  log(`${relative(ROOT, path).replaceAll("\\", "/")}: ${files.length} codes, ${different} different, ${failed} with an error in both`);
  return different;
}

const original = await OriginalE2.start(), registry = createCoreRegistry();
registry.world.clock.timeMs = original.world.clock.timeMs; // curtime() starts when a world is made
simulateChance();
for (const text of original.problems.splice(0)) log(`Wiremod: ${text}`);
console.log = console.warn = console.error = () => {}; // what the codes write themselves
let count = 0;
if (wantsFunctions) count += compareFunctions(original, registry);
if (wantsCodes) {
  if (!wantsFunctions) log("here / in Wiremod");
  for (const path of paths.length ? paths : USUAL_CODES.filter((folder) => existsSync(folder))) count += await compareCodes(original, registry, path);
}
const problems = new Set(original.problems.map((text) => text.split("\n")[0]));
if (problems.size) log(`Lua needs something that is not there:\n${[...problems].slice(0, 20).map((text) => `  ${text}`).join("\n")}`);
process.exit(count ? 1 : 0);
