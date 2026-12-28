// js/libs/files.js
// Files that chips read, write and play: which types there are, their paths and their bytes. The list of types is the one of the game
// (file_extensions in core/e2lib.lua) with more that is only data. Everything else counts as unsafe: nothing that a
// computer runs or mounts, no pages, scripts and documents with scripts (.svg, .pdf, .lua, .iso) may get into it.

const TEXTS = ["txt", "dat", "json", "xml", "csv", "tsv", "log", "md", "ini", "cfg", "yaml", "yml", "toml", "srt", "nfo", "e2"];
const PICTURES = ["png", "jpg", "jpeg", "bmp", "gif", "webp", "avif", "ico", "tif", "tiff", "tga", "dds", "pcx", "psd", "ppm", "pgm", "pbm", "qoi"];
const MUSIC = ["mid", "midi", "kar", "sf2", "mod", "xm", "s3m", "flac", "m4a", "aac", "opus"]; // not for soundPlay()
const VIDEOS = ["mp4", "webm", "avi", "mkv", "mov", "mpg", "mpeg"];
const PROGRAMS = ["ch8", "c8", "nes", "gb", "gbc", "rom", "bin"]; // of old computers and consoles, for emulators
const ALX_OS_FILES = ["e2e", "e2p", "e2r", "e2z", "gms"]; // its programs and songs
const GAME_FILES = ["dem", "vcd", "gma", "mdl", "phy", "vvd", "vtx", "ani", "vtf", "vmt"];

/** What soundPlay() plays. */
export const SOUND_TYPES = ["wav", "mp3", "ogg"];
/** What fileLoad(), fileWrite() and fileList() know. */
export const DATA_TYPES = [...TEXTS, ...PICTURES, ...SOUND_TYPES, ...MUSIC, ...VIDEOS, ...PROGRAMS, ...ALX_OS_FILES, ...GAME_FILES];

/** Bigger files are not given to a chip by fileLoad(), in KB. */
export const MAX_LOAD_KB = 10240;

/** "a/b.TXT" -> "txt", "" if there is none. */
export const getFileType = (path) => /\.([^./\\]+)$/.exec(path)?.[1].toLowerCase() ?? "";

export const isDataFile = (path) => DATA_TYPES.includes(getFileType(path));
export const isSoundFile = (path) => SOUND_TYPES.includes(getFileType(path));

/** Bytes of a file. Binary data has a byte in every character, any other text becomes UTF-8. */
export function toFileBytes(text) {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code > 0xff) return new TextEncoder().encode(text);
    bytes[i] = code;
  }
  return bytes;
}
