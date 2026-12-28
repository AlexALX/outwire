// js/entities/keyboard_picture.js
// The picture of a usual keyboard with 105 keys for the card of a Wire Keyboard. The names of the keys are those of
// KeyboardEvent.code, the key of a letter is 1 x 1.

const ROW_TOPS = [0, 1.3, 2.3, 3.3, 4.3, 5.3]; // the function keys stand a bit away
const NAVIGATION = 15.35;
const NUMPAD = 18.7;

const WIDTH = NUMPAD + 4;
const HEIGHT = 6.3;
const GAP = 0.07; // around a key
const CORNER = 0.16;

const letters = (text) => [...text].map((letter) => `Key${letter}`);

/** [number of the row, left edge, ...keys from the left to the right: a name, or with its width (and height)] */
const ROWS = [
  [0, 0, "Escape"],
  [0, 2, "F1", "F2", "F3", "F4"],
  [0, 6.5, "F5", "F6", "F7", "F8"],
  [0, 11, "F9", "F10", "F11", "F12"],
  [0, NAVIGATION, "PrintScreen", "ScrollLock", "Pause"],
  [1, 0, "Backquote", ...[..."1234567890"].map((digit) => `Digit${digit}`), "Minus", "Equal", ["Backspace", 2]],
  [1, NAVIGATION, "Insert", "Home", "PageUp"],
  [1, NUMPAD, "NumLock", "NumpadDivide", "NumpadMultiply", "NumpadSubtract"],
  [2, 0, ["Tab", 1.5], ...letters("QWERTYUIOP"), "BracketLeft", "BracketRight", ["Backslash", 1.5]],
  [2, NAVIGATION, "Delete", "End", "PageDown"],
  [2, NUMPAD, "Numpad7", "Numpad8", "Numpad9", ["NumpadAdd", 1, 2]],
  [3, 0, ["CapsLock", 1.75], ...letters("ASDFGHJKL"), "Semicolon", "Quote", ["Enter", 2.25]],
  [3, NUMPAD, "Numpad4", "Numpad5", "Numpad6"],
  [4, 0, ["ShiftLeft", 1.25], "IntlBackslash", ...letters("ZXCVBNM"), "Comma", "Period", "Slash", ["ShiftRight", 2.75]],
  [4, NAVIGATION + 1, "ArrowUp"],
  [4, NUMPAD, "Numpad1", "Numpad2", "Numpad3", ["NumpadEnter", 1, 2]],
  [5, 0, ["ControlLeft", 1.25], ["MetaLeft", 1.25], ["AltLeft", 1.25], ["Space", 6.25], ["AltRight", 1.25],
    ["MetaRight", 1.25], ["ContextMenu", 1.25], ["ControlRight", 1.25]],
  [5, NAVIGATION, "ArrowLeft", "ArrowDown", "ArrowRight"],
  [5, NUMPAD, ["Numpad0", 2], "NumpadDecimal"]
];

/** Name of a key -> its place { x, y, width, height } */
export const KEYBOARD_KEYS = new Map(ROWS.flatMap(([row, left, ...keys]) => {
  let x = left;
  return keys.map((key) => {
    const [name, width = 1, height = 1] = [key].flat();
    x += width;
    return [name, { x: x - width, y: ROW_TOPS[row], width, height }];
  });
}));

/** All these keys as the "d" of one path, so that a keyboard is only a few elements. Names that it does not have are left out. */
export function drawKeys(names) {
  const paths = [];
  for (const name of names) {
    const key = KEYBOARD_KEYS.get(name);
    if (!key) continue;
    const across = (key.width - 2 * (GAP + CORNER)).toFixed(2);
    const down = (key.height - 2 * (GAP + CORNER)).toFixed(2);
    const c = CORNER;
    paths.push(`M${(key.x + GAP + c).toFixed(2)} ${(key.y + GAP).toFixed(2)}h${across}q${c} 0 ${c} ${c}v${down}q0 ${c} -${c} ${c}h-${across}`
      + `q-${c} 0 -${c} -${c}v-${down}q0 -${c} ${c} -${c}z`);
  }
  return paths.join("");
}

const ALL_KEYS = drawKeys(KEYBOARD_KEYS.keys());

/** The keys to leave and those that are held are empty paths, see drawKeys(). The first lamp is on while somebody types. */
export const KEYBOARD_PICTURE = `<svg viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none" aria-hidden="true">`
  + `<path class="keyboard-sides" transform="translate(0 0.14)" d="${ALL_KEYS}"/><path class="keyboard-keys" d="${ALL_KEYS}"/>`
  + `<path class="keyboard-leave-key"/><path class="keyboard-held-keys"/>`
  + [1.3, 2.2, 3.1].map((x) => `<circle class="keyboard-lamp" cx="${NUMPAD + x}" cy="0.5" r="0.22"/>`).join("")
  + "</svg>";
