// js/expression2/chip/places.js
// Says where in its code a chip has stopped, and what has used up its quota. The game only knows the statement of the last one, also if
// a loop somewhere else has done all the work, and says nothing about functions, include files and the hard quota.

import { E2ControlError } from "../core/e2lib.js";

const SAMPLES = 100; // in one tick quota
const MAX_EARLIER = 200; // samples of the ticks before, for quotas that add up
const MAX_SPOTS = 50; // of a sample, at each end: functions that call themselves have thousands
const MAX_CALLERS = 3;
const MIN_SHARE = 0.5; // what has used less than this is not the reason

/**
 * @typedef {object} Spot a part of the program that it goes into and leaves again, the compiler makes them
 * @property {"main"|"event"|"function"|"lambda"|"loop"} kind
 * @property {string} [name]
 * @property {object} [trace]
 */

export const MAIN_CODE = Object.freeze({ kind: "main" });

const formatPlace = ({ file, startLine, startCol }) => [file, startLine, startCol].filter((part) => part != null && part !== "").join(":");

const getSpots = (frames) => frames.filter((_, index) => index % 2 === 1);

/** Which parts of a program use its quota: looks from time to time where it is, as this costs nothing in between. */
export class LoadSamples {
  #now = []; // { spots, weight } of this tick
  #earlier = [];

  /** How many ops go by from one sample to the next. */
  static getInterval = (tickQuota) => Math.max(tickQuota / SAMPLES, 1);

  /** @param {Array} frames of the context @param {number} weight ops since the last sample */
  add(frames, weight) {
    const all = frames.length <= MAX_SPOTS * 4 ? frames : [...frames.slice(0, MAX_SPOTS * 2), ...frames.slice(-MAX_SPOTS * 2)];
    this.#now.push({ spots: new Set(getSpots(all)), weight });
  }

  endTick() {
    if (this.#now.length === 0) return;
    this.#earlier = [...this.#earlier, ...this.#now].slice(-MAX_EARLIER);
    this.#now = [];
  }

  /**
   * The smallest part of the program that has used most of it.
   * @param {boolean} isTick only in this tick
   * @returns {{ spot: Spot, share: number }|null} null: the program has not done enough to say it
   */
  findMain(isTick) {
    const samples = isTick ? this.#now : [...this.#earlier, ...this.#now], weights = new Map();
    let total = 0;
    for (const { spots, weight } of samples) {
      total += weight;
      for (const spot of spots) weights.set(spot, (weights.get(spot) ?? 0) + weight);
    }
    let found = null;
    for (const [spot, weight] of weights) {
      const share = weight / total;
      if (share >= MIN_SHARE && (!found || share <= found.share)) found = { spot, share }; // the inner ones come later
    }
    return found;
  }
}

function describeSpot({ kind, name }) {
  if (kind === "main") return "the main code";
  return name ? `${kind} ${name}` : `the ${kind}`;
}

/** From where the functions were called that have led to the error, the last call first. */
function describeCallers(frames, place) {
  const callers = [];
  for (let i = frames.length - 2; i >= 0 && callers.length <= MAX_CALLERS; i -= 2) {
    if (!frames[i] || frames[i + 1].kind === "loop") continue;
    const caller = formatPlace(frames[i]);
    if (caller !== place && !callers.includes(caller)) callers.push(caller);
  }
  if (callers.length > MAX_CALLERS) callers[MAX_CALLERS] = "...";
  return callers.length ? ` (called from ${callers.join(", ")})` : "";
}

/** What the message of an error of JavaScript means for the user. */
function getMessage(err) {
  const message = err?.message ?? String(err);
  if (err instanceof E2ControlError) return message;
  if (/call stack|too much recursion/i.test(message)) return "stack overflow";
  return message.startsWith("[E2 Error] ") ? message.slice(11) : `Internal error: ${message}`;
}

/**
 * An error that has come out of the program while it ran.
 * @param {any} err
 * @param {import("./context.js").RuntimeContext} context as it was then
 */
export function describeError(err, { frames, samples, trace }) {
  const place = trace ? formatPlace(trace) : "", found = err?.kind === "perf" ? samples.findMain(true) : null;
  const { spot, share } = found ?? {};
  const load = spot?.trace ? `, ${Math.round(share * 100)}% of it in ${describeSpot(spot)} at ${formatPlace(spot.trace)}` : "";
  return new Error(`[E2 Error]${place && ` (${place})`} ${getMessage(err)}${load}${describeCallers(frames, place)}`, { cause: err });
}

/** The chip has done too much in the last ticks: no line is wrong, so this says which part has done most of it. */
export function describeOverload(message, { samples }) {
  const { spot, share } = samples.findMain(false) ?? {};
  if (!spot) return new Error(`[E2 Error] ${message}`);
  const place = spot.trace ? ` (${formatPlace(spot.trace)})` : "";
  return new Error(`[E2 Error]${place} ${message}, ${Math.round(share * 100)}% of it in ${describeSpot(spot)}`);
}
