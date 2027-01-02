// js/ui/nodes/page/node_menu.js
// The menu of the right mouse button or of a long press, for nodes, boards, cables, wires and the empty canvas.

import { createActionMenu } from "../../common/action_menu.js";
import { isTouchScreen } from "../../common/keyboard_shortcuts.js";

const VIEW_TITLES = { full: "All ports", compact: "Used ports", minimal: "Minimal" };

/** @typedef {import("../../common/action_menu.js").MenuItem} MenuItem */

/**
 * @param {object} options
 * @param {object} options.view ReteWorldView
 * @param {object} options.edits what the page can do with the circuit, see nodes_page.js
 * @param {(cursor: { x: number, y: number }) => void} options.openPalette
 * @param {() => void} options.showAll
 * @param {() => void} options.selectSeveral see isSelecting of the view
 */
export function createNodeMenu({ view, edits, openPalette, showAll, selectSeveral }) {
  const menu = createActionMenu();

  // The keys that do the same are no help on a phone, which has other ways for the rest
  const touchItems = (...items) => (isTouchScreen() ? items : []);

  /** The plug of an entity in its socket, or in the socket itself. */
  const getPlugLink = ({ id }) => [...view.world.plugLinks.values()].find(({ plugId, socketId }) => id === plugId || id === socketId);

  /**
   * For all that is selected.
   * @param {object|null} rope a cable that was clicked
   * @returns {MenuItem[]}
   */
  const getNodeItems = (rope) => {
    const entities = view.getSelectedEntities();
    const boards = view.getSelectedBoards();
    const count = entities.length + boards.length;
    const single = count === 1 ? entities[0] : null;
    const opener = single && edits.getOpener(single);
    const link = single && getPlugLink(single);
    const chips = entities.filter(edits.canUpload);
    const shown = entities.filter(edits.canShow);
    const areInScene = shown.every(edits.isInScene); // or else those that are missing go there
    const upload = { title: chips.length > 1 ? `Upload files of ${chips.length} chips` : "Upload its file again", icon: "open", run: () => edits.upload(chips) };
    const what = !boards.length ? "nodes" : entities.length ? "things" : "boards";
    return [
      ...(opener ? [{ title: opener.title, icon: opener.icon, key: "Double click", run: opener.open }] : []),
      ...(single && !opener?.isWindow && shown.length ? [
        { title: "Open in a window", icon: "float", run: () => edits.openWindow(single) }
      ] : []),
      ...(shown.length ? [{
        title: areInScene ? "Remove from the scene" : "Add to the scene", icon: "scene", run: () => edits.setInScene(shown, !areInScene)
      }] : []),
      ...(chips.length ? [upload] : []),
      ...(link ? [{ title: "Pull the plug out", icon: "plug", run: () => view.removeWire({ plugLinkId: link.id }) }] : []),
      ...(rope ? [
        { title: "Remove the cable", icon: "cable", key: "Double click", run: () => view.removeCable(rope) }
      ] : []),
      { title: "Duplicate", icon: "copy", key: "Ctrl+D", run: edits.duplicate },
      { title: "Copy", key: "Ctrl+C", run: edits.copy },
      { title: "Save as part...", icon: "save", run: edits.saveAsPart },
      ...touchItems({ title: "Select more", icon: "select", run: selectSeveral, isOff: view.isSelecting }),
      null,
      ...(entities.length ? [
        ...Object.entries(VIEW_TITLES).map(([id, title]) => ({ title, run: () => edits.setCardView(id) })),
        null
      ] : []),
      { title: count > 1 ? `Delete ${count} ${what}` : "Delete", icon: "trash", key: "Delete", run: edits.remove },
      ...(boards.length ? [
        { title: "Delete with all that is on it", icon: "trash", key: "Shift+Delete", run: edits.removeWithContent }
      ] : [])
    ];
  };

  /** @returns {MenuItem[]} */
  const getWireItems = (wire) => [
    { title: view.describeWire(wire), isTitle: true },
    {
      title: wire.wireId ? "Remove the wire" : wire.linkedId ? "Remove the link" : "Pull the plug out",
      icon: "trash", key: "Double click", run: () => view.removeWire(wire)
    }
  ];

  /** @returns {MenuItem[]} */
  const getCanvasItems = (cursor) => [
    { title: "Add component...", icon: "plus", key: "Tab", run: () => openPalette(cursor) },
    { title: "Paste", key: "Ctrl+V", run: () => edits.paste(view.toCanvas(cursor.x, cursor.y)), isOff: !edits.canPaste() },
    null,
    { title: "Select all", key: "Ctrl+A", run: edits.selectAll },
    ...touchItems({ title: "Select several", icon: "select", run: selectSeveral, isOff: view.isSelecting }),
    { title: "Show everything", icon: "fit", key: "F", run: showAll }
  ];

  return {
    el: menu.el,

    /**
     * @param {{ items?: object[], rope?: object, wire?: object }|null} target see findAt() of the view, null: the canvas. The menu of nodes
     *   and boards is for all that is selected
     */
    open(target, cursor) {
      const items = target?.wire ? getWireItems(target.wire) : target ? getNodeItems(target.rope ?? null) : getCanvasItems(cursor);
      menu.open(items, cursor);
    }
  };
}
