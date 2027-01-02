// js/glua/game/file_api.js
// Files for lua/files.js: the folder data/ of the game, and the code of addons. Of the other files of the game there are none.

import { encodeByteText } from "../../libs/lua/byte_text.js";
import { LuaResults } from "../lua_state.js";

const normalizePath = (path) => path.replace(/[\\/]+/g, "/").replace(/^\/|\/$/g, "");
const toPathPattern = (pattern) => new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replaceAll("*", ".*")}$`, "i");
const SORTS = {
  __proto__: null, // a script gives the name
  nameasc: (a, b) => (a.name < b.name ? -1 : 1),
  namedesc: (a, b) => (a.name < b.name ? 1 : -1),
  dateasc: (a, b) => a.time - b.time,
  datedesc: (a, b) => b.time - a.time
};

const number = new DataView(new ArrayBuffer(8));
const toView = (data) => {
  const bytes = encodeByteText(data);
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
};
const takeBytes = (count) => new Uint8Array(number.buffer.slice(0, count));

const NUMBERS = {
  bytes_to_number: (data) => (data.length === 4 ? toView(data).getFloat32(0, true) : toView(data).getFloat64(0, true)),
  number_to_bytes(value, count) {
    if (count === 4) number.setFloat32(0, value, true);
    else number.setFloat64(0, value, true);
    return takeBytes(count);
  },
  bytes_to_uint64: (data) => String(toView(data).getBigUint64(0, true)),
  uint64_to_bytes(text) {
    number.setBigUint64(0, BigInt.asUintN(64, BigInt(/^\d+$/.test(text) ? text : 0)), true);
    return takeBytes(8);
  }
};

/** @param {import("./realm.js").Realm} realm @returns {Record<string, Function>} functions of `host` in Lua */
export function createFileApi({ scripts, files }) {
  /** Where a path of a place is: in data/ or lua/, which are folders of the place "GAME" too. */
  const locate = (path, place) => {
    const name = normalizePath(path);
    if (place === "DATA") return { isData: true, name: name.toLowerCase() };
    if (place === "LUA") return { isData: false, name };
    const [, folder, rest] = /^(data|lua)(?:\/(.*))?$/i.exec(name) ?? [];
    if (!folder) return null;
    return folder.toLowerCase() === "data" ? { isData: true, name: (rest ?? "").toLowerCase() } : { isData: false, name: rest ?? "" };
  };
  const find = (path, place) => {
    const at = locate(path, place);
    if (!at) return null;
    if (at.isData) return files.get(at.name);
    return scripts.has(at.name) ? { data: scripts.get(at.name), time: 1 } : null;
  };
  const listAll = (at) => (!at ? [] : at.isData ? files.listAll() : [...scripts.keys()]);
  const isFolder = (path, place) => {
    const at = locate(path, place);
    return Boolean(at) && (at.name === "" || listAll(at).some((name) => name.startsWith(`${at.name}/`)));
  };
  /** @returns {string|null} null: the path goes out of the folder, the game does not write there either */
  const toDataPath = (path) => {
    const name = normalizePath(path).toLowerCase();
    return name.split("/").some((part) => part === ".." || part === ".") ? null : name;
  };
  const change = (path, run) => {
    const name = toDataPath(path);
    return name === null ? false : run(name);
  };

  return {
    ...NUMBERS,
    read_code: (path) => scripts.get(path),
    read_file: (path, place) => find(path, place)?.data,
    file_time: (path, place) => find(path, place)?.time ?? 0,
    file_exists: (path, place) => find(path, place) !== null || isFolder(path, place),
    is_folder: isFolder,
    write_file: (path, data, isPart) => change(path, (name) => files.write(name, data, isPart)),
    delete_file: (path) => change(path, (name) => files.remove(name)),
    create_folder: (path) => change(path, (name) => files.addFolder(name)),
    find_files(pattern, place, sorting = "nameasc") {
      const end = pattern.lastIndexOf("/") + 1, at = locate(pattern.slice(0, end), place), wanted = toPathPattern(pattern.slice(end));
      const start = at?.name ? `${at.name}/` : "", found = [new Map(), new Map()]; // files and folders, by their names
      for (const path of listAll(at)) {
        if (!path.startsWith(start)) continue;
        const [name, ...rest] = path.slice(start.length).split("/");
        if (!name || !wanted.test(name)) continue;
        const time = at.isData ? files.get(path)?.time ?? 0 : 1, list = found[rest.length ? 1 : 0];
        list.set(name, { name, time: Math.max(time, list.get(name)?.time ?? 0) });
      }
      return new LuaResults(...found.map((list) => [...list.values()].sort(SORTS[sorting] ?? SORTS.nameasc).map(({ name }) => name)));
    }
  };
}
