// Brings the folders that live in other repositories: the ALX PC examples and discs, the sounds and
// the E2 tests of Wiremod. They are git-ignored here, so that this repository does not have to follow their updates. Only
// these folders are downloaded, always in their newest version.
//   npm run fetch
// Files that differ here are replaced only after a question. Links to folders stay as they are.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { createInterface } from "node:readline";

// folders: folder in the other repository -> folder here, which has nothing else in it
// names: files that are called otherwise here. The page shows a disc by the name of its file, because these
// dupes have no names inside. A disc that is not in the list keeps the name that it has there.
const SOURCES = [
  {
    repository: "https://github.com/AlexALX/wiremod_e2_os.git",
    branch: "master",
    folders: {
      "expression2/alx_pc": "samples/expression2/alx_pc",
      "advdupe2/alx_pc/discs": "samples/discs",
      "workshop/sound/generaluser-gs": "external/sound/generaluser-gs"
    },
    names: {
      "samples/discs": {
        "alxos_setup.txt": "ALX_OS_Setup.txt",
        "games.txt": "Games.txt",
        "hl2 songs.txt": "HL2_Songs.txt",
        "images.txt": "Images.txt",
        "in_memories_of_muska.txt": "In_memories_of_Muska.txt",
        "in_memory_of_roma.txt": "In_memory_of_Roma.txt",
        "jpg_photoarchive.txt": "JPG_Photo_Archive.txt",
        "unknown.txt": "Unknown_Disc.txt"
      }
    }
  },
  {
    repository: "https://github.com/wiremod/wire.git",
    branch: "master",
    folders: {
      "sound/instruments": "external/sound/instruments",
      "sound/synth": "external/sound/synth",
      "data_static/expression2/tests": "external/tests"
    }
  }
];

const root = join(import.meta.dirname, "..");

const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });

/** Downloads only the given folders of a repository, without its history. */
function download({ repository, branch, folders }, clone) {
  console.log(`Downloading from ${repository}`);
  git("clone", "--quiet", "--depth=1", "--filter=blob:none", "--no-checkout", "--config=core.autocrlf=false",
    `--branch=${branch}`, repository, clone);
  git("-C", clone, "sparse-checkout", "set", "--no-cone", ...Object.keys(folders).map((folder) => `/${folder}/`));
  git("-C", clone, "checkout", "--quiet");
  for (const folder of Object.keys(folders)) {
    if (!existsSync(join(clone, folder))) throw new Error(`There is no folder ${folder} in ${repository}`);
  }
  console.log(`  version ${git("-C", clone, "log", "-1", "--format=%h of %cs").trim()}`);
}

function listFiles(folder) {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)).replaceAll(sep, "/"));
}

/** Git can have changed the line ends of texts, this does not make them different. Discs are .txt too, but binary. */
function isSame(file, other) {
  const [a, b] = [file, other].map((path) => readFileSync(path));
  if (a.equals(b)) return true;
  if (!file.endsWith(".txt") || a.includes(0)) return false;
  const [textA, textB] = [a, b].map((bytes) => bytes.toString("latin1").replaceAll("\r\n", "\n"));
  return textA === textB;
}

function isLinked(path) {
  const parts = path.split("/");
  return parts.some((_, i) => lstatSync(join(root, ...parts.slice(0, i + 1)), { throwIfNoEntry: false })?.isSymbolicLink());
}

/** What has to be done to make the folder here the same: files to add, to replace and to remove. */
function compare(source, target, names = {}) {
  const files = new Map(listFiles(source).map((name) => [names[name] ?? name, join(source, name)]));
  const own = new Set(listFiles(join(root, target)));
  const changes = [];
  own.delete("manifest.json"); // made by build_manifests.mjs
  for (const name of own) if (!files.has(name)) changes.push({ type: "remove", path: `${target}/${name}` });
  for (const [name, file] of files) {
    const path = `${target}/${name}`;
    if (!own.has(name)) changes.push({ type: "add", path, file });
    else if (!isSame(file, join(root, path))) changes.push({ type: "replace", path, file });
  }
  return changes;
}

async function confirm(question) {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await new Promise((resolve) => {
    terminal.once("close", () => resolve("")); // there is nobody to answer
    terminal.question(question, resolve);
  });
  terminal.close();
  return /^y(es)?$/i.test(answer.trim());
}

async function run(temp) {
  const changes = [];
  for (const [i, source] of SOURCES.entries()) {
    const folders = Object.entries(source.folders).filter(([, target]) => {
      if (isLinked(target)) console.log(`${target} is a link to another folder, it stays as it is`);
      return !isLinked(target);
    });
    if (!folders.length) continue;
    const clone = join(temp, String(i));
    download({ ...source, folders: Object.fromEntries(folders) }, clone);
    for (const [folder, target] of folders) {
      changes.push(...compare(join(clone, folder), target, source.names?.[target]));
    }
  }

  const lost = changes.filter(({ type }) => type !== "add");
  if (lost.length) {
    console.log("\nThese files are different here:");
    for (const { type, path } of lost) console.log(`  ${type.padEnd(7)} ${path}`);
    if (!await confirm("Your version of them will be lost. Go on? [y/N] ")) {
      console.log("\nNothing was changed.");
      process.exitCode = 1;
      return;
    }
  }

  // Removed first: on Windows a file whose name changes only in case is the same file
  for (const { path } of changes.filter(({ type }) => type === "remove")) rmSync(join(root, path));
  for (const { path, file } of changes.filter(({ type }) => type !== "remove")) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    copyFileSync(file, join(root, path));
  }
  const count = (wanted) => changes.filter(({ type }) => type === wanted).length;
  console.log(changes.length
    ? `Done: ${count("add")} files added, ${count("replace")} replaced, ${count("remove")} removed`
    : "Everything is up to date");
}

const temp = mkdtempSync(join(tmpdir(), "e2js-sources-"));
try {
  await run(temp);
} catch (err) {
  console.error(`${err.message}\nThe folders were not updated.`);
  process.exitCode = 1;
} finally {
  rmSync(temp, { recursive: true, force: true, maxRetries: 5 });
}
