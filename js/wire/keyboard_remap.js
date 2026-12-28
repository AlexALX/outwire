// js/wire/keyboard_remap.js
// Keyboard layouts for gmod_wire_keyboard, ported from Wiremod's
// entities/gmod_wire_keyboard/remap.lua.
//
// Wiremod keys its tables by GMod KEY_* enums, which follow Windows virtual-key
// codes and therefore move around between layouts. The browser reports the
// physical key through KeyboardEvent.code instead, so every table here is keyed
// by `code` and the characters were placed on the physical key that produces
// them on a real keyboard of that layout. This makes the result independent of
// the language selected in the operating system.
//
// Table shape: { normal: { code: value }, [modifierCode]: { code: value } }.
// A value is either a one-character string (converted to its code point) or a
// numeric Wiremod key code (arrows, F-keys, numpad, ...).

const CODE_ALIASES = {
  OSLeft: "MetaLeft",
  OSRight: "MetaRight"
};

export function normalizeKeyCode(code) {
  const raw = String(code ?? "");
  return CODE_ALIASES[raw] ?? raw;
}

const LETTERS = "abcdefghijklmnopqrstuvwxyz";

function letterCode(letter) {
  return `Key${letter.toUpperCase()}`;
}

function cloneLayout(layout) {
  const copy = {};
  for (const [key, table] of Object.entries(layout)) {
    copy[key] = { ...table };
  }
  return copy;
}

// Right shift always shares the left shift table, like in remap.lua.
function linkRightShift(layout) {
  layout.ShiftRight = layout.ShiftLeft;
  return layout;
}

// ---------------------------------------------------------------------------
// Default - keys that all layouts use
// ---------------------------------------------------------------------------

function buildDefaultLayout() {
  const normal = {};
  const shift = {};

  for (let i = 0; i <= 9; i++) normal[`Digit${i}`] = String(i);
  for (const letter of LETTERS) {
    normal[letterCode(letter)] = letter;
    shift[letterCode(letter)] = letter.toUpperCase();
  }

  // Numpad keys use their own codes so contraptions can tell them apart from
  // the number row.
  for (let i = 0; i <= 9; i++) normal[`Numpad${i}`] = 128 + i;
  Object.assign(normal, {
    NumpadDivide: 138,
    NumpadMultiply: 139,
    NumpadSubtract: 140,
    NumpadAdd: 141,
    NumpadEnter: 142,
    NumpadDecimal: 143,
    Enter: 10,
    Space: " ",
    Backspace: 127,
    Tab: 9,
    CapsLock: 144,
    NumLock: 145,
    ScrollLock: 146,
    Insert: 147,
    Delete: 148,
    Home: 149,
    End: 150,
    PageUp: 151,
    PageDown: 152,
    Pause: 153,
    ShiftLeft: 154,
    ShiftRight: 155,
    AltLeft: 156,
    AltRight: 157,
    ControlLeft: 158,
    ControlRight: 159,
    MetaLeft: 160,
    MetaRight: 161,
    ContextMenu: 162,
    ArrowUp: 17,
    ArrowDown: 18,
    ArrowLeft: 19,
    ArrowRight: 20
  });
  for (let i = 1; i <= 12; i++) normal[`F${i}`] = 162 + i;

  return linkRightShift({ normal, ShiftLeft: shift });
}

const DEFAULT_LAYOUT = buildDefaultLayout();

// ---------------------------------------------------------------------------
// American
// ---------------------------------------------------------------------------

function buildAmerican() {
  const layout = cloneLayout(DEFAULT_LAYOUT);
  Object.assign(layout.normal, {
    BracketLeft: "[",
    BracketRight: "]",
    Semicolon: ";",
    Quote: "'",
    Backquote: "`",
    Comma: ",",
    Period: ".",
    Slash: "/",
    Backslash: "\\",
    Minus: "-",
    Equal: "="
  });
  Object.assign(layout.ShiftLeft, {
    Digit0: ")",
    Digit1: "!",
    Digit2: "@",
    Digit3: "#",
    Digit4: "$",
    Digit5: "%",
    Digit6: "^",
    Digit7: "&",
    Digit8: "*",
    Digit9: "(",
    BracketLeft: "{",
    BracketRight: "}",
    Semicolon: ":",
    Quote: "\"",
    Backquote: "~",
    Comma: "<",
    Period: ">",
    Slash: "?",
    Backslash: "|",
    Minus: "_",
    Equal: "+"
  });
  return linkRightShift(layout);
}

