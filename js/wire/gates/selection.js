// js/wire/gates/selection.js
// Port of wire/gates/selection.lua.
import { luaMod } from "../../libs/lua/math.js";
import { clamp, eight, EIGHT_NUMBERS, numbers } from "./gate_helpers.js";

const NO_SEGMENTS = "0000000";
const SEGMENTS = Object.freeze([
  "1111110", "0110000", "1101101", "1111001", "0110011", "1011011", "1011111", "1110000", "1111111", "1111011"
]);

export const SELECTION_GATES = {
  min: {
    name: "Minimum (Smallest)",
    description: "Outputs the least of 8 values.",
    ...EIGHT_NUMBERS,
    output: (_gate, ...values) => Math.min(...values),
    label: (out, ...inputs) => `min(${inputs.join(", ")}) = ${out}`
  },
  max: {
    name: "Maximum (Largest)",
    description: "Outputs the greatest of 8 values.",
    ...EIGHT_NUMBERS,
    output: (_gate, ...values) => Math.max(...values),
    label: (out, ...inputs) => `max(${inputs.join(", ")}) = ${out}`
  },
  minmax: {
    name: "Value Range",
    description: "Clamps the value to between Min and Max.",
    inputs: numbers("Min", "Max", "Value"),
    output: (_gate, min, max, value) => clamp(value, Math.min(min, max), Math.max(min, max)),
    label: (out, min, max, value) => `Min: ${min}  Max: ${max}  Value: ${value} = ${out}`
  },
  if: {
    name: "If Then Else",
    description: "Outputs B if A is greater than 0, otherwise C.",
    inputs: numbers("A", "B", "C"),
    output: (_gate, a, b, c) => (a > 0 ? b : c),
    label: (out, a, b, c) => `if ${a} then ${b} else ${c} = ${out}`
  },
  select: {
    name: "Select (Choice)",
    description: "Outputs the input with the number Choice, 1 is A.",
    inputs: { Choice: "n", ...eight("n") },
    output: (_gate, choice, ...values) => values[Math.floor(choice) - 1] ?? 0,
    label: (out, choice) => `Select Choice:${choice} Out:${out}`
  },
  router: {
    name: "Router",
    description: "Outputs the Data to the desired index (Path).",
    inputs: numbers("Path", "Data"),
    outputs: eight("n"),
    output: (_gate, path, data) => Array.from("ABCDEFGH", (_, index) => (index === Math.floor(path) - 1 ? data : 0)),
    label: (_out, path, data) => `Router Path:${path} Data:${data}`
  },
  "7seg": {
    name: "7 Segment Decoder",
    description: "Converts a number to a 7-segment representation.",
    inputs: numbers("A", "Clear"),
    outputs: numbers(..."ABCDEFG"),
    output(_gate, a, clear) {
      const segments = clear > 0 ? NO_SEGMENTS : SEGMENTS[Math.abs(Math.floor(a)) % 10] ?? NO_SEGMENTS;
      return Array.from(segments, Number);
    },
    label: (out, a) => `7-Seg In:${a} Out:${Object.values(out).join("")}`
  },
  timedec: {
    name: "Time/Date decoder",
    description: "Converts a Time in seconds and a Date in days (OS Time and OS Date) to hours, minutes and so on.",
    inputs: numbers("Time", "Date"),
    outputs: numbers("Hours", "Minutes", "Seconds", "Year", "Day"),
    output: (_gate, time, date) => [
      Math.floor(time / 3600),
      luaMod(Math.floor(time / 60), 60),
      luaMod(Math.floor(time), 60),
      Math.floor(date / 366),
      luaMod(Math.floor(date), 366)
    ],
    label: () => "Date decoder"
  }
};
