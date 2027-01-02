// js/expression2/core/timer.js
// Port of timer.lua: timers of chips on the clock of the world, and what time it is.

import { registerFunction } from "./init.js";
import { createE2Table } from "../../wire/types.js";
import { toE2Array } from "../../wire/wirelib.js";

const TIMER_LIMIT = 100; // lambda timers of a chip
const MIN_DELAY_MS = 10; // of the timers that run the main code
const NAME_COST = 5;

function datePartsToE2Table(date, utc = false) {
  const get = (fnName) => date[utc ? `getUTC${fnName}` : `get${fnName}`]();
  const ret = createE2Table();
  const fields = {
    year: get("FullYear"),
    month: get("Month") + 1,
    day: get("Date"),
    hour: get("Hours"),
    min: get("Minutes"),
    sec: get("Seconds"),
    wday: get("Day") + 1,
    yday: Math.round((Date.UTC(get("FullYear"), get("Month"), get("Date")) - Date.UTC(get("FullYear"), 0, 1)) / 86400000) + 1,
    isdst: !utc && date.getTimezoneOffset() !== new Date(date.getFullYear(), 0, 1).getTimezoneOffset() ? 1 : 0
  };
  for (const [k, v] of Object.entries(fields)) {
    ret.s[k] = v;
    ret.stypes[k] = "n";
    ret.size += 1;
  }
  return ret;
}

/** The timers of a chip, "self.data.timer". */
const createTimerData = () => ({
  timers: new Map(), // name -> Timer of the clock: these run the main code
  lambdas: new Map(), // name -> { timer, callback, delay, reps }, delay and reps: as the chip has given them, in seconds
  runner: null, // name of the timer that has started this execution
  count: 0 // of the lambda timers without a name so far
});

// "||" is for NaN, numbers of E2 can be that too
const toDelayMs = (seconds) => Math.max(0, seconds * 1000) || 0;
const toReps = (reps) => (reps === 0 ? Infinity : Math.max(1, Math.trunc(reps)) || 1);
const fromReps = (reps) => (reps === Infinity ? 0 : reps);

