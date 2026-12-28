// js/ui/nodes/cd/undo_history.js
// What a window has looked like, for its undo and redo. A state is any object that the window
// can go back to.

const MAX_STATES = 200;
const MERGE_TIME = 1000; // ms, see record()

export class UndoHistory {
  /** @param {(a: object, b: object) => boolean} isSame would going from one to the other change nothing? */
  constructor(isSame) {
    this.isSame = isSame;
    this.reset(null);
  }

  /** Starts again from this state. */
  reset(state) {
    this.states = [state];
    this.index = 0;
    this.key = "";
    this.time = 0;
  }

  /** Other details of the present state, without a step of its own. */
  amend(state) {
    this.states[this.index] = state;
  }

  /**
   * The user has changed something.
   * @param {string} [key] what is changed little by little, such as a field while the user types:
   *   changes with the same key that follow each other quickly are one step
   */
  record(state, key = "", time = Date.now()) {
    if (this.isSame(state, this.states[this.index])) {
      this.amend(state);
      return;
    }
    const isNext = key && key === this.key && time - this.time < MERGE_TIME;
    this.states.length = this.index + 1; // there is nothing to redo any more
    if (isNext) this.amend(state);
    else this.states.push(state);
    if (this.states.length > MAX_STATES) this.states.shift();
    this.index = this.states.length - 1;
    this.key = key;
    this.time = time;
  }

  /** @returns {object|null} the state to go to, null: there is none */
  undo() {
    return this._move(-1);
  }

  redo() {
    return this._move(1);
  }

  _move(step) {
    const state = this.states[this.index + step];
    if (!state) return null;
    this.index += step;
    this.key = "";
    return state;
  }
}
