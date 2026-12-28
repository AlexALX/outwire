// js/wire/gates/gate_helpers.js
// What several groups of gates need, see index.js for the parts of a gate.

/** Inputs or outputs that are numbers. */
export const numbers = (...names) => Object.fromEntries(names.map((name) => [name, "n"]));

/** Inputs of the same type that a gate can have up to 8 of. */
export const eight = (type) => Object.fromEntries([..."ABCDEFGH"].map((name) => [name, type]));

/** What such a gate takes of them: those with a wire, but at least two. */
export const EIGHT_NUMBERS = Object.freeze({ inputs: eight("n"), compactInputs: 2 });

/** A label with all inputs: "A + B = 3". */
export const joinLabel = (separator) => (out, ...inputs) => `${inputs.join(separator)} = ${out}`;

/** math.Clamp() */
export const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

/** CurTime() */
export const curTime = (gate) => gate.world.clock.nowSec();

/** Seconds since the gate has asked the last time, or since its start. */
export function takeDeltaTime(gate) {
  const now = curTime(gate);
  const delta = now - (gate.prevTime ?? now);
  gate.prevTime = now;
  return delta;
}

/** True if an input like "Clk" goes above 0, false while it stays there. */
export function isRising(gate, key, value) {
  const isOn = value > 0;
  const wasOn = gate[key] ?? false;
  gate[key] = isOn;
  return isOn && !wasOn;
}
