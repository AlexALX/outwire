// js/libs/alx_pc/hdd_layout.js
// What is where on a hard drive of ALX PC: the table of partitions (alx_pc/hdd/_main_) and
// the file system WM1 (alx_pc/hdd/wm1_fs), a FAT with 4 bytes in a sector.

import { getCellText } from "./cells.js";

const SIGNATURE = 0x55aa;
const PARTITIONS = 4;
const TABLE_CELLS = PARTITIONS * 2 + 1; // FS_TBL_SIZE
const TYPES = { 1: "RAW", 2: "WM1" };

const ENTRY_CELLS = 8; // of a file in a folder
const FOLDER = 0x10; // attribute
const FIRST_CLUSTER = 1;
const LAST_LINK = 0xfffc; // larger numbers in a FAT are marks

const low = (value) => value & 0xffff;
const high = (value) => value >>> 16;

/**
 * Places of a WM1 partition, with cells counted from its start. Null: it is not formatted.
 * @param {number} length cells of the partition
 */
function readWm1(read, length) {
  if (high(read(13)) !== SIGNATURE) return null;
  const reserved = low(read(4));
  const perCluster = high(read(4)) + 1;
  const fats = read(5) & 0xff;
  const fatCells = (read(5) >>> 8) & 0xffff;
  const rootCluster = low(read(13));
  const data = reserved + fats * fatCells;
  // The header may be damaged, so no more than there is room for
  const clusters = Math.min(high(read(6)), LAST_LINK, Math.floor((length - data) / perCluster));
  const getStart = (cluster) => data + (cluster - FIRST_CLUSTER) * perCluster;
  const getFat = (index) => reserved + index * fatCells;

  // As wm1_checkFAT(): the first table that begins with the right mark
  let fat = 0;
  while (fat < fats - 1 && (low(read(getFat(fat))) !== low(read(6)) || high(read(getFat(fat))) !== 0xffff)) fat += 1;
  const getNext = (cluster) => {
    const cell = read(getFat(fat) + Math.floor(cluster / 2));
    return cluster % 2 ? high(cell) : low(cell);
  };

  const owners = new Map(); // cluster -> { file, index }
  const files = [];
  const add = (file) => {
    file.clusters = [];
    let { cluster } = file;
    while (cluster > FIRST_CLUSTER && cluster <= clusters && !owners.has(cluster)) {
      owners.set(cluster, { file, index: file.clusters.length });
      file.clusters.push(cluster);
      cluster = getNext(cluster);
    }
    files.push(file);
  };
  add({ path: "/", isFolder: true, cluster: rootCluster });
  // Folders that are found on the way are added to the same list
  for (const { path, isFolder, clusters: chain } of files) {
    if (!isFolder) continue;
    for (const cluster of chain) {
      for (let cell = getStart(cluster); cell + ENTRY_CELLS <= getStart(cluster + 1); cell += ENTRY_CELLS) {
        const first = high(read(cell + 2));
        if (!first) continue;
        const name = getCellText([read(cell), read(cell + 1), low(read(cell + 2))]);
        if (name === "." || name === "..") continue;
        const extension = getCellText([read(cell + 3) & 0xffffff]);
        const isSubfolder = Boolean((read(cell + 3) >>> 24) & FOLDER);
        const fullName = `${path}${name}${extension ? `.${extension}` : ""}`;
        add({ path: isSubfolder ? `${fullName}/` : fullName, isFolder: isSubfolder, cluster: first });
      }
    }
  }

  const parts = [{ name: "Header", cell: 0 }];
  for (let index = 0; index < fats; index += 1) parts.push({ name: `FAT ${index + 1}`, cell: getFat(index) });
  files.sort((a, b) => (a.path < b.path ? -1 : 1));
  for (const { path, clusters: chain } of files) {
    if (chain.length) parts.push({ name: path === "/" ? "/ (root folder)" : path, cell: getStart(chain[0]) });
  }

  const describe = (cell) => {
    if (cell < reserved) return "header";
    if (cell < data) {
      const cluster = ((cell - reserved) % fatCells) * 2;
      return `FAT ${Math.floor((cell - reserved) / fatCells) + 1}, clusters ${cluster} and ${cluster + 1}`;
    }
    const cluster = Math.floor((cell - data) / perCluster) + FIRST_CLUSTER;
    if (cluster > clusters) return "after the last cluster";
    if (cluster === FIRST_CLUSTER) return `cluster ${cluster}, never used`;
    const { file, index } = owners.get(cluster) ?? {};
    // A FAT can say that a cluster is taken, although no folder has its file
    if (!file) return `cluster ${cluster}, ${getNext(cluster) ? "taken, but not by a file" : "free"}`;
    const count = file.clusters.length;
    return `${file.path}, cluster ${cluster}${count > 1 ? ` (${index + 1} of ${count})` : ""}`;
  };
  return { label: getCellText([8, 9, 10, 11].map(read)), parts, describe };
}

