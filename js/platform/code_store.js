// js/platform/code_store.js
// Where the browser keeps the E2 files of the user.

import { createDatabase } from "./database.js";

const TABLE = "code";

/** The store of CodeFiles, js/ui/editor/files/code_files.js describes it. It fails if the browser does not allow to keep data or has no room. */
export function createCodeStore() {
  const database = createDatabase({ name: "e2js", channel: "e2js.code", tables: { [TABLE]: "path" } });
  return {
    getAll: () => database.read(TABLE, (table) => table.getAll()),
    get: (path) => database.read(TABLE, (table) => table.get(path)),
    put: (file) => database.write([TABLE], (table) => table.put(file), file.path),
    remove: (path) => database.write([TABLE], (table) => table.delete(path), path),
    watch: database.watch
  };
}
