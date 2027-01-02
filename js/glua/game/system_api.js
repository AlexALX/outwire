// js/glua/game/system_api.js
// What JavaScript does for lua/systems.js: time, console, messages, util, HTTP and sounds.

import { decodeBase64, encodeBase64 } from "../../libs/base64.js";
import { crc32, md5, sha1, sha256 } from "../../libs/hashes.js";
import { encodeByteText } from "../../libs/lua/byte_text.js";
import { compressLzma, decompressLzma } from "../../libs/lzma.js";
import { shapeNormal, traceShape } from "../../libs/trace.js";
import { add, angleMatrix, localToWorld, scale, worldToLocal } from "../../libs/transform.js";
import { isInWorld } from "../../world/entities.js";
import { LuaResults } from "../lua_state.js";
import { NetReader, NetWriter } from "./net_message.js";

const MAX_UNPACKED = 512 * 1024 * 1024;
const STEAM_BASE = 76561197960265728n;

const toBytes = (data) => (typeof data === "string" ? encodeByteText(data) : data);
const triple = (ref) => [ref.get(1), ref.get(2), ref.get(3)];

/** Functions of Lua that run without Lua around them, as those of timers: an error in them only ends this call. */
const later = (realm, fn) => (...args) => realm.protect(() => fn.call(...args));

function createTimeApi(realm) {
  const { clock } = realm.world;
  const timers = new Map(); // name -> its timer of the clock
  const simple = new Set(); // those without a name
  const stopped = new Set(); // names of timers that start from the beginning again
  const known = (name, use) => {
    const timer = timers.get(String(name));
    if (!timer) return false;
    return use(timer, String(name)) ?? true;
  };
  const toReps = (count) => (count > 0 ? Math.floor(count) : Infinity);
  const toMs = (delay) => Math.max(0, Number(delay) || 0) * 1000;
  const removeTimer = (name) => void known(name, (timer, key) => {
    timer.remove();
    timers.delete(key);
    stopped.delete(key);
  });

  function createTimer(name, delay, count, fn) {
    const run = later(realm, fn);
    if (name === undefined) {
      const timer = clock.createTimer(toMs(delay), () => {
        simple.delete(timer);
        run();
      });
      simple.add(timer);
      return;
    }
    removeTimer(name);
    const timer = clock.createTimer(toMs(delay), () => {
      run();
      if (timer.repsLeft <= 0 && timers.get(name) === timer) timers.delete(name);
    }, toReps(count));
    timers.set(name, timer);
  }

  const pause = (name) => known(name, (timer) => {
    if (timer.isPaused) return false;
    timer.pause();
  });
  const unpause = (name) => known(name, (timer, key) => {
    if (!timer.isPaused || stopped.has(key)) return false;
    timer.resume();
  });

  realm.onClose(() => {
    for (const timer of [...timers.values(), ...simple]) timer.remove();
  });

  return {
    cur_time: () => clock.nowSec(),
    sys_time: () => performance.now() / 1000,
    frame_time: () => clock.tickIntervalMs / 1000,
    tick_interval: () => clock.tickIntervalMs / 1000,
    tick_count: () => realm.ticks,
    create_timer: createTimer,
    has_timer: (name) => timers.has(String(name)),
    remove_timer: removeTimer,
    adjust_timer: (name, delay, count, fn) => known(name, (timer) => {
      if (count !== undefined) timer.repsLeft = toReps(count);
      if (fn) timer.callback = later(realm, fn);
      const { isPaused } = timer;
      timer.restart(toMs(delay));
      if (isPaused) timer.pause();
    }),
    start_timer: (name) => known(name, (timer, key) => {
      stopped.delete(key);
      timer.restart();
    }),
    stop_timer: (name) => known(name, (timer, key) => {
      if (stopped.has(key)) return false;
      timer.restart();
      timer.pause();
      stopped.add(key);
    }),
    pause_timer: pause,
    unpause_timer: unpause,
    toggle_timer: (name) => known(name, (timer) => (timer.isPaused ? unpause(name) : pause(name))),
    // Less than zero if it is paused
    timer_left: (name) => {
      const timer = timers.get(String(name));
      return timer && (timer.timeLeftMs / 1000) * (timer.isPaused ? -1 : 1);
    },
    // Without an end: never 0, which means the last run. Wiremod forgets a timer then
    timer_reps: (name) => {
      const reps = timers.get(String(name))?.repsLeft;
      return reps === Infinity ? -1 : reps;
    },
    os_time(date) {
      if (!date) return Math.floor(Date.now() / 1000);
      const [year, month, day, hour = 12, min = 0, sec = 0] = ["year", "month", "day", "hour", "min", "sec"].map((key) => date.get(key));
      return Math.floor(new Date(year, month - 1, day, hour, min, sec).getTime() / 1000);
    },
    os_date: formatDate
  };
}

