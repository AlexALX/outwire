// js/platform/files.js
// Files of chips in the browser: what they write and what the user has added is in UserFiles, and they can also read what the site has in
// its folder e2files/. If both have a file, that of the browser counts.

import { createFileStore } from "./file_store.js";
import { UserFiles } from "./user_files.js";

const FOLDER = "e2files/"; // the same on the site and in UserFiles
const SITE_FOLDER = `./${FOLDER}`;

const isHttpPage = () => /^https?:$/.test(location.protocol);

async function readFromSite(path) {
  if (!isHttpPage()) return null;
  const response = await fetch(`${SITE_FOLDER}${path.split("/").map(encodeURIComponent).join("/")}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Failed to read file (${response.status})`);
  return new Uint8Array(await response.arrayBuffer());
}

// The list of all files, see scripts/manifests.mjs
async function listSite(dir) {
  if (!isHttpPage()) return [];
  const response = await fetch(`${SITE_FOLDER}manifest.json`);
  if (response.status === 404) return []; // a site without e2files/
  if (!response.ok) throw new Error(`Failed to list files (${response.status})`);
  const files = await response.json();
  if (!Array.isArray(files)) throw new Error("Invalid file list response");
  const folder = dir.replace(/\/+$/, "").toLowerCase();
  return folder ? files.filter((file) => file.toLowerCase().startsWith(`${folder}/`)) : files;
}

/** The files that this browser keeps for chips. What they have written last is saved before the page goes away. */
export function openUserFiles() {
  const files = new UserFiles(createFileStore());
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) files.save();
  });
  return files;
}

/** The option "files" of createCoreRegistry(). @param {UserFiles} userFiles */
export function createBrowserFiles(userFiles) {
  return {
    /** The text or the bytes of a file, null if there is no such file. */
    read: async (path) => await userFiles.read(FOLDER + path) ?? readFromSite(path),

    write: (path, data, append = false) => userFiles.write(FOLDER + path, data, append),

    async list(dir) {
      await userFiles.ready;
      const own = userFiles.list(FOLDER + dir).map(({ path }) => path.slice(FOLDER.length));
      const known = new Set(own.map((path) => path.toLowerCase()));
      return [...own, ...(await listSite(dir)).filter((path) => !known.has(path.toLowerCase()))];
    }
  };
}
