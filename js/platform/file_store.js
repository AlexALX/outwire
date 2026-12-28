// js/platform/file_store.js
// Where the browser keeps the files and sounds of the user. What is in them is in a table of its own, so that their list can be read
// without it.

import { createDatabase } from "./database.js";

const LIST = "files", DATA = "data";

/** The store of UserFiles, user_files.js describes it. */
export function createFileStore() {
  const database = createDatabase({ name: "e2js.files", channel: "e2js.files", tables: { [LIST]: "key", [DATA]: "key" } });
  const write = (action) => database.write([LIST, DATA], action, null);
  return {
    getAll: () => database.read(LIST, (table) => table.getAll()),
    getData: async (key) => (await database.read(DATA, (table) => table.get(key)))?.data ?? null,
    put: (files) => write((list, data) => {
      for (const { data: content, ...entry } of files) {
        list.put(entry);
        data.put({ key: entry.key, data: content });
      }
    }),
    remove: (keys) => write((list, data) => {
      for (const key of keys) {
        list.delete(key);
        data.delete(key);
      }
    }),
    rename: (key, entry) => write((list, data) => {
      const request = data.get(key);
      request.onsuccess = () => {
        if (!request.result) {
          data.transaction.abort(); // another page has removed it
          return;
        }
        list.delete(key);
        data.delete(key);
        list.put(entry);
        data.put({ key: entry.key, data: request.result.data });
      };
    }),
    watch: database.watch
  };
}
