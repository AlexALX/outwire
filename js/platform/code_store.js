// js/platform/code_store.js
// Where the browser keeps the files with codes of the user.

import { createDatabase } from "./database.js";

const TABLE = "code";

/**
 * The store of CodeFiles, js/ui/editor/files/code_files.js describes it. It fails if the browser does not allow to keep data or has no room.
 * @param {string} [name] of the database, each language has its own one
 */
export function createCodeStore(name = "e2js") {
  const database = createDatabase({ name, channel: `${name}.code`, tables: { [TABLE]: "path" } });
  return {
    getAll: () => database.read(TABLE, (table) => table.getAll()),
    get: (path) => database.read(TABLE, (table) => table.get(path)),
    put: (file) => database.write([TABLE], (table) => table.put(file), file.path),
    remove: (path) => database.write([TABLE], (table) => table.delete(path), path),
    watch: database.watch
  };
}
