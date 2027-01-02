// js/glua/game/client_api.js
// What JavaScript does for lua/client.js: keys of the player, chat, and notes on the screen.

import { DEFAULT_BINDS } from "../../world/keys.js";
import { LuaResults } from "../lua_state.js";
import { KEY_CODES } from "./constants.js";

const KEY_NAMES = new Map([...KEY_CODES].map(([name, code]) => [code, name]));
const MOUSE = { mouse_left: "MOUSE1", mouse_right: "MOUSE2", mouse_middle: "MOUSE3", mouse_4: "MOUSE4", mouse_5: "MOUSE5", mouse_wheel_up: "MWHEELUP", mouse_wheel_down: "MWHEELDOWN" };
const OTHERS = { lcontrol: "CTRL", rcontrol: "RCTRL", lshift: "SHIFT", rshift: "RSHIFT", lalt: "ALT", ralt: "RALT" };
const PUNCTUATION = { lbracket: "[", rbracket: "]", apostrophe: "'", backquote: "`", comma: ",", period: ".", slash: "/", backslash: "\\", minus: "-", equal: "=" };

/** A key as the game writes it: "a", "SPACE", "MOUSE1", "KP_5". */
const toGameName = (name) => MOUSE[name] ?? OTHERS[name] ?? PUNCTUATION[name]
  ?? (name.startsWith("pad_") ? `KP_${name.slice(4).toUpperCase()}` : name.length === 1 ? name : name.toUpperCase());

/** Binds of moves have a "+": they have a beginning and an end. */
const toCommand = (bind) => (["noclip", "invprev", "invnext", "impulse 100"].includes(bind) ? bind : `+${bind}`);

/** @param {import("./realm.js").Realm} realm @returns {Record<string, Function>} functions of `host` in Lua */
export function createClientApi(realm) {
  const { world } = realm;
  /** Hook "PlayerBindPress", and the wheel of the mouse. What the hook blocks does not do what it is bound to. */
  realm.onClose(world.players.on("key", (ply, key, isDown, bind) => {
    if (ply !== world.localPlayer) return;
    if (isDown && bind && realm.callHost("press_bind", toCommand(bind), true, KEY_CODES.get(key))[0]) ply.keybinds[key] = "";
    if (isDown && key.startsWith("mouse_wheel_")) realm.callHost("turn_wheel", key.endsWith("up") ? 1 : -1);
  }));
  realm.onClose(world.chat.onShown((ply, text, isTeam) =>
    realm.runHook("OnPlayerChat", realm.getEntity(ply), text, isTeam, false)[0] === true));

  const notes = new Map(); // those that stay until Lua removes them, by their names
  return {
    is_key_down: (code) => Boolean(world.localPlayer?.keystate[KEY_NAMES.get(code)]),
    key_name: (code) => (KEY_NAMES.has(code) ? toGameName(KEY_NAMES.get(code)) : undefined),
    find_bound_key(command) {
      const name = Object.keys(DEFAULT_BINDS).find((key) => toCommand(DEFAULT_BINDS[key]) === command || DEFAULT_BINDS[key] === command);
      return name && toGameName(name);
    },
    find_bind: (code) => (DEFAULT_BINDS[KEY_NAMES.get(code)] ? toCommand(DEFAULT_BINDS[KEY_NAMES.get(code)]) : undefined),
    cursor_place: () => new LuaResults(...realm.cursor),
    /** @param {LuaRef} parts list of { text, color } */
    add_chat(parts) {
      const segments = parts.entries().map(([, part]) => {
        const color = part.get(2);
        return { text: part.get(1), color: color ? [color.get(1), color.get(2), color.get(3)] : null };
      });
      world.chat.emitOutput({ destination: "chat", segments, text: segments.map(({ text }) => text).join("") });
    },
    /** @param {string} [id] of a note that changes @param {number} [seconds] */
    show_note(id, text) {
      if (id !== undefined && notes.get(id) === text) return;
      if (id !== undefined) notes.set(id, text);
      world.chat.emitOutput({ destination: "center", text });
    },
    remove_note: (id) => void notes.delete(String(id))
  };
}
