// js/ui/nodes/page/component_list.js
// The lists of the library and of the palette: components to add, and the nodes of the circuit.

import { escapeHtml } from "../../common/escape_html.js";
import { drawFolderTree } from "../../common/folder_tree.js";
import { COMPONENT_GROUPS, getChosenColor, getComponentKind, SITE_PART_PREFIX } from "../component_kinds.js";
import { drawIcon } from "../../common/icons.js";
import { matchesSearch } from "../../common/search.js";

const drawItem = (attribute, { id, title, note, number, icon, color, chosenColor }) => `
  <button type="button" class="side-item" data-${attribute}="${escapeHtml(id)}" data-kind="${color}"${chosenColor ? ` style="--kind: ${chosenColor}"` : ""}>
    ${drawIcon(icon)}<span>${escapeHtml(title)}</span><small>${escapeHtml(note)}</small>${number ? `<small class="side-item-number">${escapeHtml(number)}</small>` : ""}
  </button>`;

const drawGroup = (title, items) => (items.length ? `<h4>${escapeHtml(title)}</h4>${items.join("")}` : "");

/** Items with folders in their paths, one group for each folder. */
function drawFolderGroups(title, items) {
  const getTitle = ({ path = "" }) => [title, ...path.split("/").slice(0, -1)].join(" / ");
  return [...Map.groupBy(items, getTitle)].sort(([a], [b]) => a.localeCompare(b))
    .map(([folder, found]) => drawGroup(folder, found.map((item) => drawItem("component", item)))).join("");
}

/**
 * @param {{ id: string, title: string, note?: string, path?: string }[]} components path: with the folders of a part
 * @param {string} query
 * @param {((folder: string) => boolean)|null} [isOpen] of a folder, null: without a tree of folders. A search looks into all of them
 * @returns {string} HTML, "": none of them is meant
 */
export function drawComponents(components, query, isOpen = null) {
  const found = components.map((component) => ({ ...getComponentKind(component.id), ...component }))
    .filter(({ id, title, note }) => matchesSearch(`${title} ${id} ${note}`, query));
  return Object.entries(COMPONENT_GROUPS)
    .map(([group, title]) => {
      const items = found.filter((item) => item.group === group);
      if (!items.some(({ path }) => path)) return drawGroup(title, items.map((item) => drawItem("component", item)));
      if (query || !isOpen) return drawFolderGroups(title, items);
      const prefix = group === "part" ? "" : `${SITE_PART_PREFIX}${group}/`; // both can have a folder with the same name
      return drawGroup(title, [drawFolderTree(items, { drawItem: (item) => drawItem("component", item), isOpen, prefix })]);
    })
    .join("");
}

/** @returns {{ id: string, title: string, number: string, note: string, board: string, chosenColor: string }[]} everything with a card of its own */
export const listNodes = (view) => view.getCanvasEntities().map((entity) => {
  const node = view.world.nodes.get(entity.id), { name, number } = node.nameParts;
  return {
    ...getComponentKind(entity.className),
    id: entity.id,
    title: name,
    number,
    note: entity.constructor.title,
    chosenColor: getChosenColor(node),
    board: view.getBoardOf(entity)?.displayName ?? ""
  };
});

/** @returns {string} HTML with the nodes by the boards that they stand on, those without one are the last */
export function drawNodes(nodes, query, limit = Infinity) {
  const found = nodes.filter(({ title, number = "", note, board }) => matchesSearch(`${title} ${number} ${note} ${board}`, query)).slice(0, limit);
  const groups = Map.groupBy(found, ({ board }) => board);
  return [...groups].sort(([a], [b]) => !a - !b || a.localeCompare(b))
    .map(([board, items]) => drawGroup(board || (groups.size > 1 ? "Not on a board" : "Nodes"), items.map((item) => drawItem("node", item))))
    .join("");
}
