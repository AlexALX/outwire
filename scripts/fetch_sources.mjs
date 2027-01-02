// Brings the folders that live in other repositories: the ALX PC examples and discs, the sounds and the E2 tests of Wiremod, and, only if somebody
// wants it, the Lua code of StarfallEx with its interpreter. They are git-ignored here, so that this repository does not have to follow their
// updates. Only these folders are downloaded, always in their newest version. Of releases too the newest one is taken.
//   npm run fetch       everything but Starfall and the original E2
//   npm run fetch-sf    only what Starfall chips need, they are not there without it (fetch-starfall is the same)
//   npm run fetch-wire  only what the original E2 of Wiremod needs, which E2 chips can use instead of the one of this project
//   npm run fetch-all   all of these together
// Files that differ here are replaced only after a question. Links to folders stay as they are.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { createInterface } from "node:readline";

// What of StarfallEx runs here. Not taken: its editor, its tools for the game, and libraries for what this world does not have.
const inFolder = (folder, names) => names.split(" ").map((name) => `${folder}/${name}.lua`);
const STARFALL_FILES = [
  "autorun/netstream.lua",
  ...inFolder("starfall", "sflib instance preprocessor transfer starfall_whitelist_default"),
  ...inFolder("starfall/permissions", "core providers_sh/entity providers_sh/url_whitelist providers_sv/usergroups providers_cl/client"),
  ...inFolder("starfall/libs_sh", "angles bit builtins color convar coroutine entities enum find game hologram hook http input json math mesh net physobj players"),
  ...inFolder("starfall/libs_sh", "quaternion sound string surfaceinfo table team timer trace vectors vehicles vmatrix von weapons"),
  ...inFolder("starfall/libs_sv", "constraint entities players prop wire"),
  ...inFolder("starfall/libs_cl", "file material notification render"),
  ...["starfall_processor", "starfall_screen", "starfall_hud", "starfall_hologram"].flatMap((name) => inFolder(`entities/${name}`, "shared init cl_init")),
  // For the list of files in the editor, those that find here what they need
  ...inFolder("starfall/examples", "basic_moving_hologram basic_shared_holograms basic_wire_entity_connection console coroutine cpu_time hello_world include included"),
  ...inFolder("starfall/examples", "cpu_time_screen hello_world_screen rendertarget setpos_methods sync")
];

// What of Wiremod runs here: E2 itself, and what it needs. Whole folders, so that the files of newer versions come along
const WIREMOD_FILES = [
  "autorun/netstream.lua",
  ...inFolder("wire", "wireshared wirenet timedpairs von gpulib wiremonitors"),
  ...inFolder("wire/server", "wirelib debuggerlib"),
  "entities/base_wire_entity.lua",
  "entities/gmod_wire_expression2/",
  "entities/gmod_wire_egp/",
  "entities/gmod_wire_keyboard/",
  "entities/gmod_wire_egp_hud/",
  "entities/gmod_wire_digitalscreen/",
  "entities/gmod_wire_consolescreen/",
  ...inFolder("entities", "gmod_wire_hologram gmod_wire_screen gmod_wire_textscreen gmod_wire_cd_disk gmod_wire_cd_lock gmod_wire_cd_ray "
    + "gmod_wire_indicator gmod_wire_value gmod_wire_button gmod_wire_twoway_radio gmod_wire_dhdd gmod_wire_plug gmod_wire_socket "
    + "gmod_wire_data_transferer gmod_wire_data_satellitedish")
];

