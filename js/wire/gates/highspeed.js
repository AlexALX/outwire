// js/wire/gates/highspeed.js
// Port of wire/gates/highspeed.lua: cells of the entity that the input "Memory" has a wirelink to.

export const HIGHSPEED_GATES = {
  highspeed_write: {
    name: "Highspeed Write",
    description: "Writes Data into a cell of Memory while Clk is greater than 0, and outputs 1 if this has worked.",
    inputs: { Clk: "n", Memory: "xwl", Address: "n", Data: "n" },
    output(_gate, clk, memory, address, data) {
      if (!memory?.writeCell || clk <= 0 || !(address >= 0)) return 0;
      return Number(Boolean(memory.writeCell(Math.floor(address), data)));
    },
    label: (out, clk, memory, address, data) =>
      `Clock:${clk} Memory:${memory} Address:${address} Data:${data} = ${out}`
  },
  highspeed_read: {
    name: "Highspeed Read",
    description: "Reads a cell of Memory while Clk is greater than 0, otherwise it outputs the last value.",
    inputs: { Clk: "n", Memory: "xwl", Address: "n" },
    output(gate, clk, memory, address) {
      if (clk > 0) gate.value = address >= 0 ? memory?.readCell?.(Math.floor(address)) : 0;
      return gate.value;
    },
    label: (out, clk, memory, address) => `Clock:${clk} Memory:${memory} Address:${address} = ${out}`
  }
};
