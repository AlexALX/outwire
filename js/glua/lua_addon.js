// js/glua/lua_addon.js
// An addon of the game whose original Lua code runs in our world: both sides of the game for it, the entities of the world that have their classes in
// this code, and the messages between the sides. What an addon needs beside that is in its subclass, as Starfall in ../starfallex/.

const EMPTY_MODULE = new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]);

/**
 * Can this browser run Lua? Its errors need exceptions of WebAssembly, which are newer than WebAssembly itself, and some browsers can switch all of it off.
 * Safari before 16 does not know the word of the Content-Security-Policy that allows it: it has all of that and makes modules, but refuses every instance.
 */
export function canRunLua() {
  if (typeof globalThis.WebAssembly?.instantiate !== "function" || typeof WebAssembly.Exception !== "function") return false;
  try {
    return Boolean(new WebAssembly.Instance(new WebAssembly.Module(EMPTY_MODULE)));
  } catch {
    return false;
  }
}

export class LuaAddon {
  /** What a chip says in a browser that cannot run Lua. */
  static noWebAssembly = "This browser cannot run Lua: it has no support of WebAssembly with exceptions";

  #options;
  #started = null;
  #events = new Map(); // number of an entity -> what it hears of, see addEntity()
  #functions = null; // those of the subclass, by their names
  #messages = []; // on their way to the other side: { message, isServer }
  #endDelivery = null;
  #round = 0; // changes with close(), for a start that is not ready then

  /**
   * @param {object} options
   * @param {import("../world/world.js").World} options.world
   * @param {() => Promise<Map<string, string|Uint8Array>>} options.loadScripts brings the files of the addon by their paths
   * @param {() => Promise<import("./game/data_files.js").DataFiles>} [options.loadFiles] brings the folder data/, without it nothing is kept
   * @param {() => import("./render/renderer.js").Renderer} [options.createRenderer] without it nothing is drawn
   * @param {(text: string) => void} [options.onError] errors that belong to no chip
   * Others are those of createRealm(): loadLua, http, sound, readPicture, onPrint, memoryLimit
   */
  constructor(options) {
    this.#options = options;
    this.world = options.world;
    /** The server side, null until start(). @type {import("./game/realm.js").Realm|null} */
    this.realm = null;
    /** The side of the player of this page. @type {import("./game/realm.js").Realm|null} */
    this.client = null;
  }

  // For subclasses

  /** Runs the files of the addon in one side. @param {import("./game/realm.js").Realm} _realm @param {boolean} _isServer */
  boot(_realm, _isServer) {}

  /** Functions of Lua on the server for call(), by their names. @param {import("./game/realm.js").Realm} _realm @returns {Record<string, Function>} */
  getFunctions(_realm) {
    return {};
  }

  /** Both sides run, and nobody has used them yet. */
  onStart() {}

  /**
   * The server sends something to its player.
   * @param {{ name: string, bytes: Uint8Array, bits: number }} _message
   * @returns {Promise<void>|void} the player gets it after that
   */
  onServerMessage(_message) {}

  /** What an entity hears of, see addEntity(). */
  getEvents(index) {
    return this.#events.get(index);
  }

  /** Calls one of getFunctions(), entities go as they are. An error is reported. @returns {Array} its results */
  call(name, ...args) {
    const { realm } = this;
    return realm.protect(() => this.#functions[name].call(...args.map((arg) => (arg?.entIndex === undefined ? arg : realm.getEntity(arg))))) ?? [];
  }

  /** The same, but an error is thrown. */
  callUnsafe(name, ...args) {
    return this.#functions[name].call(...args);
  }

  get isStarted() {
    return this.#functions !== null;
  }

  // For everybody

  /** If it fails, the next call tries it again. */
  start() {
    const round = this.#round;
    this.#started ??= this.#start().catch((err) => {
      if (round === this.#round) this.#started = null;
      throw err;
    });
    return this.#started;
  }

  async #start() {
    const { noWebAssembly } = this.constructor, round = this.#round;
    if (!canRunLua()) throw new Error(noWebAssembly); // before anything is loaded
    const { loadScripts, loadFiles, createRenderer, ...options } = this.#options;
    // Lua is only loaded for those who have a chip
    const [{ createRealm }, { DataFiles }, scripts, files = new DataFiles()] =
      await Promise.all([import("./game/realm.js"), import("./game/data_files.js"), loadScripts(), loadFiles?.()]);
    const sides = [], renderer = createRenderer?.();
    // Before both sides think: what one of them has sent in a tick, the other one gets in the next
    const endDelivery = options.world.clock.onThink(() => this.#deliver());
    try {
      for (const isServer of [true, false]) {
        sides.push(await createRealm({ ...options, files, scripts, renderer, isServer, onMessage: (message) => this.#send(message, isServer) }));
      }
      if (round !== this.#round) throw new Error("Lua was closed before it was ready");
      for (const [i, side] of sides.entries()) this.boot(side, i === 0);
      this.#functions = this.getFunctions(sides[0]);
    } catch (err) {
      endDelivery();
      for (const side of sides) side.close();
      // An interpreter that this browser does not understand, its loader only keeps the name of the error
      throw /CompileError/.test(`${err?.name} ${err?.message}`) ? new Error(noWebAssembly, { cause: err }) : err;
    }
    this.#endDelivery = endDelivery;
    [this.realm, this.client] = sides;
    this.onStart();
  }

  /**
   * Gives an entity of the world the code of its class, which boot() has loaded. It loses it when it is removed.
   * @param {object} events
   * @param {(error: { message: string, traceback: string }) => void} [events.onError] the chip has stopped with an error
   * Subclasses have others
   */
  addEntity(ent, events) {
    if (this.#events.has(ent.entIndex)) return;
    this.#events.set(ent.entIndex, events);
    ent.onRemove.add(() => this.#events.delete(ent.entIndex));
    for (const side of [this.realm, this.client]) side.startEntity(ent, ent.className);
  }

  /** An input of an entity has got a value. */
  triggerInput(ent, name) {
    this.realm.callHost("trigger_input", ent.entIndex, name);
  }

  readCell(ent, address) {
    return this.realm.callHost("call_read_cell", ent.entIndex, address)[0] ?? null;
  }

  writeCell(ent, address, value) {
    return this.realm.callHost("call_write_cell", ent.entIndex, address, value)[0] ?? false;
  }

  /** All entities of a dupe are there: they hear "AdvDupe_FinishPasting". */
  finishPaste(entities) {
    this.realm.callHost("finish_paste", entities.map(({ entIndex }) => entIndex));
  }

  /** start() begins anew after that. */
  close() {
    this.#round += 1;
    this.#endDelivery?.();
    this.realm?.close();
    this.client?.close();
    this.#events.clear();
    this.#messages = [];
    this.#functions = this.#endDelivery = this.realm = this.client = null;
    this.#started = null;
  }

  /** @param {boolean} isServer it comes from there */
  #send(message, isServer) {
    if (isServer && !message.players?.includes(this.world.localPlayer)) return;
    const add = () => this.#messages.push({ message, isServer });
    const ready = isServer && this.#functions ? this.onServerMessage(message) : undefined;
    if (ready) ready.catch((err) => this.#options.onError?.(err.message)).then(add);
    else add();
  }

  #deliver() {
    if (!this.client) return;
    const messages = this.#messages;
    this.#messages = []; // an answer comes in the next tick
    for (const { message, isServer } of messages) {
      if (isServer) this.client.receive(message);
      else this.realm.receive(message, this.world.localPlayer);
    }
  }
}
