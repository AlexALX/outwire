// js/ui/nodes/blueprints/site_parts.js
// Parts and circuits that come with the site: blueprints in the folders of samples/parts/, such as the boards and devices of ALX PC. Their
// list is made by scripts/manifests.mjs, and one of them is loaded when somebody wants it. Their chips are links to files, see code_links.js.

const PARTS_URL = "./samples/parts/";

/** @typedef {{ file: string, name: string, nodes: number, isCircuit: boolean }} SitePart file: its path in samples/parts/, isCircuit: a whole one */

async function load(path) {
  const res = await fetch(`${PARTS_URL}${path.split("/").map(encodeURIComponent).join("/")}`, { cache: "no-cache" });
  if (!res.ok) throw new Error(`Cannot load "${path}" (HTTP ${res.status})`);
  return res.json();
}

export class SiteParts {
  /** @type {SitePart[]} */
  list = [];
  #loading = null;

  /** The page works without the list too, so this never fails. It is loaded once. */
  loadList() {
    return (this.#loading ??= this.#loadList());
  }

  async #loadList() {
    try {
      this.list = await load("manifest.json");
    } catch (err) {
      console.warn("There are no ready-made parts:", err);
    }
  }

  /** @param {import("./saved_blueprints.js").Kind} kind @returns {SitePart[]} */
  get(kind) {
    return this.list.filter(({ isCircuit }) => Boolean(isCircuit) === (kind === "circuits"));
  }

  /** What the library has. The examples are the devices of it with something to load, so they are only in "Circuits". @returns {SitePart[]} */
  getComponents() {
    return this.list.filter(({ file }) => !file.startsWith("alx_pc/examples/"));
  }

  /** @param {string} file of the list @returns {Promise<object>} a new blueprint each time */
  open(file) {
    return load(file);
  }
}
