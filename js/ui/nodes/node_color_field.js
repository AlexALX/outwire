// js/ui/nodes/node_color_field.js
// The color of cards in the inspector: "color" of their nodes.

import { createColorField } from "./color_field.js";
import { getComponentKind } from "./component_kinds.js";

const COLORS = ["#f06060", "#f0a050", "#e6cf5c", "#4ac274", "#50d0d0", "#5a9cf0", "#a08cf0", "#e07ab8"];

/** "#rrggbb" of the group of a component. */
const getUsualColor = ({ entity }) =>
  getComputedStyle(document.body).getPropertyValue(`--kind-${getComponentKind(entity.className).color}`).trim();

/**
 * @param {import("../../circuit/circuit_node.js").CircuitNode[]} nodes at least one, all of them get the same color
 * @param {{ onStart: () => (() => void), onChange: (color: string) => void }} handlers see createColorField()
 * @returns {{ el: HTMLElement, update: () => void }} update: after somebody else has changed it, e.g. undo
 */
export function createNodeColorField(nodes, { onStart, onChange }) {
  const { el, update } = createColorField({
    label: "Color of the card",
    colors: COLORS,
    usual: { title: "Usual color", getColor: () => getUsualColor(nodes[0]) },
    onStart,
    onChange
  });
  el.dataset.hint = "E2 gets it from getColor() and can change it with setColor(), as with the Color tool of the game.";
  return {
    el,
    update() {
      const [color, ...others] = new Set(nodes.map((node) => node.color));
      update(others.length ? null : color); // null: they have different ones
    }
  };
}
