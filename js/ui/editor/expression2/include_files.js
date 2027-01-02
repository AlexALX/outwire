// js/ui/editor/expression2/include_files.js
// The files that a code includes, for the highlighter: it needs their functions before the code is compiled.

const INCLUDE = /^[ \t]*#include\s+"([^"]+)"/gm;
const INCLUDE_LINE = /^([ \t]*#include\s+")([^"]+)"/;

/** The path in a line with #include, and where it is there. @param {string} line @returns {{ path: string, start: number, end: number }|null} */
export function findIncludePath(line) {
  const [, before, path] = INCLUDE_LINE.exec(line) ?? [];
  return path?.trim() ? { path: path.trim(), start: before.length, end: before.length + path.length } : null;
}

/** The paths in the #include lines of a code, as they are written there. */
export const getIncludes = (code) => [...code.matchAll(INCLUDE)].map(([, path]) => path.trim());

const PAUSE = 400; // ms

/**
 * For the user who writes a new #include: the files are read again after a pause in typing, but only if these lines have changed.
 * @param {() => string} getCode
 * @param {() => void} refresh
 * @returns {() => void} call it after every change of the code
 */
export function watchIncludes(getCode, refresh, pause = PAUSE) {
  let known = null, timer = 0;
  return () => {
    const now = getIncludes(getCode()).join("\n");
    if (now === known) return;
    known = now;
    clearTimeout(timer);
    timer = setTimeout(refresh, pause);
  };
}

/**
 * Reads all files from the #include lines of a code, also those that are included by them. A file that cannot be read is left
 * out, the compiler says what is wrong with it.
 * @param {string} code
 * @param {(path: string) => string|Promise<string>} load gives the code of a file
 * @returns {Promise<Map<string, string>>} codes of the files by their paths
 */
export async function readIncludeFiles(code, load) {
  const files = new Map(), known = new Set();

  const readFile = async (path) => {
    if (!path || known.has(path)) return;
    known.add(path); // files can include each other
    let text = null;
    try {
      text = await load(path);
    } catch {
      return;
    }
    if (typeof text !== "string") return;
    files.set(path, text);
    await readAll(text);
  };
  const readAll = (text) => Promise.all(getIncludes(text).map(readFile));

  await readAll(code);
  return files;
}