const two = (value) => String(value).padStart(2, "0");

/** os.date() */
function formatDate(format = "%c", time = Date.now() / 1000) {
  const isUtc = format.startsWith("!");
  const text = isUtc ? format.slice(1) : format;
  let date = new Date(time * 1000);
  // A date whose local parts are those of UTC
  if (isUtc) date = new Date(date.getTime() + date.getTimezoneOffset() * 60000);
  const [year, month, day, hour, min, sec] =
    [date.getFullYear(), date.getMonth() + 1, date.getDate(), date.getHours(), date.getMinutes(), date.getSeconds()];
  const yday = Math.round((Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 1)) / 86400000) + 1;
  if (text.startsWith("*t")) return { year, month, day, hour, min, sec, yday, wday: date.getDay() + 1, isdst: false };
  const name = (options) => date.toLocaleString("en-US", options);
  const parts = {
    a: () => name({ weekday: "short" }), A: () => name({ weekday: "long" }), b: () => name({ month: "short" }), B: () => name({ month: "long" }),
    c: () => formatDate("%m/%d/%y %H:%M:%S", date.getTime() / 1000), d: () => two(day), H: () => two(hour), I: () => two(hour % 12 || 12),
    j: () => String(yday).padStart(3, "0"), m: () => two(month), M: () => two(min), p: () => (hour < 12 ? "AM" : "PM"), S: () => two(sec),
    w: () => date.getDay(), x: () => formatDate("%m/%d/%y", date.getTime() / 1000), X: () => formatDate("%H:%M:%S", date.getTime() / 1000),
    y: () => two(year % 100), Y: () => year, "%": () => "%"
  };
  return text.replace(/%(.)/gs, (all, letter) => parts[letter]?.() ?? all);
}

function createConsoleApi(realm) {
  const { convars } = realm.world;
  const commands = new Set();
  realm.onClose(() => commands.forEach((name) => convars.removeCommand(name)));
  realm.onClose(convars.onChange((name, value, previous) => {
    const toText = (item) => (typeof item === "boolean" ? String(Number(item)) : String(item));
    realm.callHost("convar_changed", name, toText(previous), toText(value));
  }));
  const execute = (line) => realm.protect(() => realm.write(`${convars.executeCommand(line, { isByScript: true })}\n`));
  return {
    write: (text) => realm.write(text),
    report: (text) => realm.reportError(text),
    has_convar: (name) => convars.has(name),
    get_convar(name) {
      const { defaultValue, description, min, max } = convars.getEntry(name);
      const toText = (item) => (typeof item === "boolean" ? String(Number(item)) : String(item));
      return new LuaResults(convars.getString(name), toText(defaultValue), description, min, max);
    },
    set_convar: (name, value) => void convars.set(name, value),
    create_convar(name, value, description, min, max) {
      if (convars.has(name)) return;
      const isNumber = value.trim() !== "" && Number.isFinite(Number(value));
      convars.define(name, isNumber ? Number(value) : value, { type: isNumber ? "number" : "string", description, min, max });
    },
    add_command(name) {
      if (commands.has(name)) return;
      if (convars.commands.has(name)) return; // the other side has it: the server runs it, as in the game
      convars.registerCommand(name, (args) => realm.capture(() => realm.callHost("run_command", name, args)));
      commands.add(name);
    },
    remove_command(name) {
      if (commands.delete(name)) convars.removeCommand(name);
    },
    run_console: (name, args) =>
      execute([name, ...args.entries().map(([, value]) => `"${String(value).replace(/["\\]/g, "\\$&")}"`)].join(" ")),
    console_line: (line) => execute(line),
    server_info: (name) => (Object.hasOwn(realm.world.serverInfo, name) ? realm.world.serverInfo[name] : undefined)
  };
}

