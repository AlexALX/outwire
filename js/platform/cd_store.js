// js/platform/cd_store.js
// Where the browser keeps the drives, blank disc types and discs of the user. The data of the discs is in a table of its own, so that
// their list can be read without it.

import { createDatabase, renameEntry } from "./database.js";

const DATA = "discData";

/** The store of SavedLibrary, js/ui/nodes/cd/saved_library.js describes it. */
export function createCdStore() {
  const tables = { drives: "name", templates: "name", discs: "name", [DATA]: "name" };
  const database = createDatabase({ name: "e2js.cd", channel: "e2js.cd", tables });
  return {
    getAll: (kind) => database.read(kind, (table) => table.getAll()),
    put: (kind, entry) => database.write([kind], (table) => table.put(entry), kind),
    remove: (kind, name) => database.write([kind], (table) => table.delete(name), kind),

    /** All of it or nothing. It fails if the entry is not there any more, or the new name is taken. */
    rename: (kind, name, newName) =>
      database.write(kind === "discs" ? [kind, DATA] : [kind], (...changed) => renameEntry(changed, name, newName), kind),

    getDiscData: async (name) => (await database.read(DATA, (table) => table.get(name)))?.memory ?? null,
    putDisc: (entry, memory) => database.write(["discs", DATA], (discs, data) => {
      discs.put(entry);
      data.put({ name: entry.name, memory });
    }, "discs"),
    removeDisc: (name) => database.write(["discs", DATA], (discs, data) => {
      discs.delete(name);
      data.delete(name);
    }, "discs"),

    watch: database.watch
  };
}
