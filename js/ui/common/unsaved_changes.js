// js/ui/common/unsaved_changes.js
// Has the user changed something since it was opened or saved? Then the browser asks before the page is left. A page marks only what the
// user does: chips change a circuit all the time.

export class UnsavedChanges {
  #target;
  #canLose;
  #isListening = false;

  /**
   * @param {EventTarget} target the window of the page
   * @param {() => boolean} canLose is there something that could get lost? Asked when the page is left, and only after mark()
   */
  constructor(target, canLose) {
    this.#target = target;
    this.#canLose = canLose;
  }

  get any() {
    return this.#isListening && this.#canLose();
  }

  /** The user has changed something. */
  mark() {
    this.#listen(true);
  }

  /** Everything is saved. */
  clear() {
    this.#listen(false);
  }

  /** Only while it is needed: browsers keep a page without this listener, so going back to it is faster. */
  #listen(isOn) {
    if (isOn === this.#isListening) return;
    this.#isListening = isOn;
    if (isOn) this.#target.addEventListener("beforeunload", this.#ask);
    else this.#target.removeEventListener("beforeunload", this.#ask);
  }

  /** The text of the question is that of the browser. */
  #ask = (e) => {
    if (!this.any) return;
    e.preventDefault();
    e.returnValue = true; // older browsers ask only with this
  };
}
