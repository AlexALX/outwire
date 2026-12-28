// The store of UserFiles without a browser, for tests.

/** @param {Record<string, string|Uint8Array>} [stored] path -> what is in it */
export function createTestFileStore(stored = {}) {
  const files = new Map(Object.entries(stored).map(([path, data]) => [path.toLowerCase(), {
    key: path.toLowerCase(), path, size: data.length, updatedAt: 1, data
  }]));
  let listener = () => {};
  const store = {
    files,
    puts: 0,
    isFull: false,
    /** Another page has changed something. */
    announce: () => listener(),
    getAll: async () => [...files.values()].map(({ data, ...entry }) => entry),
    getData: async (key) => files.get(key)?.data ?? null,
    async put(added) {
      if (store.isFull) throw Object.assign(new Error("Full"), { name: "QuotaExceededError" });
      store.puts += 1;
      for (const file of added) files.set(file.key, file);
    },
    async remove(keys) {
      for (const key of keys) files.delete(key);
    },
    async rename(key, entry) {
      const { data } = files.get(key);
      files.delete(key);
      files.set(entry.key, { ...entry, data });
    },
    watch: (fn) => { listener = fn; }
  };
  return store;
}