/**
 * @param {{ length: number, read: (cell: number) => number }} area memory of the whole hard drive
 * @returns {{ parts: { group: string, name: string, cell: number }[], end: number, describe: (cell: number) => string }|null}
 *   parts: places to go to; end: the cell after the last partition, as the table says it; null: there is no table of partitions
 */
export function readHddLayout(area) {
  if (area.read(TABLE_CELLS - 1) !== SIGNATURE) return null;
  const parts = [{ group: "Hard drive", name: "Table of partitions", cell: 0 }];
  const partitions = [];
  let lastEnd = 0;
  for (let index = 0; index < PARTITIONS; index += 1) {
    const [place, size] = [area.read(index * 2), area.read(index * 2 + 1)];
    const type = size & 0xff;
    if (!type) continue;
    const start = place >>> 8;
    lastEnd = Math.max(lastEnd, start + (size >>> 8));
    const end = Math.min(area.length, start + (size >>> 8));
    const fs = type === 2 ? readWm1((cell) => area.read(start + cell), end - start) : null;
    const kind = `${TYPES[type] ?? `type ${type}`}${fs?.label ? ` "${fs.label}"` : ""}`;
    const title = `Partition ${index + 1}, ${kind}`;
    partitions.push({ title, start, end, fs });
    for (const { name, cell } of fs?.parts ?? [{ name: "Start", cell: 0 }]) {
      parts.push({ group: title, name, cell: start + cell });
    }
  }
  return {
    parts,
    end: lastEnd,
    describe(cell) {
      if (cell < TABLE_CELLS) {
        const of = cell === TABLE_CELLS - 1 ? "signature" : `partition ${Math.floor(cell / 2) + 1}`;
        return `Table of partitions: ${of}`;
      }
      const partition = partitions.find(({ start, end }) => cell >= start && cell < end);
      if (!partition) return "Outside of the partitions";
      const { title, start, fs } = partition;
      return `${title}: ${fs ? fs.describe(cell - start) : "no file system"}`;
    }
  };
}

/**
 * What goes wrong with a hard drive if only one of its banks is taken, "": nothing.
 * @param {ArrayLike<number>[]} banks cells of all banks
 * @param {number} index of the one that is taken
 */
export function describeBankLoss(banks, index) {
  const { length } = banks[0];
  const layout = readHddLayout({ length: length * banks.length, read: (cell) => banks[Math.floor(cell / length)]?.[cell % length] ?? 0 });
  if (layout && index) return "The file system will be damaged: its table of partitions is in bank 1.";
  // Also if the others are empty: the chips go on to write there
  if (layout?.end > length) {
    return `The file system will be damaged: its partitions take ${Math.ceil(layout.end / length)} banks, and beyond this one no files can be written.`;
  }
  return banks.some((cells, i) => i !== index && cells.some(Boolean)) ? "Other banks have data too, it will not be in this file." : "";
}