const AMERICAN = buildAmerican();

// ---------------------------------------------------------------------------
// British (ISO keyboard: "Backslash" is the #~ key next to Enter,
// "IntlBackslash" is the \| key next to left Shift)
// ---------------------------------------------------------------------------

function buildBritish() {
  const layout = cloneLayout(AMERICAN);
  Object.assign(layout.normal, {
    Backquote: "`",
    Backslash: "#",
    IntlBackslash: "\\"
  });
  Object.assign(layout.ShiftLeft, {
    Digit2: "\"",
    Digit3: "£",
    Quote: "@",
    Backquote: "¬",
    Backslash: "~",
    IntlBackslash: "|"
  });
  layout.ControlLeft = {
    Digit4: "€",
    KeyA: "á",
    KeyE: "é",
    KeyI: "í",
    KeyO: "ó",
    KeyU: "ú"
  };
  return linkRightShift(layout);
}

// ---------------------------------------------------------------------------
// Russian
// ---------------------------------------------------------------------------

const RUSSIAN_LETTERS = {
  KeyQ: "й", KeyW: "ц", KeyE: "у", KeyR: "к", KeyT: "е", KeyY: "н",
  KeyU: "г", KeyI: "ш", KeyO: "щ", KeyP: "з", BracketLeft: "х", BracketRight: "ъ",
  KeyA: "ф", KeyS: "ы", KeyD: "в", KeyF: "а", KeyG: "п", KeyH: "р",
  KeyJ: "о", KeyK: "л", KeyL: "д", Semicolon: "ж", Quote: "э",
  KeyZ: "я", KeyX: "ч", KeyC: "с", KeyV: "м", KeyB: "и", KeyN: "т",
  KeyM: "ь", Comma: "б", Period: "ю", Backquote: "ё"
};

function buildRussian() {
  const layout = cloneLayout(DEFAULT_LAYOUT);
  Object.assign(layout.normal, RUSSIAN_LETTERS, {
    Slash: ".",
    Backslash: "\\",
    Minus: "-",
    Equal: "="
  });
  for (const [code, ch] of Object.entries(RUSSIAN_LETTERS)) {
    layout.ShiftLeft[code] = ch.toUpperCase();
  }
  Object.assign(layout.ShiftLeft, {
    Digit1: "!",
    Digit2: "\"",
    Digit3: "№",
    Digit4: ";",
    Digit5: "%",
    Digit6: ":",
    Digit7: "?",
    Digit8: "*",
    Digit9: "(",
    Digit0: ")",
    Minus: "_",
    Equal: "+",
    Backslash: "/",
    Slash: ","
  });
  return linkRightShift(layout);
}

// ---------------------------------------------------------------------------
// Swedish (AltGr is reported as ControlLeft + AltRight on Windows, so the
// AltGr table is keyed by ControlLeft, the same trick remap.lua uses)
// ---------------------------------------------------------------------------

function buildSwedish() {
  const layout = cloneLayout(DEFAULT_LAYOUT);
  Object.assign(layout.normal, {
    Backquote: "§",
    Minus: "+",
    Equal: "´",
    BracketLeft: "å",
    BracketRight: "¨",
    Semicolon: "ö",
    Quote: "ä",
    Backslash: "'",
    IntlBackslash: "<",
    Comma: ",",
    Period: ".",
    Slash: "-"
  });
  Object.assign(layout.ShiftLeft, {
    Digit0: "=",
    Digit1: "!",
    Digit2: "\"",
    Digit3: "#",
    Digit4: "¤",
    Digit5: "%",
    Digit6: "&",
    Digit7: "/",
    Digit8: "(",
    Digit9: ")",
    Backquote: "½",
    Minus: "?",
    Equal: "`",
    BracketLeft: "Å",
    BracketRight: "^",
    Semicolon: "Ö",
    Quote: "Ä",
    Backslash: "*",
    IntlBackslash: ">",
    Comma: ";",
    Period: ":",
    Slash: "_"
  });
  layout.ControlLeft = {
    Digit2: "@",
    Digit3: "£",
    Digit4: "$",
    Digit7: "{",
    Digit8: "[",
    Digit9: "]",
    Digit0: "}",
    Minus: "\\",
    BracketRight: "~",
    IntlBackslash: "|",
    KeyE: "€"
  };
  return linkRightShift(layout);
}

