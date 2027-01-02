// js/wire/gates/index.js
// All gates, a port of lua/wire/gates/ of Wiremod: GateActions. Every group is in the file that it has there.
//
// The parts of a gate:
//   name, description
//   limit          a warning for the user: what the gate cannot do here, although it does it in the game
//   inputs         name -> id of the type
//   compactInputs  inputs without a wire do not count, but the gate gets at least this number of values
//   out            type of the only output, which is "Out", a number if there is no type
//   outputs        name -> id of the type, for gates with several outputs
//   timed          the gate works all the time, otherwise only when an input changes
//   reset(gate)    first values of its memory
//   output(gate, ...values)   the value of "Out", or a list with the values of outputs. Nothing (null) is the
//                  empty value of the type. gate is the memory of this one gate, in which it can keep what it
//                  wants, with entity (the gate itself) and world (js/world/world.js)
//   label(out, ...inputs)     what the card says, all of them are texts: values of the outputs, and what is
//                  wired to the inputs
//   readCell(gate, address), writeCell(gate, address, value)   only gates with a memory have cells

import { ANGLE_GATES } from "./angle.js";
import { ARITHMETIC_GATES } from "./arithmetic.js";
import { ARRAY_GATES } from "./array.js";
import { BITWISE_GATES } from "./bitwise.js";
import { COMPARISON_GATES } from "./comparison.js";
import { ENTITY_GATES } from "./entity.js";
import { FIND_GATES } from "./find.js";
import { HIGHSPEED_GATES } from "./highspeed.js";
import { LOGIC_GATES } from "./logic.js";
import { MEMORY_GATES } from "./memory.js";
import { RANGER_GATES } from "./rangerdata.js";
import { SELECTION_GATES } from "./selection.js";
import { SERVER_GATES } from "./serverinfo.js";
import { STRING_GATES } from "./string.js";
import { TIME_GATES } from "./time.js";
import { TRIG_GATES } from "./trig.js";
import { UNIT_GATES } from "./unitconv.js";
import { VECTOR_GATES } from "./vector.js";

/** Name of a group -> its gates by their ids ("action" in dupes). First those that work with numbers. */
export const GATE_GROUPS = Object.freeze({
  Arithmetic: ARITHMETIC_GATES,
  Comparison: COMPARISON_GATES,
  Logic: LOGIC_GATES,
  Selection: SELECTION_GATES,
  Memory: MEMORY_GATES,
  Time: TIME_GATES,
  Trig: TRIG_GATES,
  Bitwise: BITWISE_GATES,
  "Unit Conversion": UNIT_GATES,
  String: STRING_GATES,
  Vector: VECTOR_GATES,
  Angle: ANGLE_GATES,
  Array: ARRAY_GATES,
  Entity: ENTITY_GATES,
  Ranger: RANGER_GATES,
  Find: FIND_GATES,
  Highspeed: HIGHSPEED_GATES,
  Server: SERVER_GATES
});

const GATES = new Map(Object.entries(GATE_GROUPS).flatMap(([group, gates]) =>
  Object.entries(gates).map(([id, gate]) => [id, Object.freeze({ id, group, ...gate })])));

/** A gate with its id and its group, null if there is no such gate. */
export const getGate = (id) => GATES.get(id) ?? null;

/** How far a word is from the name, the group and the id of a gate: 0 is the best, Infinity: it is not in them. */
function getDistance({ id, group, name }, word) {
  const [ownName, where] = [name.toLowerCase(), `${group} ${name} ${id}`.toLowerCase()];
  if (id.toLowerCase() === word || ownName.startsWith(word)) return 0;
  if (where.split(/[^a-z0-9]+/).some((part) => part.startsWith(word))) return 1;
  return where.includes(word) ? 2 : Infinity;
}

/**
 * Gates that have all words of a text in their name, their group or their id, first those that it fits best.
 * Without a text it is all of them.
 */
export function findGates(text = "") {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return Array.from(GATES.values(), (gate) => ({
    gate,
    distance: words.reduce((sum, word) => sum + getDistance(gate, word), 0)
  }))
    .filter(({ distance }) => distance < Infinity)
    .sort((a, b) => a.distance - b.distance)
    .map(({ gate }) => gate);
}
