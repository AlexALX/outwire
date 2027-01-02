// js/ui/editor/page/switched_runner.js
// The E2 chip of the editor page, which the code of this project or the original one of Wiremod runs.

const NO_PROGRAM = "Only the compiler of Outwire shows this, not the original one. The menu \"View\" has the switch between both.";

/**
 * @param {object} options
 * @param {import("./e2_runner.js").CodeRunner} options.own with its outputs, which both use
 * @param {() => boolean} options.isOriginal what the next start takes
 * @param {() => Promise<ReturnType<import("./original_runner.js").createOriginalRunner>>} options.loadOriginal only called once, and only if it is needed
 * @returns {import("./e2_runner.js").CodeRunner & { reset: () => void }}
 */
export function createSwitchedRunner({ own, isOriginal, loadOriginal }) {
  let current = own, original = null, loading = null;
  let isLoading = false;

  function stop() {
    isLoading = false;
    current.stop();
  }

  return {
    names: own.names,
    helper: own.helper,
    checker: own.checker,
    readsSavedFiles: own.readsSavedFiles,
    requestId: own.requestId,
    findErrorPlace: own.findErrorPlace,
    shortenError: own.shortenError,
    outputs: own.outputs,
    get chipName() { return current.chipName; },
    get isRunning() { return current.isRunning; },
    get isStarting() { return isLoading || current.isStarting; },

    async run(code, options) {
      stop();
      if (!isOriginal()) return own.run(code, options);
      isLoading = true;
      try {
        loading ??= loadOriginal().catch((err) => {
          loading = null; // the next time it may work
          throw err;
        });
        original = await loading;
      } finally {
        if (!options.isOld()) isLoading = false;
      }
      if (options.isOld()) return undefined;
      current = original;
      for (const name of ["tokens", "ast"]) own.outputs[name].show(NO_PROGRAM);
      return current.run(code, options);
    },

    stop,
    describeLoad: () => current.describeLoad(),
    updateOutputs: () => current.updateOutputs(),

    /** The user has chosen the other one: nothing runs until the next start. */
    reset() {
      stop();
      original?.close();
      current = own;
    }
  };
}
