// js/ui/nodes/cables/cable_hint.js
// What the hint of a cable or a cord says: its type, what both of its ends are plugged into, and what each of them sends to the
// other one. It is shown as the one of a wire, see ../canvas/wire_hint.js.

import { isCord } from "../../../libs/alx_pc/cables.js";
import { CONNECTOR_TYPES } from "../../../libs/alx_pc/connector_types.js";

const NOT_PLUGGED_IN = "Not plugged in";

/** What the hint has in it, see createHintView(). */
export const CABLE_HINT = `
  <small data-text="name"></small>
  <div data-text="first"></div><code class="wire-hint-sends" data-text="firstSends"></code>
  <div data-text="second"></div><code class="wire-hint-sends" data-text="secondSends"></code>`;

/** Zeros say nothing, most ports of a cable have one. */
const isNothing = (value) => value === 0 || value === undefined;

/**
 * @param {import("../../../libs/alx_pc/cables.js").Rope} rope
 * @param {object} options
 * @param {object} options.world the circuit
 * @param {(socket: object) => string} options.getName
 * @param {(value: any) => string} options.format text of a value
 */
export function getCableTexts(rope, { world, getName, format }) {
  const isWithSocket = isCord(rope);
  const [plug, other] = rope.ents;
  const { connector, arrayInput } = plug.config;
  const type = connector ? `${CONNECTOR_TYPES[connector].name} ` : "";

  // A cord belongs to its socket
  const [first, second] = (isWithSocket ? [other, plug] : [plug, other]).map((end) => {
    const socket = isWithSocket && end === other ? end : world.entities.get(end.linkedSocketId);
    if (!socket) return { name: NOT_PLUGGED_IN, sends: "" };
    const values = world.cables.getSentValues(end.id);
    const texts = arrayInput
      ? values.map(([, value]) => format(value))
      : values.filter(([, value]) => !isNothing(value)).map(([name, value]) => `${name}: ${format(value)}`);
    return { name: getName(socket), sends: `sends ${texts.join(", ") || "0"}` };
  });
  const name = `${type}${isWithSocket ? "cord" : "cable"}`;
  return {
    name: name[0].toUpperCase() + name.slice(1),
    first: first.name, firstSends: first.sends, second: second.name, secondSends: second.sends
  };
}
