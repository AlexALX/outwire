// js/expression2/chip/chip.js
// A chip runs a program: upload, executions, errors, reset and removal, as init.lua of the original does it.

import { WireEntity } from "../../wire/wire_entity.js";
import { setColor } from "../../world/entity_methods.js";
import { createProgram } from "../base/program.js";
import { E2ControlError } from "../core/e2lib.js";
import { DEFAULT_CHIP_NAME } from "../core/selfaware.js";
import { RuntimeContext } from "./context.js";
import { ChipPorts } from "./ports.js";
import { describeError, describeOverload, MAIN_CODE } from "./places.js";
import { getQuotas, isOverHardQuota, THINK_INTERVAL, updatePerf } from "./quotas.js";

const MAX_DEPTH = 150; // of executions inside of each other: the chip triggers itself, or chips trigger each other
const LOAD_MEMORY = 30; // seconds after a start or an error until the next start keeps only the least of the load
const MIN_KEPT_LOAD = 0.1;

/** What a chip does with its program, see Chip.isRunning. */
const PHASE = Object.freeze({ OFF: "off", ON: "on", ENDING: "ending" });

export class Chip {
  #ownerId;
  #onError;
  #onExecuted;
  #phase = PHASE.OFF;
  #isReporting = false; // false: whoever has called upload() or stop() knows about errors without onError
  #depth = 0;
  #lastStartOrError = 0; // in seconds
  #stopThinking = null;

  /**
   * @param {object} registry the functions of E2 with their world, from createCoreRegistry()
   * @param {object} [options]
   * @param {string} [options.id] for the owner of the chip: how it calls the chip
   * @param {string} [options.ownerId] player that the entity of the chip belongs to
   * @param {object|null} [options.owner] entity that E2 gets from owner(), null: the player with this ownerId
   * @param {import("../../wire/wire_entity.js").WireEntity|null} [options.entity] the entity that this chip is, by
   *   default a new one that comes into the world with the first program
   * @param {Record<string, any>} [options.inputs] values of the inputs for the first run
   * @param {(err: Error) => void} [options.onError] the program has stopped with an error. upload() throws
   *   the error of the first run instead
   * @param {() => void} [options.onExecuted] after each execution, whatever has started it
   */
  constructor(registry, {
    id = "chip",
    ownerId = "local",
    owner = null,
    entity = null,
    inputs = {},
    onError = (err) => console.error(err),
    onExecuted = () => {}
  } = {}) {
    this.registry = registry;
    this.id = id;
    this.owner = owner;
    this.quotas = getQuotas(registry);
    this.ports = new ChipPorts(this, inputs);
    this.entity = entity;
    this.program = null; // the last one, see base/program.js
    this.context = null; // its variables and output can also be read after it has stopped
    this.lastError = null; // that has stopped the program
    this.#ownerId = ownerId;
    this.#onError = onError;
    this.#onExecuted = onExecuted;
    if (entity) this.ports.attach();
  }

  /** False: there is no program, or it has stopped, also because of an error. */
  get isRunning() {
    return this.#phase === PHASE.ON;
  }

  /** Variables of the program by their names. */
  get vars() {
    return this.context.GlobalScope;
  }

  /** What the program has printed. */
  get logs() {
    return this.context.logs;
  }

  /** The same with colors. */
  get colorLogs() {
    return this.context.colorLogs;
  }

  /**
   * Runs a program instead of the one that the chip has now. Throws the error of its first run.
   * @param {import("../base/program.js").Program} program
   * @param {{ dupe?: { vars?: Record<string, any> }|null }} [options] dupe: the chip is pasted from a blueprint,
   *   its variables get these values and the first run is that of duped()
   */
  upload(program, { dupe = null } = {}) {
    this.#isReporting = false;
    this.#end();
    if (!this.entity?.valid) this.#createEntity();
    this.entity.gateName = program.name || DEFAULT_CHIP_NAME;
    this.program = program;
    this.#start(dupe);
    this.#isReporting = true;
    if (this.lastError) throw this.lastError;
  }

