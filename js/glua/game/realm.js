// js/glua/game/realm.js
// One side of the game for Lua, the server or a client: a Lua state with the functions that addons expect, around the world of js/world/.
// Both sides only talk through messages (library net), so each could also run somewhere else.
//
//   const realm = await createRealm({ world, loadLua, scripts });
//   realm.run(`print(Vector(1, 2, 3), player.GetAll()[1])`);

import { createLuaState, LuaError } from "../lua_state.js";
import { createClientApi } from "./client_api.js";
import { BIND_FLAGS, CONSTANTS, KEY_CODES } from "./constants.js";
import { DataFiles } from "./data_files.js";
import { createEntityApi } from "./entity_api.js";
import { createFileApi } from "./file_api.js";
import { CLIENT } from "./lua/client.js";
import { DRAWING } from "./lua/drawing.js";
import { ENTITIES } from "./lua/entities.js";
import { FILES } from "./lua/files.js";
import { STANDARD } from "./lua/standard.js";
import { SYSTEMS } from "./lua/systems.js";
import { VALUES } from "./lua/values.js";
import { WIRE } from "./lua/wire.js";
import { NetReader } from "./net_message.js";
import { createRenderApi } from "./render_api.js";
import { createSystemApi } from "./system_api.js";
import { createWireApi } from "./wire_api.js";

const PARTS = { values: VALUES, standard: STANDARD, systems: SYSTEMS, files: FILES, entities: ENTITIES, wire: WIRE };
const CLIENT_PARTS = { drawing: DRAWING, client: CLIENT };

export class Realm {
  #host;
  #hostFunctions = new Map(); // those of Lua that callHost() has called
  #closers = [];
  #line = ""; // of the console, until its end comes
  #captured = null;
  #options;
  ticks = 0;
  reader = null; // the message that Lua reads now
  isClosed = false;
  /** Of a client: what draws, and the canvas that the next picture is for. @type {import("../render/renderer.js").Renderer|null} */
  renderer = null;
  canvas = null;
  cursor = [0, 0]; // of the mouse, on the screen of the game

  /** Use createRealm(). */
  constructor(lua, options) {
    this.lua = lua;
    this.world = options.world;
    this.scripts = options.scripts ?? new Map();
    this.files = options.files ?? new DataFiles();
    this.#options = options;
    for (const [name, value] of Object.entries(CONSTANTS)) lua.globals.set(name, value);
    const isServer = options.isServer ?? true;
    this.isServer = isServer;
    [this.#host] = lua.run("return ...", "=host", {
      is_server: isServer,
      is_client: !isServer,
      ...createSystemApi(this, options),
      ...createFileApi(this),
      ...createEntityApi(this),
      ...createWireApi(this),
      ...(isServer ? {} : { ...createRenderApi(this, options), ...createClientApi(this) })
    });
    for (const [name, code] of Object.entries(isServer ? PARTS : { ...PARTS, ...CLIENT_PARTS })) lua.run(code, `=[game ${name}]`, this.#host);
    this.#listen(isServer);
  }

  /** Runs a code in this side. @returns {Array} its results */
  run(code, name, ...args) {
    return this.lua.run(code, name, ...args);
  }

  /** hook.Run(): an error in it is reported. @returns {Array} results */
  runHook(event, ...args) {
    return this.callHost("run_hook", event, ...args);
  }

  /** The entity of the world with this number as Lua knows it. */
  getEntity(ent) {
    return this.#host.get("to_entity").call(ent?.entIndex)[0];
  }

  /** Runs the code of a class of scripted entities, entities/<name>/ of the scripts. */
  loadClass(name) {
    this.#host.get("load_class").call(name);
  }

  /** Gives an entity of the world the code of a loaded class. @returns {import("../lua_state.js").LuaRef} the entity in Lua */
  startEntity(ent, className) {
    return this.#host.get("start_entity").call(ent.entIndex, className)[0];
  }

