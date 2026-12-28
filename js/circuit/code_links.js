// js/circuit/code_links.js
// Blueprints that do not have the codes of their chips, but only say which files these run ("codeFile" of a chip). Such a blueprint is
// small, and its chips always get the newest code.

const CHIP_CLASS = "gmod_wire_expression2";

const hasCode = ({ code }) => typeof code === "string";
const getPath = ({ config }) => (typeof config?.codeFile?.path === "string" ? config.codeFile.path : "");

/** @param {{ entities: object[] }} blueprint @returns {{ chips: number, links: number }} links: chips without a code of their own */
export function countChips({ entities }) {
  const chips = entities.filter(({ className }) => className === CHIP_CLASS);
  return { chips: chips.length, links: chips.filter((chip) => !hasCode(chip)).length };
}

/**
 * Takes the codes out of a blueprint. A chip keeps its own if nobody knows its file, or if the user has given it another code than that of
 * the file. Without the code there are no variables either: they belong to it.
 * @template {{ entities: object[] }} T
 * @param {T} blueprint is not changed
 * @param {(path: string) => boolean} isFile will this file be there?
 * @returns {T}
 */
export function linkCodes(blueprint, isFile) {
  const link = (record) => {
    const path = getPath(record);
    if (record.className !== CHIP_CLASS || !hasCode(record) || !path || record.config.codeFile.isEdited || !isFile(path)) return record;
    const { code: _code, includeFiles: _includeFiles, vars: _vars, ...rest } = record;
    return rest;
  };
  return { ...blueprint, entities: blueprint.entities.map(link) };
}

/**
 * Gives the chips of a blueprint that was made by linkCodes() their codes.
 * @template {{ entities: object[] }} T
 * @param {T} blueprint from readBlueprint(), it is not changed
 * @param {(path: string) => Promise<string|null>} read null: there is no such file
 * @returns {Promise<{ blueprint: T, missing: string[] }>} missing: files that cannot be read, their chips have an empty code
 */
export async function loadLinkedCodes(blueprint, read) {
  const isLink = (record) => record.className === CHIP_CLASS && !hasCode(record) && getPath(record);
  const paths = [...new Set(blueprint.entities.filter(isLink).map(getPath))];
  const codes = new Map(await Promise.all(paths.map(async (path) => [path, await read(path).catch(() => null)])));
  const entities = blueprint.entities.map((record) => (isLink(record) ? { ...record, code: codes.get(getPath(record)) ?? "" } : record));
  return { blueprint: { ...blueprint, entities }, missing: paths.filter((path) => codes.get(path) === null) };
}