export function registerTimerCore(registry) {
  const { __e2: e2 } = registry;
  const { clock } = registry.world;
  const define = (signature, cost, ret, fn) =>
    registerFunction(registry, signature, (state, args) => fn(state, ...args), cost, ret);

  const stopTimer = ({ timers }, name) => {
    timers.get(name)?.remove();
    timers.delete(name);
  };
  const stopLambda = ({ lambdas }, name) => {
    lambdas.get(name)?.timer.remove();
    lambdas.delete(name);
  };
  const stopAll = (data) => {
    for (const name of [...data.timers.keys()]) stopTimer(data, name);
    for (const name of [...data.lambdas.keys()]) stopLambda(data, name);
  };

  e2.registerCallback("construct", (state) => {
    state.data.timer = createTimerData();
  });
  e2.registerCallback("destruct", (state) => stopAll(state.data.timer));

  /** AddTimer(): runs the main code. While a timer waits, only the execution that it has started can start it again. */
  const startTimer = (state, name, delay) => {
    const data = state.data.timer;
    if (data.timers.has(name) && data.runner !== name) return;
    stopTimer(data, name);
    data.timers.set(name, clock.createTimer(Math.max(MIN_DELAY_MS, delay || 0), () => {
      data.timers.delete(name);
      data.runner = name;
      state.chip.execute();
      data.runner = null;
    }));
  };

  define("interval(n)", 20, "", (state, delay) => startTimer(state, "interval", delay));
  define("timer(s,n)", 20, "", startTimer);

  for (const signature of ["stoptimer(s)", "timerStop(s)", "timerRemove(s)"]) {
    define(signature, 5, "", (state, name) => {
      stopTimer(state.data.timer, name);
      stopLambda(state.data.timer, name);
    });
  }

  define("clk()", 1, "n", (state) => (state.data.timer.runner === "interval" ? 1 : 0));
  define("clk(s)", 1, "n", (state, name) => (state.data.timer.runner === name ? 1 : 0));
  define("clkName()", 1, "s", (state) => state.data.timer.runner ?? "");

  define("getTimers()", 1, "r", (state) => {
    const { timers, lambdas } = state.data.timer;
    const names = [...new Set([...timers.keys(), ...lambdas.keys()])];
    state.spendPrf(names.length * NAME_COST);
    return toE2Array(names);
  });
  define("stopAllTimers()", 1, "", (state) => {
    const data = state.data.timer;
    state.spendPrf((data.timers.size + data.lambdas.size) * NAME_COST);
    stopAll(data);
  });

  // Lambda timers, with delays in seconds
  const createLambda = (state, name, delay, reps, callback) => {
    const { lambdas } = state.data.timer;
    if (lambdas.has(name)) return state.throw(`Timer with name ${name} already exists`, null);
    if (lambdas.size >= TIMER_LIMIT) return state.throw(`Timer limit reached (${TIMER_LIMIT})`, null);

    const timer = clock.createTimer(toDelayMs(delay), () => {
      if (callback) state.chip.execute(() => callback.fn([]));
      if (timer.repsLeft <= 0 && lambdas.get(name)?.timer === timer) lambdas.delete(name);
    }, toReps(reps));
    lambdas.set(name, { timer, callback, delay, reps });
    return name;
  };
  const getNewName = ({ data: { timer } }) => `simpletimer_${++timer.count}`;

  define("timer(s,n,n,f)", 10, "", (state, name, delay, reps, callback) => {
    createLambda(state, name, delay, reps, callback);
  });
  define("timer(s,n,f)", 10, "", (state, name, delay, callback) => {
    createLambda(state, name, delay, 1, callback);
  });
  define("timer(n,n,f)", 10, "s", (state, delay, reps, callback) =>
    createLambda(state, getNewName(state), delay, reps, callback));
  define("timer(n,f)", 10, "s", (state, delay, callback) =>
    createLambda(state, getNewName(state), delay, 1, callback));

  define("timerExists(s)", 1, "n", (state, name) => (state.data.timer.lambdas.has(name) ? 1 : 0));

  /** A function with a lambda timer, by its name. missing: its result if there is no such timer. */
  const defineForLambda = (signature, cost, ret, missing, fn) =>
    define(signature, cost, ret, (state, name, ...args) => {
      const lambda = state.data.timer.lambdas.get(name);
      if (!lambda) return state.throw(`Timer with name ${name} does not exist`, missing);
      return fn(lambda, ...args);
    });
  const setDelay = (lambda, delay) => {
    lambda.delay = delay;
    lambda.timer.restart(toDelayMs(delay));
  };

  defineForLambda("timerSetDelay(s,n)", 5, "", null, setDelay);
  defineForLambda("timerSetReps(s,n)", 5, "n", 0, (lambda, reps) => {
    lambda.reps = reps;
    lambda.timer.repsLeft = toReps(reps);
    return fromReps(lambda.timer.repsLeft);
  });
  defineForLambda("timerAdjust(s,n,n)", 5, "", null, (lambda, delay, reps) => {
    setDelay(lambda, delay);
    lambda.reps = reps;
    lambda.timer.repsLeft = toReps(reps);
  });
  defineForLambda("timerGetDelay(s)", 1, "n", 0, ({ delay }) => delay);
  defineForLambda("timerGetReps(s)", 1, "n", 0, ({ reps }) => reps);
  defineForLambda("timerGetCallback(s)", 1, "f", null, ({ callback }) => callback);
  defineForLambda("timerRestart(s)", 5, "", null, ({ timer }) => timer.restart());
  defineForLambda("timerPause(s)", 1, "", 0, ({ timer }) => timer.pause());
  defineForLambda("timerResume(s)", 1, "", 0, ({ timer }) => timer.resume());
  defineForLambda("timerToggle(s)", 1, "n", 0, ({ timer }) => {
    const { isPaused } = timer;
    if (isPaused) timer.resume();
    else timer.pause();
    return isPaused ? 1 : 0;
  });
  defineForLambda("timerRepsLeft(s)", 5, "n", 0, ({ timer }) => fromReps(timer.repsLeft));
  defineForLambda("timerTimeLeft(s)", 5, "n", 0, ({ timer }) => timer.timeLeftMs / 1000);

  // Time and date
  registerFunction(registry, "curtime()", () => clock.nowSec(), 1, "n");
  registerFunction(registry, "realtime()", () => performance.now() / 1000, 1, "n");
  registerFunction(registry, "systime()", () => Date.now() / 1000, 1, "n");
  registerFunction(registry, "date()", () => datePartsToE2Table(new Date(), false), 10, "t");
  registerFunction(registry, "date(n)", (state, args) => datePartsToE2Table(new Date((Number(args?.[0]) || 0) * 1000), false), 10, "t");
  registerFunction(registry, "dateUTC()", () => datePartsToE2Table(new Date(), true), 10, "t");
  registerFunction(registry, "dateUTC(n)", (state, args) => datePartsToE2Table(new Date((Number(args?.[0]) || 0) * 1000), true), 10, "t");
  registerFunction(registry, "time()", () => Math.floor(Date.now() / 1000), 2, "n");
  registerFunction(registry, "time(s)", (state, args) => {
    const comp = String(args?.[0] ?? "");
    const tbl = datePartsToE2Table(new Date(), true);
    return Object.prototype.hasOwnProperty.call(tbl.s, comp) ? tbl.s[comp] : 0;
  }, 10, "n");

  // os.time() of Lua: "isdst" does not matter, as the local time of the computer has it already
  registerFunction(registry, "time(t)", (state, [data]) => {
    const get = (key, fallback) => {
      const value = data.stypes[key] === "n" ? Math.trunc(data.s[key]) : fallback;
      if (value === undefined) state.forceThrow(`field '${key}' missing in date table`);
      return value;
    };
    const [year, month, day] = ["year", "month", "day"].map((key) => get(key));
    const date = new Date(year, month - 1, day, get("hour", 12), get("min", 0), get("sec", 0));
    return Math.floor(date.getTime() / 1000);
  }, 2, "n");
}