function createNetApi(realm) {
  let writer = null;
  const held = [];
  const write = () => {
    if (!writer) throw new Error("There is no message, net.Start() begins one.");
    return writer;
  };
  const read = () => realm.reader ?? new NetReader(new Uint8Array(0));
  return {
    net_start(name) {
      writer = new NetWriter(name);
    },
    net_hold() {
      held.push(writer);
      writer = null;
    },
    net_release() {
      writer = held.pop() ?? null;
    },
    net_abort() {
      writer = null;
    },
    net_written: () => (writer ? new LuaResults(Math.ceil(writer.bits / 8), writer.bits) : undefined),
    net_left: () => (realm.reader ? new LuaResults(Math.ceil(read().bitsLeft / 8), read().bitsLeft) : undefined),
    net_send(indices) {
      const { name, bytes, bits } = write();
      writer = null;
      realm.send({ name, bytes, bits, players: indices?.entries().map(([, index]) => realm.world.players.getById(index)).filter(Boolean) ?? null });
    },
    write_uint: (value, bits) => write().writeUInt(value, bits),
    write_int: (value, bits) => write().writeUInt(value, bits),
    write_float: (value) => write().writeFloat(value),
    write_double: (value) => write().writeDouble(value),
    write_uint64: (value) => write().writeUInt64(value),
    write_string: (text) => write().writeString(text),
    write_data: (data, size) => write().writeData(data, size),
    read_uint: (bits) => read().readUInt(bits),
    read_int: (bits) => read().readInt(bits),
    read_float: () => read().readFloat(),
    read_double: () => read().readDouble(),
    read_uint64: () => read().readUInt64(),
    read_string: () => read().readString(),
    read_data: (size) => read().readData(size)
  };
}

const hash = (fn) => (data) => String(fn(toBytes(String(data))));

const UTIL_API = {
  crc32: hash(crc32),
  md5: hash(md5),
  sha1: hash(sha1),
  sha256: hash(sha256),
  compress: (data) => (data ? compressLzma(toBytes(data)) : undefined),
  decompress(data, maxSize = MAX_UNPACKED) {
    try {
      return decompressLzma(toBytes(data), maxSize);
    } catch {
      return undefined;
    }
  },
  encode_base64: (data) => encodeBase64(toBytes(data)),
  decode_base64(text) {
    try {
      return decodeBase64(text.replace(/\s+/g, ""));
    } catch {
      return undefined;
    }
  },
  parse_json(text) {
    try {
      return JSON.parse(text);
    } catch {
      return undefined;
    }
  },
  steam_id_from_64(id) {
    if (!/^\d{1,20}$/.test(id)) return "STEAM_0:0:0";
    const account = BigInt(id) - STEAM_BASE;
    return account > 0n ? `STEAM_0:${account & 1n}:${account >> 1n}` : "STEAM_0:0:0";
  },
  steam_id_to_64(id) {
    const [, low, high] = /^STEAM_\d:([01]):(\d{1,10})$/.exec(id) ?? [];
    return high === undefined ? "0" : String(STEAM_BASE + BigInt(high) * 2n + BigInt(low));
  },
  is_in_world: (...pos) => isInWorld(pos),
  ray_box(startRef, deltaRef, originRef, anglesRef, minsRef, maxsRef) {
    const [start, delta, origin, angles, min, max] = [startRef, deltaRef, originRef, anglesRef, minsRef, maxsRef].map(triple);
    const matrix = angleMatrix(angles), shape = { type: "box", min, max };
    const from = worldToLocal(origin, matrix, start), way = worldToLocal([0, 0, 0], matrix, delta);
    const fraction = traceShape(shape, from, way);
    if (fraction === null) return undefined;
    const normal = localToWorld([0, 0, 0], matrix, shapeNormal(shape, add(from, scale(way, fraction))));
    return new LuaResults(...add(start, scale(delta, fraction)), ...normal, fraction);
  }
};

