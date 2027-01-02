// js/ui/lua/starfall_files.js
// The files that Starfall chips read and write: they are among those that the browser keeps for all chips, see js/platform/user_files.js.
// Lua does not wait for a file, so all of them are read before the first chip starts.

import { encodeByteText, toLetters } from "../../libs/lua/byte_text.js";
import { DataFiles } from "../../glua/game/data_files.js";

const FOLDER = "sf_filedata/"; // in the folder data/ of the game. What else is written there is only kept until the page is closed

/**
 * For the option "loadFiles" of Starfall.
 * @param {object} userFiles UserFiles of js/platform/user_files.js
 * @returns {Promise<DataFiles>}
 */
export async function loadStarfallFiles(userFiles) {
  const known = new Map(); // path -> when the version that Lua has was changed
  const removed = new Set(); // by Lua, and the browser has not done it yet
  const files = new DataFiles([], (path, data, isPart) => {
    if (!path.startsWith(FOLDER)) return;
    if (data === null) {
      known.delete(path);
      removed.add(path);
      userFiles.remove([path]).catch((err) => console.error(`Cannot remove "${path}":`, err)).finally(() => removed.delete(path));
      return;
    }
    removed.delete(path);
    userFiles.write(path, toLetters(encodeByteText(data)), isPart);
    known.set(path, userFiles.find(path).updatedAt);
  });

  /** What the user or another page has changed. */
  const update = async () => {
    const there = new Map(userFiles.list(FOLDER).map(({ path, updatedAt }) => [path.toLowerCase(), updatedAt]));
    for (const path of [...known.keys()].filter((name) => !there.has(name))) {
      known.delete(path);
      files.load(path, null);
    }
    await Promise.all([...there].map(async ([path, updatedAt]) => {
      if (known.get(path) === updatedAt || removed.has(path)) return;
      known.set(path, updatedAt);
      const data = await userFiles.readBytes(path);
      if (data && known.get(path) === updatedAt) files.load(path, { data, time: Math.floor(updatedAt / 1000) }); // or Lua has written it meanwhile
    }));
  };
  await userFiles.ready;
  await update();
  userFiles.subscribe(() => update().catch((err) => console.error("Cannot read the files of Starfall:", err)));
  return files;
}
