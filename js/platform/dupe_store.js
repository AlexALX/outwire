// js/platform/dupe_store.js
// Where the browser keeps the AdvDupe2 file that was imported last, until the user puts it away. All pages share it.

import { createDatabase } from "./database.js";

const TABLE = "dupe";

/**
 * The store of KeptDupe, js/ui/editor/files/kept_dupe.js describes it. Each id has a file of its own, that of E2 is the usual one.
 * It fails if the browser does not allow to keep data or has no room.
 */
export function createDupeStore(id = "last") {
  const database = createDatabase({ name: "e2js_dupe", channel: "e2js.dupe", tables: { [TABLE]: "id" } });
  return {
    get: async () => await database.read(TABLE, (table) => table.get(id)) ?? null,
    put: (dupe) => database.write([TABLE], (table) => table.put({ ...dupe, id }), "put"),
    remove: () => database.write([TABLE], (table) => table.delete(id), "remove"),
    watch: database.watch
  };
}
