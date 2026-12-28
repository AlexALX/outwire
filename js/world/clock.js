// js/world/clock.js
// The time of the world. It only goes on in step(), which pages call in a loop with start().

/** A timer of the clock, made with Clock.createTimer(). */
class Timer {
  #clock;
  #dueAtMs;
  #pausedLeftMs = null; // how long it still had to wait when it was paused

  constructor(clock, delayMs, callback, reps) {
    this.#clock = clock;
    this.callback = callback;
    this.delayMs = delayMs;
    this.repsLeft = reps; // with the run that it waits for, Infinity: until it is removed
    this.restart();
  }

  get isPaused() {
    return this.#pausedLeftMs !== null;
  }

  get timeLeftMs() {
    return this.#pausedLeftMs ?? Math.max(0, this.#dueAtMs - this.#clock.timeMs);
  }

  get isDue() {
    return !this.isPaused && this.#dueAtMs <= this.#clock.timeMs;
  }

  /** Waits the whole delay again. */
  restart(delayMs = this.delayMs) {
    this.delayMs = delayMs;
    this.#pausedLeftMs = null;
    this.#dueAtMs = this.#clock.timeMs + delayMs;
  }

  pause() {
    this.#pausedLeftMs ??= this.timeLeftMs;
  }

  resume() {
    if (!this.isPaused) return;
    this.#dueAtMs = this.#clock.timeMs + this.#pausedLeftMs;
    this.#pausedLeftMs = null;
  }

  remove() {
    this.#clock.timers.delete(this);
  }

  /** Called by the clock when it is due. The callback still sees the run that it is called for in repsLeft. */
  run() {
    this.callback();
    if (this.repsLeft <= 1) {
      this.remove();
      return;
    }
    this.repsLeft -= 1;
    if (!this.isPaused) this.restart();
  }
}

/** Real time in ms that ticks may take one after another: a slow computer gets a slow world, not a page that hangs. */
const MAX_BUSY_MS = 30;

export class Clock {
  #thinkers = new Set();
  #tickListeners = new Set();
  #loop = null; // { timeout }, of the last start()

  /** @param {import("./convars.js").ConVarStore} convars with the game's own ones, see defineGameConVars() */
  constructor(convars) {
    this.convars = convars;
    this.timeMs = Math.round(performance.now());
    this.timers = new Set(); // in the order in which they were made
  }

  /** CurTime() */
  nowSec() {
    return this.timeMs / 1000;
  }

  get tickIntervalMs() {
    return this.convars.getNumber("e2js_tick_interval_ms");
  }

  /** False: time only goes by in step(). */
  get isRunning() {
    return this.#loop !== null;
  }

  /**
   * @param {number} delayMs
   * @param {() => void} callback
   * @param {number} [reps] how often it runs, Infinity: until it is removed
   */
  createTimer(delayMs, callback, reps = 1) {
    const timer = new Timer(this, delayMs, callback, reps);
    this.timers.add(timer);
    return timer;
  }

  /**
   * ENT:Think(): calls `listener` with the length of the step in ms, before the timers.
   * @param {(deltaMs: number) => void} listener
   * @param {number} [intervalMs] ENT:NextThink(), rounded to whole ticks, 0: in every step
   * @returns {() => void} ends it
   */
  onThink(listener, intervalMs = 0) {
    const thinker = { listener, intervalMs, dueAtMs: this.timeMs };
    this.#thinkers.add(thinker);
    return () => this.#thinkers.delete(thinker);
  }

  /** Calls `listener` in every step after the timers. Returns a function that ends it. */
  onTick(listener) {
    this.#tickListeners.add(listener);
    return () => this.#tickListeners.delete(listener);
  }

  /** Lets time pass: one tick of the world. */
  step(deltaMs) {
    this.timeMs += deltaMs;
    for (const thinker of [...this.#thinkers]) {
      if (thinker.dueAtMs > this.timeMs + deltaMs / 2) continue;
      thinker.dueAtMs = this.timeMs + thinker.intervalMs;
      this.#call(() => thinker.listener(deltaMs));
    }
    for (const timer of [...this.timers].filter((item) => item.isDue)) {
      // An earlier one may have removed, paused or restarted it
      if (this.timers.has(timer) && timer.isDue) this.#call(() => timer.run());
    }
    for (const listener of [...this.#tickListeners]) this.#call(listener);
  }

  /** Makes time pass as fast as in reality, in ticks of the same length, until stop(). */
  start() {
    if (this.isRunning) return;
    const loop = { timeout: null };
    this.#loop = loop;
    let last = performance.now();
    let owedMs = 0; // time that has passed in reality, but not in the world yet

    const run = () => {
      const now = performance.now();
      const { tickIntervalMs } = this;
      // After a long break, for example of a page in the background, time goes on almost where it was
      const maxOwedMs = Math.max(this.convars.getNumber("e2js_max_dt_ms"), tickIntervalMs);
      owedMs = Math.min(owedMs + now - last, maxOwedMs);
      last = now;
      while (owedMs >= tickIntervalMs && performance.now() - now < MAX_BUSY_MS) {
        owedMs -= tickIntervalMs;
        this.step(tickIntervalMs);
        if (this.#loop !== loop) return; // stopped in this tick
      }
      const busyMs = performance.now() - now;
      loop.timeout = setTimeout(run, Math.max(1, tickIntervalMs - owedMs - busyMs));
    };
    loop.timeout = setTimeout(run, this.tickIntervalMs);
  }

  stop() {
    clearTimeout(this.#loop?.timeout);
    this.#loop = null;
  }

  #call(fn) {
    try {
      fn();
    } catch (err) {
      console.error("[Clock]", err);
    }
  }
}
