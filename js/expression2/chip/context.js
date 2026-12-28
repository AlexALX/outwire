// js/expression2/chip/context.js
// What a running program works with, "self" of the libraries: its variables, its prf and the data of the libraries.

import { getFunctionTables } from "../base/function_tables.js";
import { E2ControlError } from "../core/e2lib.js";
import { LoadSamples } from "./places.js";

export class RuntimeContext {
  /** @param {import("./chip.js").Chip} chip with the program that this context is for */
  constructor(chip) {
    const { registry, program } = chip;
    this.chip = chip;
    this.registry = registry;
    this.entity = chip.entity;
    this.chipId = chip.id;
    this.owner = chip.owner; // null: the player of this page
    this.quotas = chip.quotas;
    this.source = program.source;
    this.strict = Boolean(program.meta.strict);
    this.registeredEvents = program.registeredEvents;

    this.GlobalScope = Object.create(null);
    this.Scopes = [this.GlobalScope];
    this.Scope = this.GlobalScope;
    this.ScopeID = 0;

    // The program adds its own functions to these
    const { funcs, returnTypes } = getFunctionTables(registry);
    this.funcs = Object.create(funcs);
    this.funcs_ret = Object.create(returnTypes);

    this.prf = 0; // cost of this tick
    this.prfcount = 0; // cost of earlier ticks over the soft quota
    this.prfbench = 0; // average cost of a tick
    this.time = 0; // CPU time of this tick in seconds
    this.timebench = 0; // average CPU time of a tick

    this.triggerinput = null; // name of the input that has started this execution
    this.trace = null; // the statement or the call that runs now
    this.frames = []; // the parts of the program that it is in, two entries for each: the trace of what has led to it, and its Spot
    this.samples = new LoadSamples();
    this.sampledPrf = 0; // this.prf at the last sample
    this.nextCheck = 0; // when this.prf is more than this, #checkPrf() looks at it
    this.data = Object.create(null); // of the libraries
    this.written = new Set(); // "vclk": names of outputs with lists that got a value in this execution, and changed lists
    this.logs = []; // what the chip has printed
    this.colorLogs = []; // the same with colors

    // Set by break, continue and return, until the loop or the function ends
    this.__break__ = false;
    this.__continue__ = false;
    this.__return__ = false;
    this.__returnval__ = undefined;
  }

  pushScope() {
    this.ScopeID += 1;
    this.Scope = Object.create(null);
    this.Scopes[this.ScopeID] = this.Scope;
  }

  popScope() {
    if (this.ScopeID === 0) return;
    this.Scopes.length = this.ScopeID;
    this.ScopeID -= 1;
    this.Scope = this.Scopes[this.ScopeID];
  }

  /** Back to the variables of the chip, for whatever ends an execution inside of a function. */
  resetScopes() {
    this.Scopes.length = 0;
    this.Scopes[0] = this.GlobalScope;
    this.ScopeID = 0;
    this.Scope = this.GlobalScope;
  }

  /** The program goes into a part of itself. An error does not leave it, so that describeError() knows where it was. @param {import("./places.js").Spot} spot */
  enter(spot) {
    this.frames.push(this.trace, spot);
  }

  leave() {
    this.frames.pop();
    this.trace = this.frames.pop();
  }

  /** Back to where the program was before it went on with something that has failed. */
  unwind(depth, trace) {
    this.frames.length = depth;
    this.trace = trace;
  }

  /** Calls a handler of an event in a scope of its own. */
  callHandler(handler, args) {
    const { Scopes, Scope, ScopeID } = this;
    this.Scope = Object.create(null);
    this.Scopes = [this.GlobalScope, this.Scope];
    this.ScopeID = 1;
    try {
      handler(this, args);
    } finally {
      Object.assign(this, { Scopes, Scope, ScopeID });
      this.__return__ = false;
      this.__returnval__ = undefined;
    }
  }

  /** Stops the execution with an error, also without @strict. try can catch it. */
  forceThrow(message) {
    throw new E2ControlError("throw", String(message));
  }

  /** self:throw(): an error with @strict, otherwise the function goes on with `fallback`. */
  throw(message, fallback = undefined) {
    if (this.strict) this.forceThrow(message);
    return fallback;
  }

  /** Cost of a statement or an operator, the compiler charges it. */
  addPrf(cost = 1) {
    this.prf += cost > 0 ? cost : 1;
    if (this.prf > this.nextCheck) this.#checkPrf();
  }

  /** What a function charges beside its own cost while it runs. */
  spendPrf(cost = 1) {
    this.prf += Number.isFinite(cost) ? cost : 1;
    if (this.prf > this.nextCheck) this.#checkPrf();
  }

  #checkPrf() {
    const { tick } = this.quotas;
    this.samples.add(this.frames, this.prf - this.sampledPrf);
    this.#planCheck(this.prf);
    if (this.prf > tick) throw new E2ControlError("perf", "tick quota exceeded");
  }

  #planCheck(sampledPrf) {
    const { tick } = this.quotas;
    this.sampledPrf = sampledPrf;
    this.nextCheck = Math.min(sampledPrf + LoadSamples.getInterval(tick), tick);
  }

  /** A new tick: the prf counts from 0 again. */
  startTick() {
    this.samples.endTick();
    this.#planCheck(Math.min(this.sampledPrf - this.prf, 0));
    this.prf = 0;
    this.time = 0;
  }
}
