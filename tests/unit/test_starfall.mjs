// What the tests of Starfall need: its files and its interpreter, which are only there after "npm run fetch-sf".
import { existsSync, readdirSync, readFileSync } from "node:fs";

const EXTERNAL = new URL("../../external/", import.meta.url);
const SCRIPTS = new URL("starfallex/", EXTERNAL), LUA = new URL("lua51/lua51.mjs", EXTERNAL);
const isMissing = (url) => !existsSync(url) && `${url.pathname.split("/external/")[1]} is missing, see npm run fetch-sf`;

/** The option "skip" of tests that only need Lua. */
export const NO_LUA = isMissing(LUA);
/** The option "skip" of tests that need the files of StarfallEx too. */
export const NO_STARFALL = NO_LUA || isMissing(new URL("starfall/sflib.lua", SCRIPTS));

export const loadLua = async () => (await import(LUA)).default;

/** Codes of StarfallEx by their paths. */
export const loadScripts = async () => new Map(readdirSync(SCRIPTS, { recursive: true }).filter((name) => name.endsWith(".lua"))
  .map((name) => name.replaceAll("\\", "/")).map((name) => [name, readFileSync(new URL(name, SCRIPTS), "utf8")]));