function createHttpApi(realm, sendRequest) {
  const running = new Set();
  realm.onClose(() => running.forEach((controller) => controller.abort()));
  const toObject = (ref) => Object.fromEntries(ref.entries().map(([key, value]) => [String(key), String(value)]));
  return {
    http_request(url, method, headersRef, parametersRef, body, type, timeout, success, failed) {
      const headers = toObject(headersRef), parameters = new URLSearchParams(toObject(parametersRef)).toString();
      const isGet = ["GET", "HEAD"].includes(method);
      const controller = new AbortController();
      running.add(controller);
      const finish = (fn, ...args) => {
        running.delete(controller);
        if (!realm.isClosed) later(realm, fn)(...args);
      };
      // Of a server on the Internet, so in real time
      const timer = setTimeout(() => controller.abort(new Error("The site did not answer in time")), timeout * 1000);
      const send = async () => {
        if (!sendRequest) throw new Error("HTTP is off");
        return sendRequest(isGet && parameters ? `${url}${url.includes("?") ? "&" : "?"}${parameters}` : url, {
          signal: controller.signal,
          method,
          headers: !isGet && (type || !body) ? { "Content-Type": type ?? "application/x-www-form-urlencoded", ...headers } : headers,
          body: isGet ? undefined : body === undefined ? parameters : toBytes(body)
        });
      };
      send().finally(() => clearTimeout(timer)).then(
        // Only bytes: the answer of a server that nobody knows more about
        (answer) => finish(success, answer.status ?? 200, answer.body ?? answer, answer.headers ?? {}),
        (err) => finish(failed, controller.signal.aborted ? "timeout" : err.message)
      );
    }
  };
}

function createSoundApi(realm, player) {
  const { clock, entities } = realm.world;
  const sounds = new Map();
  let lastId = 0;
  const stop = (sound) => {
    sound.timer?.remove();
    sound.timer = null;
    if (!sound.playing) return;
    sound.playing = false;
    player?.stop?.(sound);
  };
  realm.onClose(() => sounds.forEach(stop));
  const ADJUST = new Map([["volume", "setVolume"], ["pitch", "setPitch"], ["level", ""], ["dsp", ""]]); // what Lua can change -> the method of the player
  return {
    create_sound(index, path) {
      lastId += 1;
      // As the sounds of E2, see core/sound.js
      sounds.set(lastId, { key: lastId, entity: entities.getById(index), path, volume: 1, pitch: 100, dsp: 0, level: 75, playing: false, fading: false, timer: null });
      return lastId;
    },
    play_sound(id, volume, pitch) {
      const sound = sounds.get(id);
      stop(sound);
      Object.assign(sound, { volume, pitch, playing: true, fading: false });
      player?.play?.(sound, { duration: 0, fade: 0, allowLoop: true });
    },
    stop_sound(id, seconds) {
      const sound = sounds.get(id);
      if (!(seconds > 0) || !sound.playing) return stop(sound);
      sound.fading = true;
      player?.fadeOut?.(sound, seconds);
      sound.timer?.remove();
      sound.timer = clock.createTimer(seconds * 1000, () => stop(sound));
      return undefined;
    },
    set_sound(id, name, value, seconds = 0) {
      const sound = sounds.get(id);
      if (!ADJUST.has(name)) return;
      sound[name] = value;
      if (ADJUST.get(name)) player?.[ADJUST.get(name)]?.(sound, value, seconds);
    },
    get_sound: (id, name) => (name === "playing" || ADJUST.has(name) ? sounds.get(id)[name] : undefined),
    emit_sound: (index, path, level, pitch, volume) =>
      player?.emit?.(entities.getById(index), path, { level, pitch, volume, loop: false, allowLoop: false }),
    stop_emitted: (index, path) => player?.stopEmitted?.(entities.getById(index), path)
  };
}

/**
 * @param {import("./realm.js").Realm} realm
 * @param {{ http?: Function, sound?: object }} platform see createRealm()
 * @returns {Record<string, Function>} functions of `host` in Lua
 */
export const createSystemApi = (realm, { http, sound }) => ({
  ...createTimeApi(realm),
  ...createConsoleApi(realm),
  ...createNetApi(realm),
  ...UTIL_API,
  ...createHttpApi(realm, http),
  ...createSoundApi(realm, sound)
});
