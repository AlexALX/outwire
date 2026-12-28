// js/ui/common/save_file.js
// Gives a file to the user. A browser that can asks where to save it, the others download it.

/**
 * Opens the "Save as" window of the browser (File System Access API), so that the user picks where the file goes, whatever the browser
 * does by default with files of this type. Call it before anything that takes time: it needs the click of the user.
 * @param {{ fileName: string, id: string, types?: object[] }} options id: the browser remembers the folder for it
 * @returns {Promise<FileSystemFileHandle|null|undefined>} null: the user has cancelled it, undefined: the browser cannot do it
 */
export async function pickSaveTarget({ fileName, id, types }) {
  if (typeof window.showSaveFilePicker !== "function") return undefined;
  try {
    return await window.showSaveFilePicker({ suggestedName: fileName, id, types });
  } catch (err) {
    if (err?.name === "AbortError") return null;
    // E.g. the click is too long ago or the page is not allowed to use it
    console.warn("Save dialog is not available, downloading instead:", err);
    return undefined;
  }
}

/** Writes into the file from pickSaveTarget(), or downloads it. @returns {Promise<string>} the name that the file has got */
export async function saveBlob(blob, fileName, target) {
  if (!target) {
    downloadBlob(blob, fileName);
    return fileName;
  }
  const writable = await target.createWritable();
  await writable.write(blob);
  await writable.close();
  return target.name || fileName;
}

function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
