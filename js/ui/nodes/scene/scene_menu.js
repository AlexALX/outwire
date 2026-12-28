// js/ui/nodes/scene/scene_menu.js
// The menu of the right mouse button or of a long press in the scene: for a thing there or all that is selected, and for a free place.

import { createActionMenu } from "../../common/action_menu.js";
import { attachContextMenu } from "../../common/context_menu.js";
import { isTouchScreen } from "../../common/keyboard_shortcuts.js";

/**
 * @param {object} options
 * @param {HTMLElement} options.el the scene
 * @param {object} options.scene from createScene()
 * @param {(place: { x: number, y: number }) => void} options.openList what can be added
 * @param {(id: string) => void} options.showNode on the canvas
 * @returns {HTMLElement} the menu
 */
export function createSceneMenu({ el, scene, openList, showNode }) {
  const menu = createActionMenu();
  const touchItems = (...items) => (isTouchScreen() ? items : []);

  const getViewItems = () => [
    { title: "Show the whole scene", icon: "fit", key: "F", run: scene.showAll, isOff: !scene.count },
    scene.isArranging ? { title: "Finish arranging", icon: "check", key: "Esc", run: () => scene.setArranging(false) }
      : { title: "Arrange", icon: "edit", run: () => scene.setArranging(true), isOff: !scene.count },
    { title: "Leave the scene", icon: "scene", key: "S", run: () => scene.setOpen(false) }
  ];

  /** For a free place. */
  const getSceneItems = (cursor) => [
    { title: "Add nodes...", icon: "plus", run: () => openList(cursor) },
    { title: "New label...", icon: "text", run: () => scene.addLabel({ ids: [], cursor }) },
    { title: "New panel...", icon: "board", run: () => scene.addPanel({ ids: [], cursor }) },
    null,
    ...(scene.isArranging ? [
      { title: "Select all", key: "Ctrl+A", run: scene.selectAll, isOff: !scene.count },
      ...touchItems({ title: "Select several", icon: "select", run: scene.selectSeveral, isOff: scene.isSelecting })
    ] : []),
    ...getViewItems()
  ];

  /** @param {string[]} ids */
  const getThingItems = (ids) => {
    const [first] = ids, isSingle = ids.length === 1, { name, kind } = scene.describe(first);
    const panels = ids.filter((id) => scene.describe(id).kind === "panel");
    const isDevice = isSingle && kind === "node";
    // Only while the scene is arranged there are these keys
    const key = (text) => (scene.isArranging ? text : "");
    return [
      { title: isSingle ? name : `${ids.length} selected`, isTitle: true },
      ...(isSingle && !isDevice ? [{ title: `Change the ${kind}...`, icon: "edit", key: key("Double click"), run: () => scene.edit(first) }] : []),
      ...(isDevice ? [
        { title: "Label it...", icon: "text", run: () => scene.addLabel({ ids }) },
        { title: "Show in the circuit", icon: "map", run: () => showNode(first) }
      ] : []),
      ...(isSingle && !isDevice ? [] : [{ title: "Put a panel below...", icon: "board", run: () => scene.addPanel({ ids }) }]),
      ...(panels.length ? [{ title: "Select what is on it", icon: "select", run: () => scene.selectWithContent(ids) }] : []),
      ...(scene.isArranging ? touchItems({ title: "Select more", icon: "select", run: scene.selectSeveral, isOff: scene.isSelecting }) : []),
      null,
      { title: isSingle ? "Remove from the scene" : `Remove ${ids.length} from the scene`, icon: "trash", key: key("Delete"), run: () => scene.remove(ids) },
      ...(panels.length ? [
        { title: "Remove with all that is on it", icon: "trash", key: key("Shift+Delete"), run: () => scene.remove(ids, true) }
      ] : [])
    ];
  };

  attachContextMenu(el, (target, cursor, isFinger) => {
    if (isFinger && target.closest(".scene-zoom, .scene-selection")) return false;
    const id = scene.findAt(target, cursor);
    let ids = id ? [id] : [];
    if (id && scene.isArranging) {
      if (scene.selected.includes(id)) ids = scene.selected;
      else scene.select(ids);
    }
    menu.open(id ? [...getThingItems(ids), ...(scene.isArranging ? [] : [null, ...getViewItems()])] : getSceneItems(cursor), cursor);
    return true;
  });
  return menu.el;
}