  #createEntity() {
    this.entity = this.registry.world.entities.add(new WireEntity({
      className: "gmod_wire_expression2",
      printName: "Wire Expression 2",
      gateName: DEFAULT_CHIP_NAME,
      ownerId: this.#ownerId
    }));
    this.ports.attach();
  }

  /** ENT:ResetContext() and the first run, or for a dupe ENT:ApplyDupeInfo(). */
  #start(dupe = null) {
    const { entity, registry: { __e2: e2, world } } = this;
    const hasSavedColor = dupe && !entity.error; // the duplicator paints a chip after its upload
    Object.assign(entity, {
      first: true, duped: false, dupefinished: false, removing: false, error: false, errorMessage: ""
    });
    if (!hasSavedColor) setColor(entity, 255, 255, 255);
    this.lastError = null;
    const { context: previous } = this;
    this.context = new RuntimeContext(this);
    if (previous) this.#keepLoad(previous);
    this.#lastStartOrError = world.clock.nowSec();
    entity.context = this.context;
    this.ports.init();

    this.#phase = PHASE.ON;
    e2.trackContext(this.context);
    this.#stopThinking = world.clock.onThink(() => this.think(), THINK_INTERVAL);
    this.#try(() => this.#runCallbacks("construct"));

    if (dupe) {
      const { lookup, vclk, ...vars } = dupe.vars ?? {}; // dupes of the game have these two, they are not variables
      Object.assign(this.vars, vars);
      entity.first = false;
      entity.duped = true;
    }
    this.execute();
  }

  /** ENT:ResetContext(): a chip that starts again and again does not get rid of its load. */
  #keepLoad(previous) {
    const passed = this.registry.world.clock.nowSec() - this.#lastStartOrError;
    const share = Math.max(MIN_KEPT_LOAD, 1 - passed / LOAD_MEMORY);
    for (const key of ["prf", "prfcount", "prfbench", "time", "timebench"]) this.context[key] = previous[key] * share;
  }

  /** ENT:Destruct(): the program runs for the last time. */
  #end({ isRemoving = false } = {}) {
    if (!this.isRunning) return;
    this.#phase = PHASE.ENDING;
    this.entity.removing = isRemoving;
    this.#try(() => this.#runCallbacks("destruct"));
    this.registry.__e2.untrackContext(this.context);
    this.#stopThinking();
    this.#phase = PHASE.OFF;
  }

  /** ENT:Reset(): the program starts again, as after an upload. */
  reset() {
    if (!this.isRunning) return;
    this.context.data.reset = false;
    this.#end();
    if (!this.entity.error) this.#start();
  }

  /**
   * ENT:Error() for a reason that is not in the program: the chip stops.
   * @param {Error} err
   * @param {{ isNewCode?: boolean }} [options] isNewCode: the error is in the code that comes instead of this
   *   program, which has ended as before any upload
   */
  fail(err, { isNewCode = false } = {}) {
    if (isNewCode) this.#end();
    this.#setError(err);
    this.#end();
  }

  /** The chip is going to be removed, or has nothing to do any more. Its entity stays. */
  stop() {
    this.#isReporting = false;
    this.#end({ isRemoving: true });
    if (this.entity) this.entity.context = null;
  }

  /** ENT:Remove() */
  remove() {
    this.stop();
    if (this.entity) this.registry.world.entities.remove(this.entity);
  }

  /**
   * ENT:Execute(): runs the main code, or a function of the program. An error stays in the chip, so
   * whoever has started the execution goes on.
   * @param {(() => void)|null} [fn] instead of the main code
   * @param {string|null} [inputName] the input that has started it, for inputClk()
   */
  execute(fn = null, inputName = null) {
    this.#run(fn ?? (() => this.#runMainCode()), inputName);
  }

  /**
   * ENT:ExecuteEvent(): runs the handlers of an event, if the program has any: its own one and those of its include
   * files. An error stays in the chip, exit() only ends the handler that calls it.
   */
  executeEvent(name, args = []) {
    const handlers = this.context?.registeredEvents[name];
    if (!handlers) return;
    this.#run(() => {
      for (const handler of Object.values(handlers)) this.#try(() => this.context.callHandler(handler, args));
    });
  }

  /** ENT:Think(): what the chip has used since the last time does not count for the tick quota any more. */
  think() {
    if (!this.entity?.error && this.context) updatePerf(this.context);
  }

  /** The AdvDupe_FinishPasting hook of core.lua: all entities of the blueprint are there. */
  finishDupe() {
    this.entity.dupefinished = true;
    this.execute();
    this.entity.dupefinished = false;
  }

  #runMainCode() {
    const { context, entity, program } = this;
    try {
      context.enter(MAIN_CODE);
      program.script(context);
      context.leave();
    } finally {
      entity.first = false;
      entity.duped = false;
    }
  }

  /** One execution, maybe inside of another one of this chip. */
  #run(fn, inputName = null) {
    const { context, entity } = this;
    if (this.#phase === PHASE.OFF || entity.error || context.data.reset) return;

    const startMs = performance.now();
    const { triggerinput } = context;
    context.triggerinput = inputName;
    this.#depth += 1;
    this.#try(() => {
      if (this.#depth >= MAX_DEPTH) context.forceThrow("stack quota exceeded");
      this.#runCallbacks("preexecute");
      fn();
    });
    context.time += (performance.now() - startMs) / 1000;
    this.#try(() => this.#runCallbacks("postexecute"));
    this.ports.publish();
    context.written.clear();
    this.#onExecuted();
    if (!entity.error && isOverHardQuota(context)) this.#setError(describeOverload("hard quota exceeded", context));
    this.#depth -= 1;
    context.triggerinput = triggerinput;

    // Executions that this one has interrupted still need the program
    if (this.#depth > 0) return;
    if (entity.error) this.#end();
    else if (context.data.reset) this.#resetInNextTick();
  }

  /** reset() of E2. Until then nothing executes the chip any more. */
  #resetInNextTick() {
    const { context } = this;
    this.registry.world.clock.createTimer(0, () => {
      if (this.context === context) this.reset(); // else it has got another program
    });
  }

  #runCallbacks(name) {
    for (const callback of this.registry.__e2.registry.callbacks[name]) {
      if (callback(this.context) === "cancelhook") return;
    }
  }

  #try(fn) {
    const { context, entity } = this, { frames: { length: depth }, trace } = context;
    try {
      fn();
    } catch (err) {
      const isExit = err instanceof E2ControlError && err.kind === "exit";
      if (!isExit && !entity.error) this.#setError(describeError(err, context));
      context.unwind(depth, trace);
      if (err?.kind === "perf") updatePerf(context);
    }
  }

  /** ENT:Error(): an error stops the chip. The first one counts. @param {Error} err */
  #setError(err) {
    const { entity } = this;
    if (entity.error) return;
    this.#lastStartOrError = this.registry.world.clock.nowSec();
    this.lastError = err;
    entity.error = true;
    entity.errorMessage = err.message;
    setColor(entity, 255, 0, 0);
    if (this.#isReporting) this.#onError(err);
  }
}

/**
 * A new chip that runs this code, all in one call. Rejects if the code has an error or fails in its first run.
 * @param {string} code
 * @param {object} registry see Chip
 * @param {object} [options] options of readProgram(), upload() and Chip
 * @returns {Promise<Chip>}
 */
export async function createChip(code, registry, { entryFile, loadInclude, includeCache, dupe, ...options } = {}) {
  const program = await createProgram(code, registry, { entryFile, loadInclude, includeCache });
  const chip = new Chip(registry, options);
  chip.upload(program, { dupe });
  return chip;
}
