// js/ui/common/packed_files.js
// Texts of a folder of the site. On a static host many small files take many seconds, so a built site has all codes of some folders in
// one file too, codes.json beside manifest.json, and a <meta> says which folders these are: see vite.config.js.

const getPacks = () => globalThis.document?.querySelector?.('meta[name="e2js-packs"]')?.content;

/** Did "npm run build" make this page? Then its files stay as they are and nothing of serve.js is there, no matter what server has it. */
export const isBuiltSite = () => getPacks() !== undefined;

/** Not with serve.js: its files can change at any time, so they are loaded one by one. */
const hasPack = (folder) => (getPacks() ?? "").split(" ").includes(folder);

// "no-cache" asks each time if a file is still the same one, but does not load it again
async function load(url) {
  const res = await fetch(url, { cache: "no-cache" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Failed to load "${url}" (HTTP ${res.status})`);
  return res;
}

/**
 * @param {string} folder relative to the page, such as "samples/expression2/"
 * @param {object} [options]
 * @param {boolean} [options.isPacked]
 * @returns {{ loadFile: (path: string) => Promise<string|null>, loadList: () => Promise<any> }} paths are relative to the folder,
 *   loadList() brings its manifest.json. null: the site does not have it
 */
export function createPackedFiles(folder, { isPacked = hasPack(folder) } = {}) {
  let pack = null; // promise of a Map: path -> code, it is only loaded for the first code
  let list = null; // text of manifest.json, which only changes without a pack

  async function loadPack() {
    try {
      const res = await load(`./${folder}codes.json`);
      return new Map(res ? Object.entries(await res.json()) : []);
    } catch (err) {
      console.warn(`The file with all codes of ${folder} is not available, they are loaded one by one:`, err);
      return new Map();
    }
  }

  return {
    async loadFile(path) {
      if (isPacked) {
        const code = (await (pack ??= loadPack())).get(path);
        if (code !== undefined) return code;
      }
      const res = await load(`./${folder}${path.split("/").map(encodeURIComponent).join("/")}`);
      return res && res.text();
    },

    async loadList() {
      if (list === null || !isPacked) list = await load(`./${folder}manifest.json`).then((res) => res && res.text());
      return list && JSON.parse(list);
    }
  };
}
