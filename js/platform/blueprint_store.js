// js/platform/blueprint_store.js
// Where the browser keeps the circuits and parts of the user. Their files are in tables of their own, so that the lists can be read
// without them.

import { createDatabase, renameEntry } from "./database.js";

const DATA = { circuits: "circuitData", parts: "partData" };

/** The store of SavedBlueprints, js/ui/nodes/blueprints/saved_blueprints.js describes it. */
export function createBlueprintStore() {
  const tables = Object.fromEntries(Object.entries(DATA).flat().map((table) => [table, "name"]));
  const database = createDatabase({ name: "e2js.blueprints", channel: "e2js.blueprints", tables });
  const change = (kind, action) => database.write([kind, DATA[kind]], action, kind);
  return {
    getAll: (kind) => database.read(kind, (table) => table.getAll()),
    getData: async (kind, name) => (await database.read(DATA[kind], (table) => table.get(name)))?.bytes ?? null,
    put: (kind, entry, bytes) => change(kind, (list, data) => {
      list.put(entry);
      data.put({ name: entry.name, bytes });
    }),
    remove: (kind, name) => change(kind, (list, data) => {
      list.delete(name);
      data.delete(name);
    }),
    /** All of it or nothing. It fails if the entry is not there any more, or the new name is taken. */
    rename: (kind, name, newName) => change(kind, (...changed) => renameEntry(changed, name, newName)),
    watch: database.watch
  };
}