  /**
   * A message of the other side.
   * @param {{ name: string, bytes: Uint8Array, bits: number }} message
   * @param {object|null} [sender] the player that it comes from, null: the server
   * @returns {boolean} false: nobody in this side waits for it
   */
  receive({ name, bytes, bits }, sender = null) {
    const before = this.reader;
    this.reader = new NetReader(bytes, bits);
    try {
      return this.protect(() => this.#host.get("receive").call(name, bits, sender ? this.getEntity(sender) : undefined))?.[0] ?? true;
    } finally {
      this.reader = before;
    }
  }

  /** Reads a message with a function of Lua that uses net.Read...(). @returns {Array} its results */
  read({ bytes, bits }, fn) {
    const before = this.reader;
    this.reader = new NetReader(bytes, bits);
    try {
      return this.protect(() => fn.call()) ?? [];
    } finally {
      this.reader = before;
    }
  }

  /** WireLib of Wiremod itself is loaded: its ports and wires become those of the world, see lua/wire.js. */
  usePorts() {
    this.#host.get("use_ports").call();
  }

  /** pack_value(), unpack_value() and to_entity() of lua/wire.js, for other files in Lua that exchange values with wire_api.js. */
  get valueFunctions() {
    return ["pack_value", "unpack_value", "to_entity"].map((name) => this.#host.get(name));
  }

  /** net.ReadString(), for read(). */
  get readString() {
    return this.lua.globals.get("net").get("ReadString");
  }

  /** A function of `host` for other files in Lua. */
  hostFunction(name) {
    return this.#host.get(name);
  }

  close() {
    if (this.isClosed) return;
    this.isClosed = true;
    for (const close of this.#closers) close();
    this.lua.close();
  }

  // For the files of this folder

  /** Calls a function of `host` that Lua has added. Errors are reported. */
  callHost(name, ...args) {
    let fn = this.#hostFunctions.get(name);
    if (!fn) {
      fn = this.#host.get(name);
      this.#hostFunctions.set(name, fn);
    }
    return this.protect(() => fn.call(...args)) ?? [];
  }

  /** Runs something that nobody waits for, so its errors are reported. */
  protect(run) {
    try {
      return run();
    } catch (err) {
      if (err instanceof WebAssembly.Exception) throw err; // an error of Lua on its way to the code that has called us
      this.reportError(err instanceof LuaError ? [err.message, err.traceback].filter(Boolean).join("\n") : err.message);
      return undefined;
    }
  }

  reportError(text) {
    (this.#options.onError ?? console.error)(text);
  }

  /** Writes to the console, line by line. */
  write(text) {
    if (this.#captured) {
      this.#captured.push(text);
      return;
    }
    const lines = (this.#line + text).split("\n");
    this.#line = lines.pop();
    for (const line of lines) (this.#options.onPrint ?? console.log)(line);
  }

  /** What is written to the console while it runs. */
  capture(run) {
    const before = this.#captured, parts = [];
    this.#captured = parts;
    try {
      run();
    } finally {
      this.#captured = before;
    }
    return parts.join("").trimEnd();
  }

  send(message) {
    this.#options.onMessage?.(message);
  }

  onClose(close) {
    this.#closers.push(close);
  }

  /** What happens in the world becomes a hook. */
  #listen(isServer) {
    const { clock, entities, players, chat } = this.world;
    const hook = (event) => (...args) => this.runHook(event, ...args.map((arg) => (typeof arg === "object" ? this.getEntity(arg) : arg)));
    const listen = (list, listener) => {
      list.add(listener);
      this.onClose(() => list.delete(listener));
    };
    listen(entities.onCreate, (ent) => this.callHost("entity_created", ent.entIndex));
    listen(entities.onRemove, (ent) => this.callHost("entity_removed", ent.entIndex));
    // Entities of Lua think before the timers, as all others
    this.onClose(clock.onThink(() => {
      this.ticks += 1;
      this.callHost("think");
      this.runHook("Think");
    }));
    this.onClose(clock.onTick(() => this.runHook("Tick")));
    // In a game for one the client does not predict, so it does not hear of keys by itself
    if (isServer || !this.world.serverInfo.singleplayer) this.onClose(players.on("key", (ply, key, isDown, bind) => {
      const code = KEY_CODES.get(key), flag = BIND_FLAGS.get(bind);
      if (flag !== undefined) hook(isDown ? "KeyPress" : "KeyRelease")(ply, flag);
      if (code !== undefined) hook(isDown ? "PlayerButtonDown" : "PlayerButtonUp")(ply, code);
    }));
    if (!isServer) return;
    listen(this.world.constraints.onRemove, ({ id }) => this.callHost("constraint_removed", id));
    this.onClose(players.on("connected", hook("PlayerInitialSpawn")));
    this.onClose(players.on("disconnected", hook("PlayerDisconnected")));
    this.onClose(players.on("spawn", hook("PlayerSpawn")));
    this.onClose(players.on("death", hook("PlayerDeath")));
    this.onClose(players.on("changedTeam", hook("PlayerChangedTeam")));
    this.onClose(players.on("enteredVehicle", (ply, seat) => hook("PlayerEnteredVehicle")(ply, seat, 0)));
    this.onClose(players.on("leftVehicle", hook("PlayerLeaveVehicle")));
    this.onClose(players.on("use", (ply, ent) => this.callHost("entity_used", ply.entIndex, ent.entIndex)));
    this.onClose(chat.onSay((ply, text, isTeam) => {
      const [shown] = hook("PlayerSay")(ply, text, isTeam);
      const data = { userid: ply.userId, text: shown ?? text, teamonly: isTeam ? 1 : 0 };
      this.runHook("player_say", data);
      return typeof shown === "string" ? shown : undefined;
    }));
  }
}

/**
 * @param {object} options
 * @param {import("../../world/world.js").World} options.world
 * @param {() => Promise<Function>} options.loadLua see createLuaState()
 * @param {boolean} [options.isServer] which side it is, the server by default
 * @param {Map<string, string|Uint8Array>} [options.scripts] code by its path in the folder lua/ of the game
 * @param {DataFiles} [options.files] the folder data/ of the game, one for both sides
 * @param {(message: { name: string, bytes: Uint8Array, bits: number, players: object[]|null }) => void} [options.onMessage] gets messages for the
 *   other side, players: who of them, null for one to the server
 * @param {(line: string) => void} [options.onPrint] a line of the console
 * @param {(text: string) => void} [options.onError] an error that stops nothing else
 * @param {Function} [options.http] sends requests, see js/platform/http.js. It can also give { status, headers, body }. Without it they all fail
 * @param {object} [options.sound] plays sounds, see createCoreRegistry() of E2
 * @param {import("../render/renderer.js").Renderer} [options.renderer] for a client, without it nothing is drawn
 * @param {(bytes: Uint8Array) => Promise<ImageBitmap>} [options.readPicture] for a client, without it no file is a picture
 * @param {number} [options.memoryLimit] see createLuaState()
 */
export async function createRealm(options) {
  const lua = await createLuaState({ loadLua: options.loadLua, memoryLimit: options.memoryLimit });
  try {
    return new Realm(lua, options);
  } catch (err) {
    lua.close();
    throw err;
  }
}
