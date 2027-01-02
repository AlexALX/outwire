// js/ui/editor/starfall/chip_errors.js
// Errors of Starfall chips as texts, and how to look for them in codes that do not run.

const PLACES = [/^(?:.* errored with: )?SF:(.+?):(\d+): /, /^In file (.+?):(\d+), /]; // errors of Lua, and of the directives

/** Where an error is. @returns {{ file: string, line: number, column: number }|null} null: it does not say it */
export function findErrorPlace(text) {
  const [, file, line] = PLACES.map((place) => place.exec(text)).find(Boolean) ?? [];
  return file ? { file, line: Number(line), column: 1 } : null;
}

/** An error without what everybody knows. */
export const shortenError = (text) => text.replace(/^SF:/, "");

/** Finds mistakes in the codes of an AdvDupe2 file, see ChangedChip in ../languages/e2_dupes.js. @param {{ start: Function, check: Function }} starfall */
export const createChecker = (starfall) => ({
  async check(files, data) {
    await starfall.start();
    return starfall.check(files, data);
  }
});
