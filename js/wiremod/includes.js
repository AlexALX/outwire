// js/wiremod/includes.js
// Include files for the original E2, which wants all of them before it compiles a code, by their names as the codes write them.

const INCLUDE = /#include\s+"([^"\n]+)"/g;

/**
 * @param {string} code
 * @param {(name: string) => string|null|Promise<string|null>} load gives the code of a file. null: there is none, the compiler says it if it is needed
 * @returns {Promise<Record<string, string>>}
 */
export async function collectIncludes(code, load) {
  const files = new Map(), codes = [code];
  for (const text of codes) { // grows while it runs
    for (const [, name] of text.matchAll(INCLUDE)) {
      if (files.has(name)) continue;
      files.set(name, null);
      const file = await load(name);
      if (file === null) continue;
      files.set(name, file);
      codes.push(file);
    }
  }
  return Object.fromEntries([...files].filter(([, text]) => text !== null));
}
