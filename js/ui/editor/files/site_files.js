// js/ui/editor/files/site_files.js
// The E2 files that came with the site. A chip of ALX PC includes a hundred of them, and one is only known after the one before it
// is read. On a static host that takes many seconds, so a built site has all codes in one file too, see vite.config.js.

const SITE_FOLDER = "./samples/expression2/";

/** @returns {string|null} where the file with all codes is, null: there is none, as with serve.js, whose files can change at any time */
const getPackUrl = () => globalThis.document?.querySelector?.('meta[name="e2js-codes"]')?.content || null;

// "no-cache" asks each time if a file is still the same one, but does not load it again
async function load(url) {
  const res = await fetch(url, { cache: "no-cache" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Failed to load "${url}" (HTTP ${res.status})`);
  return res;
}

/** @returns {{ loadFile: (path: string) => Promise<string|null>, loadList: () => Promise<object[]> }} for CodeFiles */
export function createSiteFiles({ packUrl = getPackUrl() } = {}) {
  let pack = null; // promise of a Map: path -> code, it is only loaded for the first code

  async function loadPack() {
    try {
      const res = await load(packUrl);
      return new Map(res ? Object.entries(await res.json()) : []);
    } catch (err) {
      console.warn("The file with all codes is not available, they are loaded one by one:", err);
      return new Map();
    }
  }

  return {
    async loadFile(path) {
      if (packUrl) {
        const code = (await (pack ??= loadPack())).get(path);
        if (code !== undefined) return code;
      }
      const res = await load(`${SITE_FOLDER}${path.split("/").map(encodeURIComponent).join("/")}`);
      return res && res.text();
    },

    async loadList() {
      const res = await load(`${SITE_FOLDER}manifest.json`);
      if (!res) throw new Error("There is no list of files");
      return res.json();
    }
  };
}
