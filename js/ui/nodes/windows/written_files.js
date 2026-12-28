// js/ui/nodes/windows/written_files.js
// Files that chips write with fileWrite() and fileAppend(). In the game they appear in
// data/e2files on the computer of the player, here the page offers to save them, see
// written_file_modal.js.

import { getFileType, isDataFile } from "../../../libs/files.js";
import { isZip, readZip } from "../../../libs/zip.js";
import { listSome } from "../saved_lists.js";

const QUIET_MS = 1000;
const DAY_S = 24 * 60 * 60;

/**
 * A chip writes a big file in parts over many ticks and never says which one is the last,
 * so a file is ready when nothing has been written to it for a while.
 * @param {object} options
 * @param {(file: { name: string, path: string, chipId: string, read: () => Promise<Uint8Array|null>, remove: () => void }) => void} options.onReady
 * @param {() => boolean} [options.isPaused] the page is hidden: browsers slow it down so much
 *   that a pause between two parts says nothing
 */
export function createWrittenFiles({ onReady, isPaused = () => false, quietMs = QUIET_MS }) {
  const timers = new Map(); // path -> timer

  const wait = (file, wasPaused = false) => {
    clearTimeout(timers.get(file.path));
    timers.set(file.path, setTimeout(() => {
      const paused = isPaused();
      if (paused || wasPaused) {
        wait(file, paused);
        return;
      }
      timers.delete(file.path);
      onReady(file);
    }, quietMs));
  };

  return {
    /** Something was written to the file. */
    add: (file) => wait(file)
  };
}

/**
 * The name to offer for a file. The game lets chips write only a few types of files, so ALX OS
 * downloads "logo.bmp" as "logo.bmp_1798023243.txt"; on the computer it gets its own name back.
 */
export function suggestFileName(name) {
  const base = String(name).split("/").pop();
  return addFileType(base.replace(/^(.+\.[a-z0-9]{1,8})_\d{9,}\.txt$/i, "$1"));
}

const BAD_PATH = /[\x00-\x1f<>:"|?*]|(?:^|\/)\.\.(?:\/|$)|^\//; // it leads out of its folder, or Windows makes something else of it

/**
 * What a zip file should not have in it: files of other types, also zip files, whose files nobody has looked at. Nothing is unpacked for that.
 * @param {Uint8Array} bytes @returns {string[]|null} paths, null: it is no zip file, or a damaged one
 */
export function findUnsafeFiles(bytes) {
  try {
    if (!isZip(bytes)) return null;
    return readZip(bytes).map(({ path }) => path).filter((path) => !isDataFile(path) || BAD_PATH.test(path));
  } catch {
    return null;
  }
}

/** Is it a zip file by its name? Those for the game are called "a.zip.txt", and the programs of ALX OS are zip files too. */
const isZipName = (name) => /\.(?:zip|e2z)(?:\.txt)?$/i.test(name);

/** A name with a type. System files of ALX OS are texts, but Windows calls its drivers so: "boot.sys" -> "boot.sys.txt". */
export function addFileType(name) {
  const clean = name.replace(/[. ]+$/, ""); // Windows leaves these out
  return clean && ["", "sys"].includes(getFileType(clean)) ? `${clean}.txt` : clean;
}

/**
 * Why a file of a chip may not be saved. The chip can be of anybody, so only files of known types get onto the computer.
 * @param {string[]} names what the chip and the user call it, all of them have to be safe
 * @param {Uint8Array} bytes
 * @returns {string} "" if it may
 */
export function findDanger(names, bytes) {
  const start = "This file is unsafe and cannot be saved";
  for (const name of names) {
    const type = getFileType(name), unsafe = isZipName(name) ? findUnsafeFiles(bytes) : null;
    if (unsafe?.length) return `${start}. The zip file has in it: ${listSome(unsafe)}.`;
    if (type === "zip" && !unsafe) return `${start}: it is damaged or not a zip file at all.`;
    if (type !== "zip" && !isDataFile(name)) return `${start}: ${type ? `files of the type .${type}` : "files without a type"} are not allowed.`;
  }
  return "";
}

/**
 * Whether ALX OS has made this file for "Download file": its name ends with the time of the
 * download, so no chip reads it later. Other numbers, e.g. the SteamID in a file with the data
 * of a player, are not a time close to now.
 */
export function isOsDownload(name, now = Date.now()) {
  const time = /_(\d{10})\.txt$/.exec(String(name))?.[1];
  return time !== undefined && Math.abs(now / 1000 - Number(time)) < DAY_S;
}
