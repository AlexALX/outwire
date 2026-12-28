// js/world/keys.js
// GMod key names and default binds for physical keys (KeyboardEvent.code).
//
// Key names follow keys_lookup in Wiremod's player.lua: the KEY_* enum name,
// lower-cased and without the "KEY_" prefix ("a", "pad_1", "lshift", ...).
// Mouse buttons use the names player.lua adds by hand ("mouse_left", ...).

const CODE_TO_KEY_NAME = (() => {
  const map = {};
  for (let i = 0; i <= 9; i++) {
    map[`Digit${i}`] = String(i);
    map[`Numpad${i}`] = `pad_${i}`;
  }
  for (const letter of "abcdefghijklmnopqrstuvwxyz") {
    map[`Key${letter.toUpperCase()}`] = letter;
  }
  for (let i = 1; i <= 12; i++) map[`F${i}`] = `f${i}`;

  Object.assign(map, {
    NumpadDivide: "pad_divide",
    NumpadMultiply: "pad_multiply",
    NumpadSubtract: "pad_minus",
    NumpadAdd: "pad_plus",
    NumpadEnter: "pad_enter",
    NumpadDecimal: "pad_decimal",
    BracketLeft: "lbracket",
    BracketRight: "rbracket",
    Semicolon: "semicolon",
    Quote: "apostrophe",
    Backquote: "backquote",
    Comma: "comma",
    Period: "period",
    Slash: "slash",
    Backslash: "backslash",
    Minus: "minus",
    Equal: "equal",
    Enter: "enter",
    Space: "space",
    Backspace: "backspace",
    Tab: "tab",
    CapsLock: "capslock",
    NumLock: "numlock",
    Escape: "escape",
    ScrollLock: "scrolllock",
    Insert: "insert",
    Delete: "delete",
    Home: "home",
    End: "end",
    PageUp: "pageup",
    PageDown: "pagedown",
    Pause: "break",
    ShiftLeft: "lshift",
    ShiftRight: "rshift",
    AltLeft: "lalt",
    AltRight: "ralt",
    ControlLeft: "lcontrol",
    ControlRight: "rcontrol",
    MetaLeft: "lwin",
    MetaRight: "rwin",
    OSLeft: "lwin",
    OSRight: "rwin",
    ContextMenu: "app",
    ArrowUp: "up",
    ArrowLeft: "left",
    ArrowDown: "down",
    ArrowRight: "right"
  });
  return Object.freeze(map);
})();

// MouseEvent.button -> GMod mouse key name
export const MOUSE_BUTTON_NAMES = Object.freeze({
  0: "mouse_left",
  1: "mouse_middle",
  2: "mouse_right",
  3: "mouse_4",
  4: "mouse_5"
});

// Binds the server knows about, as synced by WireLib.SyncBinds in
// wire/wireshared.lua: only these "interesting" binds are reported, with the
// leading "+" removed. Any other key reports an empty bind.
export const INTERESTING_BINDS = Object.freeze([
  "invprev", "invnext", "impulse 100", "attack", "jump", "noclip", "duck",
  "forward", "back", "use", "left", "right", "moveleft", "moveright",
  "attack2", "reload", "alt1", "alt2", "showscores", "speed", "walk", "zoom",
  "grenade1", "grenade2"
]);

// GMod's default key bindings (config_default.cfg) reduced to the interesting
// binds above, keyed by GMod key name.
export const DEFAULT_BINDS = Object.freeze({
  w: "forward",
  s: "back",
  a: "moveleft",
  d: "moveright",
  space: "jump",
  lcontrol: "duck",
  lshift: "speed",
  lalt: "walk",
  e: "use",
  r: "reload",
  f: "impulse 100",
  v: "noclip",
  tab: "showscores",
  mouse_left: "attack",
  mouse_right: "attack2",
  mouse_wheel_up: "invprev",
  mouse_wheel_down: "invnext"
});

// Bind behind each IN_* flag used by entity:keyForward() and friends.
export const IN_BINDS = Object.freeze({
  forward: "forward",
  moveleft: "moveleft",
  back: "back",
  moveright: "moveright",
  jump: "jump",
  attack: "attack",
  attack2: "attack2",
  use: "use",
  reload: "reload",
  zoom: "zoom",
  walk: "walk",
  speed: "speed",
  duck: "duck",
  left: "left",
  right: "right"
});

export function codeToKeyName(code) {
  return CODE_TO_KEY_NAME[String(code ?? "")] ?? "";
}

export function getDefaultBind(keyName) {
  return DEFAULT_BINDS[String(keyName ?? "")] ?? "";
}
