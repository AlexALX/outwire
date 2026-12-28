// js/libs/memory_files.js
// Files that are only kept in memory.

export function createMemoryFiles() {
  const files = new Map(); // path -> text
  return {
    read: (path) => files.get(path) ?? null,
    write(path, data, append = false) {
      files.set(path, append ? (files.get(path) ?? "") + data : data);
    },
    remove(path) {
      files.delete(path);
    },
    list: (dir) => [...files.keys()].filter((path) => path.startsWith(dir))
  };
}
