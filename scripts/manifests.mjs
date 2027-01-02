// Lists of files for the pages, which cannot look into folders. A page asks for manifest.json
// of a folder: serve.js makes the list anew for each request, so that new files are there at
// once. Any other host needs it as a file: "npm run build" writes them for the site, and
// build_manifests.mjs for the project itself.
import { existsSync } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { basename, dirname, join, relative, sep } from "node:path";

const NAME_RE = /^[ \t]*@name[ \t]+(.+?)[ \t]*$/m;
const HEADER_RE = /^##\s+SHOULD_(PASS|FAIL):(COMPILE|EXECUTE)/m;

// "/" goes before any other character, so that a folder stays together: "a/b" is before "a-b"
const sortKey = (file) => file.toLowerCase().replaceAll("/", "\0");

/** All .txt files, or those that isText takes, in the folder and its subfolders: their paths relative to it and their text. */
async function readTexts(folder, isText = /\.txt$/i) {
  const files = (await readdir(folder, { recursive: true }))
    .map((file) => file.replaceAll(sep, "/"))
    .filter((file) => isText.test(file))
    .sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : 1));
  return Promise.all(files.map(async (file) => ({ file, text: await readFile(join(folder, file), "utf8") })));
}

/** Codes with their names, what they include, their size, and a hash that tells a page whether a file is still the one that it knows. */
async function listCodes(folder, { getName, getIncludes }) {
  const { getTextSize, hashText, normalizeText } = await import("../js/libs/text_hash.js");
  return (await readTexts(folder)).map(({ file, text }) => {
    const includes = getIncludes(text, file);
    const label = getName(text) || file, size = getTextSize(normalizeText(text));
    return { file, label, hash: hashText(text), size, ...(includes.length ? { includes } : {}) };
  });
}

// What knows the languages is not loaded at the top: a mistake in the code of the pages must not stop the dev server

async function listExamples(folder) {
  const { getIncludes } = await import("../js/ui/editor/expression2/include_files.js");
  return listCodes(folder, { getName: (text) => text.match(NAME_RE)?.[1].trim(), getIncludes });
}

async function listStarfallCodes(folder) {
  const { getIncludes, getStarfallName } = await import("../js/ui/editor/starfall/include_files.js");
  return listCodes(folder, { getName: getStarfallName, getIncludes });
}

/** Folders with many small codes that a page needs together. A built site has them in one file codes.json too, see packed_files.js. */
export const PACKED_FOLDERS = ["samples/expression2/", "samples/starfall/", "external/starfallex/", "external/wiremod/", "tests/expression2/", "external/tests/"];

/**
 * All codes of a folder by their paths in it.
 * @returns {Promise<Record<string, string>>} the texts as a page gets them, without the mark of UTF-8
 */
export async function packCodes(folder) {
  const texts = await readTexts(folder, /\.(txt|lua)$/i);
  return Object.fromEntries(texts.map(({ file, text }) => [file, text.replace(/^\uFEFF/, "")]));
}

/** E2 tests with what their "## SHOULD_..." header expects. */
async function listTests(folder, folderPath) {
  const manifest = { tests: [], lua_tests: [], missing_header: [] };
  for (const { file, text } of await readTexts(folder)) {
    const path = `${folderPath}/${file}`;
    const header = text.match(HEADER_RE);
    if (file.endsWith(".lua.txt")) manifest.lua_tests.push(path);
    else if (header) manifest.tests.push({ name: basename(file), path, should: header[1], step: header[2] });
    else manifest.missing_header.push(path);
  }
  return manifest;
}

// To unpack all discs takes about a second, so only those that have changed are read again
const discs = new Map(); // path -> { version, item }

/** Dupes with CD Disks: names and settings of the discs, without their data. */
async function listDiscs(folder) {
  const items = [];
  for (const file of (await readdir(folder)).filter((name) => name.endsWith(".txt")).sort()) {
    const path = join(folder, file);
    const { mtimeMs, size } = await stat(path);
    const version = `${mtimeMs} ${size}`;
    if (discs.get(path)?.version !== version) {
      // Not at the top: a mistake in the code of the pages must not stop the dev server
      const { readDiscs } = await import("../js/circuit/disc_files.js");
      const [{ name, settings }] = readDiscs(await readFile(path), file);
      discs.set(path, { version, item: { file, name, ...settings } });
    }
    items.push(discs.get(path).item);
  }
  return items;
}

/** Where the codes are that the chips of samples/parts/<name>/ link to. "npm run fetch" brings those of ALX PC. */
export const getCodesFolder = (root, name) => join(root, "samples/expression2", name);

/** What Starfall chips need, "npm run fetch-sf" brings it. */
const hasStarfall = (root) => ["external/starfallex", "external/lua51"].every((folder) => existsSync(join(root, folder)));

/**
 * Ready-made parts for circuits: blueprints with their names. Only one of a whole circuit knows what to show of it. Without the folder with
 * their codes none of a folder is in the list: the chips would be empty, and cables or a case are of no use alone. Those with a Starfall chip
 * are only there together with Starfall.
 */
async function listParts(folder) {
  // Not at the top: a mistake in the code of the pages must not stop the dev server
  const { getHostedIds } = await import("../js/circuit/blueprint.js");
  const root = join(folder, "../.."), canRunStarfall = hasStarfall(root);
  const hasCodes = (file) => existsSync(getCodesFolder(root, file.split("/")[0]));
  const files = (await listFiles(folder)).filter((file) => file.endsWith(".json") && hasCodes(file));
  const parts = await Promise.all(files.map(async (file) => ({ file, ...JSON.parse(await readFile(join(folder, file), "utf8")) })));
  const canRun = ({ entities }) => canRunStarfall || !entities.some(({ className }) => className.startsWith("starfall_"));
  return parts.filter(canRun).map(({ file, info, entities, camera }) => (
    { file, name: info?.name || basename(file, ".json"), nodes: entities.length - getHostedIds(entities).size, isCircuit: Boolean(camera) }
  ));
}

/** All files in the folder and its subfolders, as fileList() of E2 finds them. Links are left out, they could lead out of the folder. */
async function listFiles(folder) {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)).replaceAll(sep, "/"))
    .filter((file) => file !== "manifest.json")
    .sort();
}

const LISTS = {
  "samples/expression2/manifest.json": listExamples,
  "samples/starfall/manifest.json": listStarfallCodes,
  "samples/discs/manifest.json": listDiscs,
  "samples/parts/manifest.json": listParts,
  "tests/expression2/manifest.json": listTests,
  "external/tests/manifest.json": listTests,
  "e2files/manifest.json": listFiles,
  "external/starfallex/manifest.json": listFiles,
  "external/wiremod/manifest.json": listFiles
};

// Without these folders the pages get an empty list: that is no mistake
const OPTIONAL = ["external/starfallex/manifest.json", "external/wiremod/manifest.json", "samples/starfall/manifest.json"];

/** Paths of the manifests, relative to the root of the project or site. */
export const MANIFESTS = Object.keys(LISTS);

/** Content of a manifest for the files that are there now, or null if there is no such folder. */
export async function makeManifest(root, path) {
  const folder = join(root, dirname(path));
  if (!existsSync(folder)) return OPTIONAL.includes(path) ? [] : null;
  return LISTS[path](folder, dirname(path));
}
