// js/wire/gates/time.js
// Port of wire/gates/time.lua. All of these gates work all the time, not only when an input changes.
import { luaMod } from "../../libs/lua/math.js";
import { curTime, numbers, takeDeltaTime } from "./gate_helpers.js";

const MS_PER_DAY = 86400000;

/** os.date("%j"): the number of the day in its year, the first one is 1. */
function getDayOfYear(date) {
  const year = date.getFullYear();
  return (Date.UTC(year, date.getMonth(), date.getDate()) - Date.UTC(year, 0, 1)) / MS_PER_DAY + 1;
}

/** Counts the time of a gate with "Reset" while it runs. */
function count(gate, isRunning, reset) {
  const delta = takeDeltaTime(gate);
  gate.time ??= 0;
  if (reset > 0) gate.time = 0;
  else if (isRunning) gate.time += delta;
}

const TIMED_GATES = {
  accumulator: {
    name: "Accumulator",
    description: "Counts time while A is set and Hold is not set. It goes A times as fast.",
    inputs: numbers("A", "Hold", "Reset"),
    output(gate, a, hold, reset) {
      const delta = takeDeltaTime(gate);
      gate.sum ??= 0;
      if (reset > 0) gate.sum = 0;
      else if (hold <= 0) gate.sum += a * delta;
      return gate.sum;
    },
    label: (out, a, hold, reset) => `A:${a} Hold:${hold} Reset:${reset} = ${out}`
  },
  smoother: {
    name: "Smoother",
    description: "Smooths the change in a number. Rate is how much it can change in a second.",
    inputs: numbers("A", "Rate"),
    output(gate, a, rate) {
      const step = rate * takeDeltaTime(gate);
      gate.value ??= 0;
      const distance = a - gate.value;
      if (distance > 0) gate.value += Math.min(distance, step);
      else if (distance < 0) gate.value += Math.max(distance, -step);
      return gate.value;
    },
    label: (out, a, rate) => `A:${a} Rate:${rate} = ${out}`
  },
  timer: {
    name: "Timer",
    description: "Counts time upward while Run is set.",
    inputs: numbers("Run", "Reset"),
    output(gate, run, reset) {
      count(gate, run > 0, reset);
      return gate.time;
    },
    label: (out, run, reset) => `Run:${run} Reset:${reset} = ${out}`
  },
  ostime: {
    name: "OS Time",
    description: "Outputs the time of day in seconds.",
    inputs: {},
    output() {
      const now = new Date();
      return now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
    },
    label: (out) => `OS Time = ${out}`
  },
  osdate: {
    name: "OS Date",
    description: "Outputs the date in days, a year has 366 of them.",
    inputs: {},
    output() {
      const now = new Date();
      return now.getFullYear() * 366 + getDayOfYear(now);
    },
    label: (out) => `OS Date = ${out}`
  },
  pulser: {
    name: "Pulser",
    description: "Activates for one tick every TickTime while Run is set.",
    inputs: numbers("Run", "Reset", "TickTime"),
    output(gate, run, reset, tickTime) {
      count(gate, run > 0, reset);
      if (reset > 0 || run <= 0 || gate.time < tickTime) return 0;
      gate.time -= tickTime;
      return 1;
    },
    label: (out, run, reset, tickTime) => `Run:${run} Reset:${reset} TickTime:${tickTime} = ${out}`
  },
  squarepulse: {
    name: "Square Pulse",
    description: "Outputs Max during the PulseTime, Min during the GapTime, while Run is set.",
    inputs: numbers("Run", "Reset", "PulseTime", "GapTime", "Min", "Max"),
    output(gate, run, reset, pulseTime, gapTime, min, max) {
      count(gate, run > 0, reset);
      if (reset > 0 || run <= 0) return min;
      if (gate.time <= pulseTime) return max;
      if (gate.time >= pulseTime + gapTime) gate.time = 0;
      return min;
    },
    label: (out, run, reset, pulseTime, gapTime) =>
      `Run:${run} Reset:${reset} PulseTime:${pulseTime} GapTime:${gapTime} = ${out}`
  },
  sawpulse: {
    name: "Saw Pulse",
    description: "Outputs a value that linearly increases to Max and decreases to Min while Run is set.",
    inputs: numbers("Run", "Reset", "SlopeRaiseTime", "PulseTime", "SlopeDescendTime", "GapTime", "Min", "Max"),
    output(gate, run, reset, slopeRaiseTime, pulseTime, slopeDescendTime, gapTime, min, max) {
      count(gate, run > 0, reset);
      if (reset > 0 || run <= 0) return min;

      const [raise, pulse, descend, gap] =
        [slopeRaiseTime, pulseTime, slopeDescendTime, gapTime].map((time) => Math.max(time, 0));
      const period = raise + pulse + descend + gap;
      if (!period) return min; // in the original it does not start again after this
      gate.time = luaMod(gate.time, period);
      if (gate.time < raise) return min + ((max - min) * gate.time) / raise;
      if (gate.time < raise + pulse) return max;
      if (gate.time < raise + pulse + descend) return max + ((min - max) * (gate.time - raise - pulse)) / descend;
      return min;
    },
    label: (out, run, reset, _raise, pulseTime, _descend, gapTime) =>
      `Run:${run} Reset:${reset} PulseTime:${pulseTime} GapTime:${gapTime} = ${out}`
  },
  derive: {
    name: "Derivative",
    description: "Outputs the rate of change (derivative) of the number.",
    inputs: numbers("A"),
    output(gate, a) {
      const time = takeDeltaTime(gate);
      const change = a - (gate.lastValue ?? 0);
      gate.lastValue = a;
      return time === 0 ? 0 : change / time;
    },
    label: (out, a) => `d/dt[${a}] = ${out}`
  },
  delay: {
    name: "Delay",
    description: "Holds an output of 1 for Hold seconds after Delay seconds on Clk.",
    inputs: numbers("Clk", "Delay", "Hold", "Reset"),
    outputs: numbers("Out", "TimeElapsed", "Remaining"),
    reset(gate) {
      gate.stage = "ready";
      gate.time = 0;
    },
    output(gate, clk, delay, hold, reset) {
      const delta = takeDeltaTime(gate);
      const enter = (stage) => Object.assign(gate, { stage, time: 0 });
      if (reset > 0) enter("ready");

      if (gate.stage === "waiting") {
        if (gate.time >= delay) enter("holding");
        else gate.time += delta;
      } else if (gate.stage === "holding") {
        if (gate.time >= hold) enter("ready");
        else gate.time += delta;
      } else if (clk > 0) {
        enter("waiting");
      }
      return [Number(gate.stage === "holding"), gate.time, delay - gate.time];
    },
    label: (out, clk, delay, hold, reset) =>
      `Clk: ${clk} Delay: ${delay}\nHold: ${hold} Reset: ${reset}\nTime Elapsed: ${out.TimeElapsed} = ${out.Out}`
  },
  monostable: {
    name: "Monostable Timer",
    description: "Outputs 1 for Time duration and resets to 0 for a tick in between.",
    inputs: numbers("Run", "Time", "Reset"),
    output(gate, run, time, reset) {
      count(gate, gate.time > 0 || run > 0, reset);
      if (gate.time > time) gate.time = 0;
      return Number(gate.time > 0);
    },
    label: (out, run, time, reset) => `Run:${run} Time:${time} Reset:${reset} = ${out}`
  },
  servertime: {
    name: "Server time",
    description: "Returns the uptime of the server in seconds when Clk is non-zero, otherwise it outputs the last saved value.",
    inputs: numbers("Clk"),
    output(gate, clk) {
      if (clk !== 0) gate.last = curTime(gate);
      return gate.last ?? 0;
    },
    label: (out, clk) => `Clk:${clk} = ${out}`
  }
};

export const TIME_GATES = Object.fromEntries(
  Object.entries(TIMED_GATES).map(([id, gate]) => [id, { ...gate, timed: true }])
);
