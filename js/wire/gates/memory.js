// js/wire/gates/memory.js
// Port of wire/gates/memory.lua.
import { isRising, numbers } from "./gate_helpers.js";

/** Reads and writes the memory of a gate, "Hi-Speed" can only reach the cells from 0 up to its size. */
const makeCellAccess = (size) => ({
  readCell: (gate, address) => (address >= 0 && address < size ? gate.cells.get(address) ?? 0 : 0),
  writeCell(gate, address, value) {
    if (!(address >= 0 && address < size)) return false;
    gate.cells.set(address, value);
    return true;
  }
});

const clearCells = (gate) => {
  gate.cells = new Map();
};

/** lowest: only the smallest one does not take addresses below 0. */
const makeRam = (name, size, lowest = -Infinity) => ({
  name,
  description: "Writes Data to AddrWrite while Clk is greater than 0, and outputs what is at AddrRead.",
  inputs: numbers("Clk", "AddrRead", "AddrWrite", "Data", "Reset"),
  reset: clearCells,
  output(gate, clk, addrRead, addrWrite, data, reset) {
    if (reset > 0) clearCells(gate);
    const address = Math.floor(addrWrite);
    if (clk > 0 && address >= lowest && address < size) gate.cells.set(address, data);
    return gate.cells.get(Math.floor(addrRead));
  },
  label: (out, clk, addrRead, addrWrite, data, reset) =>
    `WriteAddr:${addrWrite}  Data:${data}  Clock:${clk}  Reset:${reset}\nReadAddr:${addrRead} = ${out}`,
  ...makeCellAccess(size)
});

const SCREEN_SIZE = 64;
const isOnScreen = (coordinate) => coordinate >= 0 && coordinate < SCREEN_SIZE;

export const MEMORY_GATES = {
  latch: {
    name: "Latch (Edge triggered)",
    description: "Updates its value to Data when Clk changes and is greater than 0.",
    inputs: numbers("Data", "Clk"),
    output(gate, data, clk) {
      if (isRising(gate, "prevClk", clk)) gate.value = data;
      return gate.value;
    },
    label: (out, data, clk) => `Latch Data:${data}  Clock:${clk} = ${out}`
  },
  dlatch: {
    name: "D-Latch",
    description: "Updates its value to Data when Clk is greater than 0.",
    inputs: numbers("Data", "Clk"),
    output(gate, data, clk) {
      if (clk > 0) gate.value = data;
      return gate.value;
    },
    label: (out, data, clk) => `D-Latch Data:${data}  Clock:${clk} = ${out}`
  },
  srlatch: {
    name: "SR-Latch",
    description: "Outputs 1 when set (S) until it gets reset (R). Nothing changes while both are on.",
    inputs: numbers("S", "R"),
    output(gate, set, reset) {
      if (set > 0 && reset <= 0) gate.value = 1;
      else if (set <= 0 && reset > 0) gate.value = 0;
      return gate.value;
    },
    label: (out, set, reset) => `S:${set} R:${reset} == ${out}`
  },
  rslatch: {
    name: "RS-Latch",
    description: "Outputs 1 when set (S) and not reset (R). Reset is stronger.",
    inputs: numbers("S", "R"),
    output(gate, set, reset) {
      if (set > 0 && reset < 1) gate.value = 1;
      else if (reset > 0) gate.value = 0;
      return gate.value;
    },
    label: (out, set, reset) => `S:${set} R:${reset} == ${out}`
  },
  toggle: {
    name: "Toggle (Edge triggered)",
    description: "Toggles its output between two values when Clk changes.",
    inputs: numbers("Clk", "OnValue", "OffValue"),
    output(gate, clk, onValue, offValue) {
      if (isRising(gate, "prevClk", clk)) gate.isOn = !gate.isOn;
      return gate.isOn ? onValue : offValue;
    },
    label: (out, clk, onValue, offValue) => `Off:${offValue}  On:${onValue}  Clock:${clk} = ${out}`
  },
  wom4: {
    name: "Write Only Memory(4 store)",
    description: "Stores what nobody can read.",
    inputs: numbers("Clk", "AddrWrite", "Data"),
    output: () => 0,
    label: () => "Write Only Memory - 4 store"
  },
  ram8: makeRam("RAM(8 store)", 8, 0),
  ram64: makeRam("RAM(64 store)", 64),
  ram1k: makeRam("RAM(1kb)", 1024),
  ram32k: makeRam("RAM(32kb)", 32768),
  ram128k: makeRam("RAM(128kb)", 131072),
  ram64x64: {
    name: "RAM(64x64 store)",
    description: "A memory with two coordinates. The cell of a point is X + Y * 64.",
    inputs: numbers("Clk", "AddrReadX", "AddrReadY", "AddrWriteX", "AddrWriteY", "Data", "Reset"),
    reset: clearCells,
    output(gate, clk, addrReadX, addrReadY, addrWriteX, addrWriteY, data, reset) {
      if (reset > 0) clearCells(gate);
      const [readX, readY, writeX, writeY] = [addrReadX, addrReadY, addrWriteX, addrWriteY].map(Math.floor);
      // As in the original, one coordinate that fits is enough to write
      if (clk > 0 && (isOnScreen(writeX) || isOnScreen(writeY))) {
        gate.cells.set(writeX + writeY * SCREEN_SIZE, data);
      }
      return isOnScreen(readX) && isOnScreen(readY) ? gate.cells.get(readX + readY * SCREEN_SIZE) : 0;
    },
    label: (out, clk, readX, readY, writeX, writeY, data, reset) =>
      `WriteAddr:${writeX}, ${writeY}  Data:${data}  Clock:${clk}  Reset:${reset}\nReadAddr:${readX}, ${readY} = ${out}`,
    ...makeCellAccess(SCREEN_SIZE ** 2)
  },
  udcounter: {
    name: "Up/Down Counter",
    description: "Increases or decreases when Increment or Decrement change while Clk is greater than 0.",
    inputs: numbers("Increment", "Decrement", "Clk", "Reset"),
    output(gate, increment, decrement, clk, reset) {
      const step = Number(increment > 0) - Number(decrement > 0);
      const state = `${increment > 0},${decrement > 0}`;
      gate.count ??= 0;
      // As in the original: Clk by itself counts only the first time
      if (clk > 0 && gate.prevState !== state) {
        if (reset <= 0) gate.count += step;
        gate.prevState = state;
      }
      if (reset > 0) gate.count = 0;
      return gate.count;
    },
    label: (out, increment, decrement, clk, reset) =>
      `Increment:${increment} Decrement:${decrement} Clk:${clk} Reset:${reset} = ${out}`
  },
  togglewhile: {
    name: "Toggle While(Edge triggered)",
    description: "Toggles its output between two values when Clk changes and While is nonzero.",
    inputs: numbers("Clk", "OnValue", "OffValue", "While"),
    output(gate, clk, onValue, offValue, whileOn) {
      if (whileOn <= 0) gate.isOn = false;
      if (isRising(gate, "prevClk", whileOn > 0 ? clk : 0)) gate.isOn = !gate.isOn;
      return gate.isOn ? onValue : offValue;
    },
    label: (out, clk, onValue, offValue, whileOn) =>
      `Off:${offValue}  On:${onValue}  Clock:${clk}  While:${whileOn} = ${out}`
  }
};
