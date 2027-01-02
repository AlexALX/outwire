// js/wiremod/lua_chip.js
// An E2 chip that the original code of Wiremod runs. For the entity of the chip it is what Chip of js/expression2/chip/chip.js is.

const STAGE = { Preprocessor: "Preprocessor Error", Tokenizer: "Tokenizer Error", Parser: "Parser Error", Compiler: "Compiler Error" };
const PLACE = /^Expression 2 \(.*?\): (?:(?:Runtime|Internal) error '(.*)' at line (-?\d+), char (-?\d+)|(.*) \(at line (\d+), char (\d+)\))$/s;

/** An error of a check as the compiler of this project writes it, so that windows find its place. @param {ReturnType<import("./wiremod.js").Wiremod["check"]>["error"]} error */
export function formatCheckError({ stage, message, line, column, file }) {
  const place = line === null ? "" : `Line ${line}, Col ${column}: `;
  return `${file ? `(${file}) ` : ""}[${STAGE[stage] ?? "Compiler Error"}] ${place}${message}`;
}

/** The same for an error of a chip that runs. */
export function formatRunError(text) {
  const [, message, line, column, other, otherLine, otherColumn] = PLACE.exec(text) ?? [];
  if (line && Number(line) < 1) return `[E2 Error] ${message}`; // an error in the code of Wiremod, which does not know where the chip was
  if (line) return `[E2 Error] (${line}:${column}) ${message}`;
  return otherLine ? `[E2 Error] (${otherLine}:${otherColumn}) ${other}` : text.replace(/^Expression 2 \(.*?\): /s, "");
}

export class LuaChip {
  /** It is not a Chip: its variables and its program are in Lua. */
  isLua = true;
  /** True while Lua makes the entity ready, which has no ports for it yet. */
  isStarting = false;
  lastError = null;
  #wiremod;
  #entity;
  #events;
  #isUploading = false;
  #error = ""; // of the upload that runs now
  #isStopped = false;
  #isAdded = false;

  /**
   * @param {import("./wiremod.js").Wiremod} wiremod
   * @param {import("../wire/wire_entity.js").WireEntity} entity
   * @param {object} events
   * @param {(err: Error) => void} events.onError the program has stopped. upload() throws the error of the first run instead
   * @param {() => void} events.onNewCode another chip has given this one a code, or it has started again
   */
  constructor(wiremod, entity, events) {
    this.#wiremod = wiremod;
    this.#entity = entity;
    this.#events = events;
    entity.onInputChange = (name) => { if (this.#isAdded) wiremod.triggerInput(entity, name); };
    entity.readCell = (address) => (this.#isAdded ? wiremod.readCell(entity, address) : null);
    entity.writeCell = (address, value) => this.#isAdded && wiremod.writeCell(entity, address, value);
  }

  /** What the page shows of it. The chat has the texts, they do not say from which chip they are. */
  get load() {
    return this.#isAdded ? this.#wiremod.describe(this.#entity) : null;
  }

  get isRunning() {
    return this.load?.isRunning ?? false;
  }

  /**
   * Runs a code instead of the one that the chip has now. Throws the error of the code or of its first run.
   * @param {string} code
   * @param {Record<string, string>} files see collectIncludes()
   * @param {{ path?: string, variables?: { name: string, type: string, value: any }[]|null }} [options] variables: the chip is out of a blueprint
   */
  async upload(code, files, { path = "", variables = null } = {}) {
    await this.#add();
    if (this.#isStopped || !this.#entity.valid) return;
    this.lastError = null;
    this.#error = "";
    this.#isUploading = true;
    try {
      if (variables) this.#wiremod.paste(this.#entity, code, files, path, variables);
      else this.#wiremod.upload(this.#entity, code, files, path);
    } finally {
      this.#isUploading = false;
    }
    if (!this.#error) return;
    // The chip does not say where a mistake in its code is
    const { error } = this.#error.startsWith("Expression 2 (") ? {} : this.#wiremod.check(code, files);
    this.lastError = new Error(error ? formatCheckError(error) : formatRunError(this.#error));
    throw this.lastError;
  }

  async #add() {
    if (this.#isAdded) return;
    await this.#wiremod.start();
    if (this.#isStopped || !this.#entity.valid) return;
    this.isStarting = true;
    try {
      this.#wiremod.addEntity(this.#entity, {
        onError: ({ message }) => {
          if (this.#isUploading) {
            this.#error ||= message;
            return;
          }
          if (this.#isStopped) return;
          this.lastError = new Error(formatRunError(message));
          this.#events.onError(this.lastError);
        },
        onSetup: () => { if (!this.#isUploading && !this.#isStopped) this.#events.onNewCode(); }
      });
      this.#isAdded = true;
    } finally {
      this.isStarting = false;
    }
  }

  /** The code that the chip has in Lua, other chips can change it. */
  readCode() {
    return this.#wiremod.readCode(this.#entity);
  }

  /** What the compiler says about the code that runs, it has to compile it again for that. */
  readWarnings() {
    const { code, files } = this.readCode();
    return this.#wiremod.check(code, files).warnings;
  }

  /** What a blueprint saves of its variables, see getDupeVars() of E2. */
  readVariables() {
    return this.#isAdded ? this.#wiremod.readVariables(this.#entity) : {};
  }

  /** All entities of its blueprint are there. */
  finishDupe() {
    this.#wiremod.finishPaste([this.#entity]);
  }

  think() {
    if (this.#isAdded) this.#wiremod.think(this.#entity);
  }

  /** The error of a new code is already in Lua. */
  fail() {}

  /** The chip is going to be removed, or something else will run its code. */
  stop() {
    if (this.#isStopped) return;
    this.#isStopped = true;
    if (this.#isAdded) this.#wiremod.stop(this.#entity);
    this.#isAdded = false; // Lua may be closed next, and time goes on
  }
}
