// js/platform/database.js
// A database of the browser (IndexedDB), as localStorage only has room for about 5 MB. All pages of the site that are open share it and
// tell each other what they change.

const waitFor = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

/**
 * Gives an entry of these tables another name, for an action of write(). Nothing is written if it is not there any more, or if the
 * new name is taken.
 * @param {IDBObjectStore[]} tables their key is "name"
 */
export function renameEntry(tables, name, newName) {
  for (const table of tables) {
    const request = table.get(name);
    request.onsuccess = () => {
      if (!request.result) {
        table.transaction.abort();
        return;
      }
      table.add({ ...request.result, name: newName });
      table.delete(name);
    };
  }
}

/**
 * Its methods fail if the browser does not allow to keep data, write() also if there is no room.
 * @param {{ name: string, channel: string, tables: Record<string, string> }} options channel: where the pages hear of each other,
 *   tables: name -> property of its entries that is their key
 */
export function createDatabase({ name, channel: channelName, tables }) {
  const channel = new BroadcastChannel(channelName);
  let opening = null;

  const open = () => {
    opening ??= (async () => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => {
        for (const [table, keyPath] of Object.entries(tables)) request.result.createObjectStore(table, { keyPath });
      };
      const database = await waitFor(request);
      // A page with a newer version of the site waits until this one lets go
      database.onversionchange = () => {
        database.close();
        opening = null;
      };
      database.onclose = () => { opening = null; };
      return database;
    })();
    opening.catch(() => { opening = null; }); // the next time it may work
    return opening;
  };

  return {
    /** @param {string} table @param {(table: IDBObjectStore) => IDBRequest} action */
    read: async (table, action) => waitFor(action((await open()).transaction(table).objectStore(table))),

    /**
     * Changes all of these tables or none, and waits until it is really written: that there is no room is only said at the end.
     * @param {string[]} names @param {(...tables: IDBObjectStore[]) => void} action @param {*} message what other pages hear
     */
    async write(names, action, message) {
      const transaction = (await open()).transaction(names, "readwrite");
      const isDone = new Promise((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error ?? new Error("The browser has not saved it"));
      });
      action(...names.map((table) => transaction.objectStore(table)));
      await isDone;
      channel.postMessage(message);
    },

    /** @param {(message: *) => void} listener hears what other pages change, null: maybe everything */
    watch(listener) {
      channel.onmessage = ({ data }) => listener(data);
      window.addEventListener("pageshow", ({ persisted }) => {
        if (persisted) listener(null); // the page was asleep and has heard nothing
      });
    }
  };
}