const SWEDISH = buildSwedish();

// ---------------------------------------------------------------------------
// Norwegian
// ---------------------------------------------------------------------------

function buildNorwegian() {
  const layout = cloneLayout(SWEDISH);
  Object.assign(layout.normal, {
    Backquote: "|",
    Equal: "\\",
    Semicolon: "ø",
    Quote: "æ"
  });
  Object.assign(layout.ShiftLeft, {
    Backquote: "§",
    Semicolon: "Ø",
    Quote: "Æ"
  });
  delete layout.ControlLeft.Minus;
  Object.assign(layout.ControlLeft, {
    Equal: "´",
    KeyM: "µ"
  });
  return linkRightShift(layout);
}

// ---------------------------------------------------------------------------
// German (QWERTZ: the physical Y and Z keys are swapped)
// ---------------------------------------------------------------------------

function buildGerman() {
  const layout = cloneLayout(DEFAULT_LAYOUT);
  Object.assign(layout.normal, {
    KeyY: "z",
    KeyZ: "y",
    Backquote: "^",
    Minus: "ß",
    Equal: "´",
    BracketLeft: "ü",
    BracketRight: "+",
    Semicolon: "ö",
    Quote: "ä",
    Backslash: "#",
    IntlBackslash: "<",
    Comma: ",",
    Period: ".",
    Slash: "-"
  });
  Object.assign(layout.ShiftLeft, {
    KeyY: "Z",
    KeyZ: "Y",
    Digit0: "=",
    Digit1: "!",
    Digit2: "\"",
    Digit3: "§",
    Digit4: "$",
    Digit5: "%",
    Digit6: "&",
    Digit7: "/",
    Digit8: "(",
    Digit9: ")",
    Backquote: "°",
    Minus: "?",
    Equal: "`",
    BracketLeft: "Ü",
    BracketRight: "*",
    Semicolon: "Ö",
    Quote: "Ä",
    Backslash: "'",
    IntlBackslash: ">",
    Comma: ";",
    Period: ":",
    Slash: "_"
  });
  layout.ControlLeft = {
    Digit0: "}",
    Digit2: "²",
    Digit3: "³",
    Digit7: "{",
    Digit8: "[",
    Digit9: "]",
    KeyE: "€",
    KeyM: "µ",
    KeyQ: "@",
    Minus: "\\",
    BracketRight: "~",
    IntlBackslash: "|"
  };
  return linkRightShift(layout);
}

export const KEYBOARD_LAYOUTS = {
  American: AMERICAN,
  British: buildBritish(),
  Russian: buildRussian(),
  Swedish: SWEDISH,
  Norwegian: buildNorwegian(),
  German: buildGerman()
};

export const DEFAULT_KEYBOARD_LAYOUT = "American";

export const KEYBOARD_LAYOUT_OPTIONS = Object.keys(KEYBOARD_LAYOUTS).map((name) => ({
  value: name,
  label: name
}));

/**
 * Initial ascii -> key code lookup (0-9, A-Z, a-z), the counterpart of
 * All_Enums in init.lua. Other characters are learned as keys get pressed.
 */
export function buildDefaultAsciiCodes() {
  const map = new Map();
  for (let i = 0; i <= 9; i++) map.set(48 + i, `Digit${i}`);
  for (const letter of LETTERS) {
    map.set(letter.charCodeAt(0), letterCode(letter));
    map.set(letter.toUpperCase().charCodeAt(0), letterCode(letter));
  }
  return map;
}
