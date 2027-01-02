// js/ui/editor/starfall/include_files.js
// The directives in Starfall code that bring other files, and how these are found: as SF.FileLoader of the original does it, which is a part of its editor
// for the game. A chip gets all its files at once.

const DIRECTIVE = /--@(\w+)([^\r\n]*)/g;
const INCLUDE_LINE = /^(.*?--@(?:include|includedata|clientmain)[ \t]+)(\S.*?)[ \t]*$/;
const isUrl = (path) => /^https?:\/\//.test(path);

const NAME = /--@name[ \t]+([^\r\n]*?)[ \t]*(?:[\r\n]|$)/;

/** What a code is called, "": it does not say it. */
export const getStarfallName = (code) => code.match(NAME)?.[1] ?? "";

/** SF.NormalizePath(). A name has no type here if the code does not give it one: files of chips can be called in any way. */
export function normalizePath(path) {
  const parts = [];
  for (const part of String(path ?? "").split("\0")[0].split(/[/\\]+/)) {
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
  }
  return parts.join("/");
}

/** SF.ChoosePath(): where a file can be that is called like this, the first one that is there counts. @param {string} from path of the file that includes it */
export function getCandidates(path, from = "") {
  const own = normalizePath(path), folder = from.slice(0, from.lastIndexOf("/") + 1);
  return path.startsWith("/") || !folder ? [own] : [...new Set([normalizePath(folder + path), own])];
}

/**
 * @param {string} code
 * @returns {{ includes: string[], data: string[], folders: string[], urls: { url: string, name: string }[] }} as they are written there. data: those of
 *   "includes" that are no code
 */
export function readDirectives(code) {
  const result = { includes: [], data: [], folders: [], urls: [] };
  for (const [, name, rest] of code.matchAll(DIRECTIVE)) {
    const text = rest.trim();
    if (!text) continue;
    if (name === "includedir") result.folders.push(text);
    if (name !== "include" && name !== "includedata") continue;
    if (isUrl(text)) {
      const [, url, as] = /^(.+?)\s+as\s+(.+)$/.exec(text) ?? [];
      if (!url) throw new Error("Bad include format - Expected '--@include http://url as filename'");
      result.urls.push({ url, name: as });
    } else {
      result.includes.push(text);
      if (name === "includedata") result.data.push(text);
    }
  }
  return result;
}

/** The directives of a code, none if it has mistakes. */
function tryDirectives(code) {
  try {
    return readDirectives(code);
  } catch {
    return readDirectives("");
  }
}

/** What files from the Internet are called that these codes include. @param {string[]} codes @returns {string[]} */
export const getWebNames = (codes) => codes.flatMap((code) => tryDirectives(code).urls.map(({ name }) => name));

/** The files right in a folder of --@includedir. @param {string[]} all paths of all files @returns {string[]|null} null: there is no such folder */
function findFolderFiles(folder, from, all) {
  const isIn = (file, start) => file.toLowerCase().startsWith(start.toLowerCase());
  const start = getCandidates(folder, from).map((place) => `${place}/`).find((place) => all.some((file) => isIn(file, place)));
  return start ? all.filter((file) => isIn(file, start) && !file.slice(start.length).includes("/")).map((file) => start + file.slice(start.length)) : null;
}

/** All paths that a code can mean with its includes. @param {string} path of the code */
export const getIncludes = (code, path = "") => tryDirectives(code).includes.flatMap((include) => getCandidates(include, path));

/** The path in a line with --@include, and where it is there. @param {string} line @returns {{ path: string, start: number, end: number }|null} */
export function findIncludePath(line) {
  const [, before, path] = INCLUDE_LINE.exec(line.replace(/\n$/, "")) ?? [];
  return path && !isUrl(path) ? { path, start: before.length, end: before.length + path.length } : null;
}

/**
 * All files that a chip needs for a code, with the code itself. It fails if one of them is not there.
 * @param {string} mainPath
 * @param {string} mainCode
 * @param {object} source
 * @param {(path: string) => Promise<string|null>} source.read null: there is no such file
 * @param {() => string[]} source.list paths of all files, for --@includedir
 * @param {(url: string, name: string) => Promise<string>} source.load the code at an address, name: what it is called for the chip
 * @returns {Promise<{ files: Record<string, string>, data: Set<string>, web: Map<string, string> }>} files: codes by their paths, data: paths of those that
 *   are no code, web: addresses of those from the Internet by their paths
 */
export async function collectFiles(mainPath, mainCode, { read, list, load }) {
  const files = new Map([[mainPath, mainCode]]), waiting = [mainPath], data = new Set(), web = new Map();

  const add = (path, code) => {
    files.set(path, code);
    waiting.push(path);
  };
  const find = async (include, from) => {
    for (const path of getCandidates(include, from)) {
      if (files.has(path)) return path;
      const code = await read(path);
      if (code === null) continue;
      add(path, code);
      return path;
    }
    throw new Error(`Bad include in ${from}: ${include}`);
  };

  while (waiting.length) {
    const path = waiting.pop();
    if (data.has(path)) continue;
    let directives;
    try {
      directives = readDirectives(files.get(path));
    } catch (err) {
      throw new Error(`In file ${path}: ${err.message}`, { cause: err });
    }
    for (const include of directives.data) data.add(await find(include, path));
    for (const include of directives.includes) await find(include, path);
    for (const folder of directives.folders) {
      const found = findFolderFiles(folder, path, list());
      if (!found) throw new Error(`Bad include in ${path}: ${folder}`);
      for (const file of found) await find(`/${file}`, path);
    }
    for (const { url, name } of directives.urls) {
      if (files.has(name)) continue;
      const code = await load(url, name).catch((err) => {
        throw new Error(`Could not fetch --@include link (${url}): ${err?.message || err}`, { cause: err });
      });
      add(name, code);
      web.set(name, url);
    }
  }
  return { files: Object.fromEntries(files), data, web };
}

/**
 * The files that a code includes, also through others, without those that cannot be read.
 * @param {string} code @param {string} path of the code
 * @param {(path: string) => Promise<string|null>|string|null} load
 * @param {(path: string) => void} [onMissing] gets those that are not there, as they are written
 * @param {() => string[]} [list] paths of all files, for --@includedir
 * @returns {Promise<Map<string, string>>}
 */
export async function readIncludeFiles(code, path, load, onMissing = () => {}, list = () => []) {
  const files = new Map([[path, code]]);
  /** @returns {Promise<boolean>} is it there? */
  const readInclude = async (include, from) => {
    for (const candidate of getCandidates(include, from)) {
      if (files.has(candidate)) return true;
      const text = await Promise.resolve(candidate).then(load).catch(() => null);
      if (typeof text !== "string") continue;
      files.set(candidate, text);
      await readAll(text, candidate);
      return true;
    }
    return false;
  };
  const readAll = async (text, from) => {
    const { includes, folders, urls } = tryDirectives(text);
    for (const include of includes) if (!await readInclude(include, from)) onMissing(include);
    for (const folder of folders) for (const file of findFolderFiles(folder, from, list()) ?? []) await readInclude(`/${file}`, from);
    for (const { name } of urls) await readInclude(`/${name}`, from); // only if the user has it as a file: a chip gets it from its address
  };
  await readAll(code, path);
  files.delete(path);
  return files;
}
