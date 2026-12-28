// js/ui/nodes/blueprints/saved_blueprints.js
// The circuits and parts that the user has saved in the browser. Both are blueprints and can be opened or put into another circuit, a
// part is only meant for that. What is saved is a copy: circuits that were made of it do not change with it.

import { getHostedIds, readBlueprint } from "../../../circuit/blueprint.js";
import { decodeBlueprintFile, encodeBlueprintFile } from "../../../circuit/blueprint_file.js";
import { countChips } from "../../../circuit/code_links.js";
import { SavedLists } from "../saved_lists.js";

const MAX_UNPACKED = 1024 * 1024 * 1024; // what is saved here was in the memory of this browser before

/** @typedef {"circuits"|"parts"} Kind */
/**
 * @typedef {{ name: string, nodes: number, links: number, size: number, updatedAt: number }} SavedBlueprint
 *   links: chips that are saved without their code, size: bytes that it takes in the browser
 */

/**
 * @typedef {object} BlueprintStore a ListStore of saved_lists.js, js/platform/blueprint_store.js
 * @property {(kind: Kind, entry: SavedBlueprint, bytes: Uint8Array) => Promise<void>} put
 * @property {(kind: Kind, name: string) => Promise<Uint8Array|null>} getData
 */

export const BLUEPRINT_KINDS = Object.freeze({ circuits: "Circuits", parts: "Parts" });

export class SavedBlueprints extends SavedLists {
  /** @param {BlueprintStore} store */
  constructor(store) {
    super(store, Object.keys(BLUEPRINT_KINDS));
  }

  /**
   * Adds a blueprint or replaces the one with the same name. It fails if there is no room.
   * @param {Kind} kind
   * @param {object} blueprint
   */
  async save(kind, name, blueprint) {
    const { entities } = readBlueprint(blueprint);
    const bytes = await encodeBlueprintFile({ ...blueprint, info: { ...blueprint.info, name } }, { compress: true, fileName: name });
    const { links } = countChips({ entities }), nodes = entities.length - getHostedIds(entities).size;
    await this.store.put(kind, { name, nodes, links, size: bytes.length, updatedAt: Date.now() }, bytes);
    await this.update([kind]);
  }

  /** A new copy each time, with the name that it has here. @param {Kind} kind */
  async open(kind, name) {
    const bytes = await this.store.getData(kind, name);
    if (!bytes) throw new Error(`"${name}" is not saved any more.`);
    const blueprint = JSON.parse(await decodeBlueprintFile(bytes, { maxSize: MAX_UNPACKED }));
    return { ...blueprint, info: { ...blueprint.info, name } };
  }
}
