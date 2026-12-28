// js/ui/common/user_file_preview.js
// Window that shows one file from "Files and Sounds": a picture, a sound or a text. What it is says its start, not its name: pictures for the
// game are often called "photo.bmp.txt".

import { toLetters } from "../../libs/lua/byte_text.js";
import { closeOnBackdrop, createDialog, drawHeader, formatSize, openDialog } from "./dialog.js";
import { escapeHtml } from "./escape_html.js";

const MAX_TEXT = 200 * 1024; // bytes, more is slow to show
const STARTS = [
  ["image/png", /^\x89PNG/], ["image/jpeg", /^\xff\xd8\xff/], ["image/gif", /^GIF8/], ["image/bmp", /^BM[^]{4}\0\0\0\0/],
  ["image/webp", /^RIFF[^]{4}WEBP/], ["audio/wav", /^RIFF[^]{4}WAVE/], ["audio/ogg", /^OggS/], ["audio/mpeg", /^(?:ID3|\xff[\xe2-\xff])/]
];

/** @param {Uint8Array} bytes @returns {string} its type, "text/plain" or "" for what cannot be shown */
export function findContentType(bytes) {
  const start = toLetters(bytes.subarray(0, 4096));
  return STARTS.find(([, pattern]) => pattern.test(start))?.[0] ?? (start.includes("\0") ? "" : "text/plain");
}

function drawContent(type, url, bytes) {
  if (type.startsWith("image/")) return `<img src="${url}" alt="" />`;
  if (type.startsWith("audio/")) return `<audio src="${url}" controls></audio>`;
  if (!type) return `<p class="window-text">This file is neither a picture nor a sound nor a text.</p>`;
  const text = new TextDecoder().decode(bytes.subarray(0, MAX_TEXT));
  return `<pre tabindex="0">${escapeHtml(text)}</pre>${bytes.length > MAX_TEXT ? `<p class="window-note">Only the start of the file is shown.</p>` : ""}`;
}

/** @param {{ name: string, bytes: Uint8Array }} file */
export async function showFile({ name, bytes }) {
  const type = findContentType(bytes), url = URL.createObjectURL(new Blob([bytes], { type }));
  const dialog = createDialog("window file-preview", name, `
    ${drawHeader({ icon: type.startsWith("audio/") ? "volume" : "file", title: escapeHtml(name), note: formatSize(bytes.length) })}
    <div class="file-preview-body">${drawContent(type, url, bytes)}</div>`);
  closeOnBackdrop(dialog);
  const image = dialog.querySelector("img");
  image?.addEventListener("load", () => {
    dialog.querySelector(".window-title small").textContent = `${image.naturalWidth} x ${image.naturalHeight}, ${formatSize(bytes.length)}`;
  });
  await openDialog(dialog);
  dialog.remove(); // a sound stops too
  URL.revokeObjectURL(url);
}
