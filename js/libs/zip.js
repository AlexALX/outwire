// js/libs/zip.js
// Zip files, which Windows opens without other programs. Only what is needed for texts: no passwords and nothing above 4 GB. Browsers and
// Node pack and unpack the data by themselves.

const LOCAL = 0x04034b50, CENTRAL = 0x02014b50, END = 0x06054b50; // what each part starts with
const LOCAL_SIZE = 30, CENTRAL_SIZE = 46, END_SIZE = 22; // bytes without names
const VERSION = 20; // 2.0, the first one with folders and deflate
const UTF8 = 0x0800, ENCRYPTED = 1; // flags
const STORED = 0, DEFLATED = 8;
const MAX_COUNT = 0xffff, MAX_SIZE = 0xffffffff, MAX_COMMENT = 0xffff;
const MB = 1024 * 1024;
const MAX_UNPACKED = 100 * MB; // of one zip file: a small one can have gigabytes in it, and they would stop the page

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

function getCrc(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Date and time as DOS has them, in one number: local time, steps of two seconds, not before 1980. */
function toDosTime(date) {
  const year = Math.min(Math.max(date.getFullYear(), 1980), 2107);
  const day = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  return day * 0x10000 + time;
}

/** One part of the file from pairs of [bytes of the number, number]. */
function pack(...fields) {
  const bytes = new Uint8Array(fields.reduce((sum, [size]) => sum + size, 0)), view = new DataView(bytes.buffer);
  let at = 0;
  for (const [size, value] of fields) {
    if (size === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
    at += size;
  }
  return bytes;
}

function join(parts) {
  const bytes = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0));
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.length;
  }
  return bytes;
}

/** Fails as soon as more than maxSize bytes come out. */
async function pipeBytes(bytes, stream, maxSize = Infinity) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader(), parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return join(parts);
    size += value.length;
    if (size > maxSize) {
      reader.cancel().catch(() => {});
      throw new Error("There is more data than expected");
    }
    parts.push(value);
  }
}

const compress = async (bytes) => pipeBytes(bytes, new CompressionStream("deflate-raw"));

function createUnpacker() {
  try {
    return new DecompressionStream("deflate-raw");
  } catch (err) {
    throw new Error("This browser is too old to unpack zip files", { cause: err });
  }
}

/** What does not get smaller, or cannot be packed by an older browser, is stored as it is. */
async function packData(bytes) {
  const packed = await compress(bytes).catch(() => null);
  return packed && packed.length < bytes.length ? { method: DEFLATED, data: packed } : { method: STORED, data: bytes };
}

/**
 * Makes a zip file.
 * @param {{ path: string, content: string|Uint8Array, date?: Date }[]} files path: with "/" between folders, no two the same
 * @returns {Promise<Uint8Array>}
 */
export async function createZip(files) {
  if (files.length > MAX_COUNT) throw new Error("Too many files for a zip file");
  const encoder = new TextEncoder(), now = new Date();
  const packed = await Promise.all(files.map(async ({ path, content, date = now }) => {
    const bytes = typeof content === "string" ? encoder.encode(content) : content;
    const { method, data } = await packData(bytes), name = encoder.encode(path);
    // The same fields are before the data and in the list at the end
    const fields = [
      [2, VERSION], [2, UTF8], [2, method], [4, toDosTime(date)], [4, getCrc(bytes)], [4, data.length], [4, bytes.length], [2, name.length], [2, 0]
    ];
    return { name, data, fields };
  }));

  const parts = [], list = [];
  let offset = 0;
  for (const { name, data, fields } of packed) {
    parts.push(pack([4, LOCAL], ...fields), name, data);
    list.push(pack([4, CENTRAL], [2, VERSION], ...fields, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]), name);
    offset += LOCAL_SIZE + name.length + data.length;
  }
  const listBytes = join(list);
  if (offset + listBytes.length > MAX_SIZE) throw new Error("Too much data for a zip file");
  const count = files.length;
  return join([...parts, listBytes, pack([4, END], [2, 0], [2, 0], [2, count], [2, count], [4, listBytes.length], [4, offset], [2, 0])]);
}

/** Does a file start as a zip file with something in it? */
export const isZip = (bytes) => bytes.length >= END_SIZE && new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true) === LOCAL;

function findEnd(view) {
  const last = view.byteLength - END_SIZE;
  for (let at = last; at >= Math.max(last - MAX_COMMENT, 0); at--) {
    if (view.getUint32(at, true) === END) return at;
  }
  throw new Error("The zip file is damaged: its list of files is missing");
}

async function readEntry(bytes, view, { path, flags, method, crc, packedSize, size, offset }) {
  if (flags & ENCRYPTED) throw new Error(`"${path}" has a password`);
  if (method !== STORED && method !== DEFLATED) throw new Error(`"${path}" is packed in a way that is not supported`);
  const damaged = `"${path}" is damaged in the zip file`;
  if (offset + LOCAL_SIZE > bytes.length || view.getUint32(offset, true) !== LOCAL) throw new Error(damaged);
  const start = offset + LOCAL_SIZE + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true);
  const data = bytes.subarray(start, start + packedSize);
  const content = method === STORED ? data : await pipeBytes(data, createUnpacker(), size).catch((err) => {
    throw new Error(damaged, { cause: err });
  });
  if (content.length !== size || getCrc(content) !== crc) throw new Error(damaged);
  return content;
}

/**
 * Lists what is in a zip file, also in those of other programs. Nothing is unpacked before read().
 * @param {Uint8Array} bytes
 * @param {{ maxSize?: number }} [options] maxSize: how many bytes all calls of read() may unpack together
 * @returns {{ path: string, size: number, read: () => Promise<Uint8Array> }[]} without folders. read() fails if the data is damaged or too big
 */
export function readZip(bytes, { maxSize = MAX_UNPACKED } = {}) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), decoder = new TextDecoder();
  const end = findEnd(view), count = view.getUint16(end + 10, true), entries = [];
  let at = view.getUint32(end + 16, true), left = maxSize;
  const read = async (entry) => {
    if (entry.size > left) throw new Error(`The zip file has too much in it, only ${Math.floor(maxSize / MB)} MB can be unpacked`);
    left -= entry.size; // readEntry() does not unpack more than that
    return readEntry(bytes, view, entry);
  };
  for (let i = 0; i < count; i++) {
    if (at + CENTRAL_SIZE > bytes.length || view.getUint32(at, true) !== CENTRAL) throw new Error("The zip file is damaged");
    const nameEnd = at + CENTRAL_SIZE + view.getUint16(at + 28, true);
    const entry = {
      path: decoder.decode(bytes.subarray(at + CENTRAL_SIZE, nameEnd)).replaceAll("\\", "/"),
      flags: view.getUint16(at + 8, true),
      method: view.getUint16(at + 10, true),
      crc: view.getUint32(at + 16, true),
      packedSize: view.getUint32(at + 20, true),
      size: view.getUint32(at + 24, true),
      offset: view.getUint32(at + 42, true)
    };
    if (!entry.path.endsWith("/")) entries.push({ path: entry.path, size: entry.size, read: () => read(entry) });
    at = nameEnd + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return entries;
}