// set: what has to be asked for to get it, or a list of such names, without it "npm run fetch" brings it
// folders: folder in the other repository -> folder here, which has nothing else in it
// only: folder here -> the files that it gets, if not all of them. With "/" at the end it is a folder with all that is in it
// names: files that are called otherwise here. The page shows a disc by the name of its file, because these
// dupes have no names inside. A disc that is not in the list keeps the name that it has there.
//
// release: these files of the newest release of a repository, which are built there. They come to the folder "target"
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
  },
  {
    set: "starfall",
    repository: "https://github.com/thegrb93/StarfallEx.git",
    branch: "master",
    folders: { "lua": "external/starfallex" },
    only: { "external/starfallex": STARFALL_FILES }
  },
  {
    set: "starfall",
    repository: "https://github.com/AlexALX/wiremod_e2_os.git",
    branch: "master",
    folders: { "starfall/alx_pc": "samples/starfall/alx_pc" }
  },
  {
    set: "wiremod",
    repository: "https://github.com/wiremod/wire.git",
    branch: "master",
    folders: { "lua": "external/wiremod" },
    only: { "external/wiremod": WIREMOD_FILES }
  },
  {
    set: ["starfall", "wiremod"],
    repository: "https://github.com/AlexALX/lua51_glua",
    release: ["lua51.mjs", "lua51.wasm"],
    target: "external/lua51"
  }
];

const root = join(import.meta.dirname, "..");
const [set] = process.argv.slice(2);
const sources = SOURCES.filter((source) => set === "all" || (set ? [source.set].flat().includes(set) : !source.set));
if (!sources.length) {
  console.error(`There is nothing with the name "${set}".`);
  process.exit(1);
}

const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });

/** Downloads only the given folders of a repository, or the files of them that are needed, without its history. */
function download({ repository, branch, folders, only = {} }, clone) {
  console.log(`Downloading from ${repository}`);
  git("clone", "--quiet", "--depth=1", "--filter=blob:none", "--no-checkout", "--config=core.autocrlf=false",
    `--branch=${branch}`, repository, clone);
  const wanted = Object.entries(folders).flatMap(([folder, target]) => only[target]?.map((name) => `${folder}/${name}`) ?? `${folder}/`);
  git("-C", clone, "sparse-checkout", "set", "--no-cone", ...wanted.map((path) => `/${path}`));
  git("-C", clone, "checkout", "--quiet");
  for (const path of wanted) {
    if (!existsSync(join(clone, path))) throw new Error(`There is no ${path} in ${repository}`);
  }
  console.log(`  version ${git("-C", clone, "log", "-1", "--format=%h of %cs").trim()}`);
}

async function load(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Failed to download ${url} (HTTP ${response.status})`);
  return response;
}

/** Downloads files of the newest release. GitHub tells their hashes, a file that came broken is not taken. */
async function downloadRelease({ repository, release }, folder) {
  console.log(`Downloading from ${repository}`);
  const { tag_name: version, assets } = await (await load(`${repository.replace("//github.com/", "//api.github.com/repos/")}/releases/latest`)).json();
  mkdirSync(folder, { recursive: true });
  for (const name of release) {
    const asset = assets.find((item) => item.name === name);
    if (!asset) throw new Error(`There is no ${name} in the release ${version} of ${repository}`);
    if (!asset.digest?.startsWith("sha256:")) throw new Error(`The release ${version} of ${repository} has no SHA-256 of ${name}`);
    const bytes = Buffer.from(await (await load(asset.browser_download_url)).arrayBuffer());
    const found = `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
    if (found !== asset.digest) throw new Error(`${name} of ${repository} is broken: ${found} instead of ${asset.digest}`);
    writeFileSync(join(folder, name), bytes);
  }
  console.log(`  version ${version}`);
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
  if (!/\.(txt|lua)$/.test(file) || a.includes(0)) return false;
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
  for (const [i, source] of sources.entries()) {
    const folders = Object.entries(source.folders ?? { "": source.target }).filter(([, target]) => {
      if (isLinked(target)) console.log(`${target} is a link to another folder, it stays as it is`);
      return !isLinked(target);
    });
    if (!folders.length) continue;
    const clone = join(temp, String(i));
    if (source.release) await downloadRelease(source, clone);
    else download({ ...source, folders: Object.fromEntries(folders) }, clone);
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
