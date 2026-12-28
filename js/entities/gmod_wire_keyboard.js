// js/entities/gmod_wire_keyboard.js
// Emulation of Wiremod's gmod_wire_keyboard (entities/gmod_wire_keyboard/init.lua).
// Instead of polling the player's key state every Think, the player input layer
// (world.playerInput, see platform/keyboard.js) feeds the physical keys (KeyboardEvent.code) of the
// player using the keyboard into the entity.
import { BaseEntity } from "./base_entity.js";
import {
  KEYBOARD_LAYOUTS,
  KEYBOARD_LAYOUT_OPTIONS,
  DEFAULT_KEYBOARD_LAYOUT,
  normalizeKeyCode,
  buildDefaultAsciiCodes
} from "../wire/keyboard_remap.js";
import { KEYBOARD_PICTURE, drawKeys } from "./keyboard_picture.js";
import { createPressEvents } from "./press_events.js";

const BUFFER_CELLS = 32;
const MEMORY_CELLS = 256;

// Numpad keys output codes that differ from their ASCII value (see remap), but
// still print their character into the Output string.
const CONVERTABLE_CHARS = {
  128: "0",
  129: "1",
  130: "2",
  131: "3",
  132: "4",
  133: "5",
  134: "6",
  135: "7",
  136: "8",
  137: "9",
  138: "/",
  139: "*",
  140: "-",
  141: "+",
  142: "\n",
  143: "."
};

function isUnprintable(key) {
  return key === 0 || (key >= 17 && key <= 20) || (key >= 127 && key <= 177);
}

export function getPrintableChar(key) {
  if (CONVERTABLE_CHARS[key] !== undefined) return CONVERTABLE_CHARS[key];
  if (isUnprintable(key)) return "";
  if (key === 13) key = 10;
  try {
    return String.fromCodePoint(key);
  } catch {
    return "";
  }
}

const DEFAULT_LEAVE_KEY = "AltLeft";

export const LEAVE_KEY_OPTIONS = [
  { value: "AltLeft", label: "Left Alt" },
  { value: "Escape", label: "Escape" },
  { value: "", label: "None (click only)" }
];

const LEAVE_KEY_LABELS = {
  AltLeft: "LALT",
  AltRight: "RALT",
  ControlLeft: "LCTRL",
  ControlRight: "RCTRL",
  ShiftLeft: "LSHIFT",
  ShiftRight: "RSHIFT",
  Escape: "ESC"
};

export function formatKeyCodeLabel(code) {
  const raw = normalizeKeyCode(code);
  if (!raw) return "";
  if (LEAVE_KEY_LABELS[raw]) return LEAVE_KEY_LABELS[raw];
  return raw.replace(/^(Key|Digit)/, "").toUpperCase();
}

export class WireKeyboardEntity extends BaseEntity {
  static className = "gmod_wire_keyboard";
  static title = "Keyboard";
  static printName = "Wire Keyboard";
  static category = "Wiremod";

  // In Wiremod "layout" and "leaveKey" are client convars of the keyboard tool;
  // the emulator has no tool layer, so they are stored on the entity.
  static schema = [
    { key: "layout", label: "Keyboard Layout", type: "select", options: KEYBOARD_LAYOUT_OPTIONS },
    { key: "leaveKey", label: "Leave Key", type: "select", options: LEAVE_KEY_OPTIONS },
    { key: "synchronous", label: "Lock player controls on keyboard", type: "checkbox" },
    { key: "autoBuffer", label: "Automatic buffer clear", type: "checkbox" },
    { key: "enterKeyAscii", label: "Use '\\n' for ENTER key instead of '\\r'", type: "checkbox" }
  ];

  constructor(opts = {}) {
    super(opts);
    const cfg = opts.config || {};
    this.config = {
      layout: KEYBOARD_LAYOUTS[cfg.layout] ? cfg.layout : DEFAULT_KEYBOARD_LAYOUT,
      leaveKey: typeof cfg.leaveKey === "string" ? normalizeKeyCode(cfg.leaveKey.trim()) : DEFAULT_LEAVE_KEY,
      autoBuffer: Boolean(cfg.autoBuffer ?? true),
      synchronous: Boolean(cfg.synchronous ?? true),
      enterKeyAscii: Boolean(cfg.enterKeyAscii ?? true)
    };

    this.ply = null;
    this.locked = false;
    this.activeKeys = new Set();          // currently held key codes
    this.heldKeys = new Set();            // the same with keys that have no value, such as Escape: only for the card
    this.buffer = [0];                    // buffer[0] = count, 1..n = ascii values
    this.bufferLookup = new Map();        // key code -> buffer positions
    this.asciiCodes = buildDefaultAsciiCodes(); // ascii value -> key code
    this.outputString = "";

    this.defineInput("Kick", "n");
    this.defineInput("Reset Output String", "n");

    this.defineOutput("Memory", "n");
    this.defineOutput("Output", "s");
    this.defineOutput("OutputChar", "s");
    this.defineOutput("ActiveKeys", "r");
    this.defineOutput("User", "e");
    this.defineOutput("InUse", "n");

    this.triggerOutputs();
  }

  getLayoutName() {
    const name = this.config.layout;
    return KEYBOARD_LAYOUTS[name] ? name : DEFAULT_KEYBOARD_LAYOUT;
  }

  getLeaveKey() {
    return normalizeKeyCode(String(this.config.leaveKey ?? "").trim());
  }

  get inUse() {
    return this.ply !== null;
  }

  // -------------------------------------------------------------------------
  // Inputs
  // -------------------------------------------------------------------------

  onInputChange(name, value) {
    if (name === "Kick") {
      this.locked = Number(value) !== 0;
      this.playerDetach();
    } else if (name === "Reset Output String") {
      this.outputString = "";
      this.triggerOutputs();
    }
  }

  // -------------------------------------------------------------------------
  // Outputs
  // -------------------------------------------------------------------------

  triggerOutputs(key) {
    if (key !== undefined) {
      this.setOutput("Memory", key);
      this.setOutput("OutputChar", getPrintableChar(key));
    } else {
      this.setOutput("OutputChar", "");
    }

    this.setOutput("User", this.ply);
    this.setOutput("InUse", this.inUse ? 1 : 0);

    // E2 arrays are 1-based.
    const active = [];
    let idx = 0;
    for (const code of this.activeKeys) {
      idx += 1;
      active[idx] = this.getRemappedKey(code);
    }
    this.setOutput("ActiveKeys", active);

    this.setOutput("Output", this.outputString);
  }

  // -------------------------------------------------------------------------
  // Hi-speed memory (wirelink)
  // -------------------------------------------------------------------------

  readCell(address) {
    const addr = Math.floor(Number(address));
    if (!Number.isFinite(addr)) return 0;
    if (addr >= 0 && addr < BUFFER_CELLS) {
      return this.buffer[addr] ?? 0;
    }
    if (addr >= BUFFER_CELLS && addr < MEMORY_CELLS) {
      return this.isPressedAscii(addr - BUFFER_CELLS) ? 1 : 0;
    }
    return 0;
  }

  writeCell(address, value) {
    const addr = Math.floor(Number(address));
    if (addr === 0) {
      this.unshiftBuffer(); // remove the first key in the buffer
    } else {
      this.removeFromBufferByKey(Number(value));
    }
    return true;
  }

  // -------------------------------------------------------------------------
  // Player attach / detach
  // -------------------------------------------------------------------------

  playerAttach(world = this._world, ply = null) {
    if (!this.valid || this.inUse || this.locked) return false;

    this.ply = ply ?? world?.localPlayer ?? { entIndex: 1, className: "player", valid: true, isPlayer: true };
    // wire_keyboard_blockinput: binds (movement, ...) stop reaching the game.
    if (this.config.synchronous) this.ply.bindsBlocked = true;
    this.bufferLookup = new Map();
    this.activeKeys = new Set();
    this.heldKeys.clear();
    this.buffer = [0];

    this.triggerOutputs();
    return true;
  }

  playerDetach() {
    // Keys held while leaving would otherwise stay in ActiveKeys forever.
    for (const code of Array.from(this.activeKeys)) {
      this.keyReleased(code);
    }
    this.heldKeys.clear();
    if (this.ply) this.ply.bindsBlocked = false;
    this.ply = null;
    this._world?.playerInput?.releaseDevice(this);
    this.triggerOutputs();
  }

  // -------------------------------------------------------------------------
  // Key handling
  // -------------------------------------------------------------------------

  // Like Wiremod, the user's layout applies; without a user it is American.
  getLayout() {
    const name = this.inUse ? this.getLayoutName() : DEFAULT_KEYBOARD_LAYOUT;
    return KEYBOARD_LAYOUTS[name];
  }

  getRemappedKey(rawCode) {
    const code = normalizeKeyCode(rawCode);
    if (!code) return 0;
    const layout = this.getLayout();

    let ret = layout.normal[code];

    // A held special key (such as Shift) may override the character.
    for (const held of this.activeKeys) {
      const table = layout[held];
      if (held !== "normal" && table && table[code] !== undefined) {
        ret = table[code];
      }
    }

    if (ret === undefined || ret === null || ret === "") return 0;
    if (typeof ret === "string") ret = ret.codePointAt(0);
    if (!this.config.enterKeyAscii && ret === 10) ret = 13;
    return ret;
  }

  /** What this key types now, for a keyboard on the screen. "": nothing that can be seen. */
  getKeyLabel(code) {
    return getPrintableChar(this.getRemappedKey(code)).trim();
  }

  /** Does this key make the player leave the keyboard now? */
  isLeaveKey(rawCode) {
    const leaveKey = this.getLeaveKey();
    if (!leaveKey || normalizeKeyCode(rawCode) !== leaveKey) return false;
    // Ctrl + Left Alt is how some layouts type with AltGr; do not leave then.
    return leaveKey !== "AltLeft" || !this.isPressed("ControlLeft");
  }

  /**
   * Feed a physical key press. Returns "leave" when it is the leave key,
   * true when the state changed, false otherwise.
   */
  handleKeyDown(rawCode) {
    if (!this.inUse) return false;
    if (this.isLeaveKey(rawCode)) return "leave";
    const code = normalizeKeyCode(rawCode);
    this.heldKeys.add(code);
    if (this.isPressed(code)) return false;
    return this.keyPressed(code);
  }

  handleKeyUp(rawCode) {
    const code = normalizeKeyCode(rawCode);
    this.heldKeys.delete(code);
    if (!this.isPressed(code)) return false;
    this.keyReleased(code);
    return true;
  }

  releaseAllKeys() {
    if (this.activeKeys.size === 0 && this.heldKeys.size === 0) return false;
    this.heldKeys.clear();
    for (const code of Array.from(this.activeKeys)) {
      this.keyReleased(code);
    }
    return true;
  }

  keyPressed(code) {
    const key = this.getRemappedKey(code);
    if (!key) return false;

    if (!this.asciiCodes.has(key)) this.asciiCodes.set(key, code);

    this.activeKeys.add(code);
    this.pushBuffer(key, code);
    this.appendOutputString(key);
    this.triggerOutputs(key);
    return true;
  }

  keyReleased(code) {
    const key = this.getRemappedKey(code);
    if (!key) {
      this.activeKeys.delete(code);
      return;
    }

    this.activeKeys.delete(code);
    if (this.config.autoBuffer) {
      this.removeFromBufferByKey(key);
    }
    this.triggerOutputs(0);
  }

  isPressed(code) {
    return this.activeKeys.has(code);
  }

  isPressedAscii(key) {
    const code = this.asciiCodes.get(key);
    return code ? this.isPressed(code) : false;
  }

  appendOutputString(key) {
    if (key === 127) {
      // Backspace removes the last code point, not the last UTF-16 unit.
      const chars = Array.from(this.outputString);
      chars.pop();
      this.outputString = chars.join("");
    } else {
      this.outputString += getPrintableChar(key);
    }
  }

  // -------------------------------------------------------------------------
  // Buffer
  // -------------------------------------------------------------------------

  unshiftBuffer() {
    this.removeFromBufferByPosition(1);
  }

  pushBuffer(key, code) {
    this.buffer[0] += 1;
    this.buffer[this.buffer[0]] = key;

    if (!this.bufferLookup.has(code)) this.bufferLookup.set(code, []);
    this.bufferLookup.get(code).push(this.buffer[0]);
  }

  removeFromBufferByPosition(bufferPos) {
    if (this.buffer[0] <= 0) return;
    if (bufferPos < 1 || bufferPos > this.buffer[0]) return;
    this.buffer.splice(bufferPos, 1);
    this.buffer[0] -= 1;

    // Move all remaining keys down one step.
    for (const positions of this.bufferLookup.values()) {
      for (let i = 0; i < positions.length; i++) {
        if (bufferPos < positions[i]) positions[i] -= 1;
      }
    }
  }

  removeFromBufferByKey(key) {
    const code = this.asciiCodes.get(key);
    if (!code) return false;

    const positions = this.bufferLookup.get(code);
    if (!positions || positions.length === 0) return false;
    const bufferPos = positions.shift();

    this.removeFromBufferByPosition(bufferPos);
    return true;
  }

  // -------------------------------------------------------------------------
  // Editor integration
  // -------------------------------------------------------------------------

  getLeaveKeyLabel() {
    return formatKeyCodeLabel(this.getLeaveKey());
  }

  updateConfig(patch = {}) {
    if ("layout" in patch) {
      this.config.layout = KEYBOARD_LAYOUTS[patch.layout] ? patch.layout : DEFAULT_KEYBOARD_LAYOUT;
    }
    if ("leaveKey" in patch) {
      this.config.leaveKey = normalizeKeyCode(String(patch.leaveKey ?? "").trim());
    }
    if ("autoBuffer" in patch) this.config.autoBuffer = Boolean(patch.autoBuffer);
    if ("synchronous" in patch) {
      this.config.synchronous = Boolean(patch.synchronous);
      if (this.ply) this.ply.bindsBlocked = this.config.synchronous;
    }
    if ("enterKeyAscii" in patch) this.config.enterKeyAscii = Boolean(patch.enterKeyAscii);
    this.triggerOutputs();
  }

  shouldRebuildNodeForConfig() {
    return false;
  }

  getInspectorActions() {
    return [{
      id: "toggleCapture",
      label: this.inUse ? "Release Keyboard" : "Capture Keyboard",
      primary: true,
      kind: "button"
    }];
  }

  async performAction(actionId, _payload, { world, view } = {}) {
    if (actionId !== "toggleCapture") return;
    const usedWorld = world ?? this._world;
    usedWorld.playerInput?.useDevice(this, usedWorld, view ?? null);
  }

  renderCardPreview() {
    this._paintPreview();
    return {
      previewKey: "keyboard", // the element stays, only what has changed is painted again
      tag: "div",
      className: "wire-keyboard",
      children: [
        {
          tag: "button",
          className: "wire-keyboard-case",
          attrs: { type: "button" },
          children: [{ tag: "span", className: "wire-keyboard-label" }],
          // Not "click": Space/Enter typed into the keyboard must not toggle
          // capture through button activation.
          events: createPressEvents((e, { entity, world, view }) => {
            e.preventDefault();
            world.playerInput?.useDevice(entity, world, view);
          })
        }
      ],
      mount: (el) => {
        el.firstElementChild.insertAdjacentHTML("afterbegin", KEYBOARD_PICTURE);
        this._previewEl = el;
        this._paintedKey = "";
        this._paintPreview();
      }
    };
  }

  /** What the card says about the keyboard, and which of its keys are lit. */
  getCardState() {
    const { inUse, locked } = this;
    const leaveLabel = this.getLeaveKeyLabel();
    let title = "Click to capture the keyboard";
    if (inUse) title = leaveLabel ? `Press ${leaveLabel} or click to leave` : "Click to leave";
    else if (locked) title = 'Locked by the input "Kick"';
    return {
      state: inUse ? "typing" : locked ? "locked" : "free",
      label: inUse ? "" : locked ? "Locked by Kick" : "Click to capture",
      title: `${title} · ${this.getLayoutName()} layout`,
      leaveKeys: drawKeys(inUse ? [this.getLeaveKey()] : []),
      heldKeys: drawKeys(this.heldKeys)
    };
  }

  _paintPreview() {
    if (!this._previewEl) return; // there is no card yet
    const { state, label, title, leaveKeys, heldKeys } = this.getCardState();
    const key = JSON.stringify([state, title, leaveKeys, heldKeys]);
    if (this._paintedKey === key) return;
    this._paintedKey = key;
    const el = this._previewEl;
    const button = el.firstElementChild;
    el.dataset.state = state;
    button.dataset.hint = title;
    button.setAttribute("aria-label", title);
    button.setAttribute("aria-pressed", String(state === "typing"));
    el.querySelector(".wire-keyboard-label").textContent = label;
    el.querySelector(".keyboard-leave-key").setAttribute("d", leaveKeys);
    el.querySelector(".keyboard-held-keys").setAttribute("d", heldKeys);
  }

  destroy(world) {
    if (this.inUse) this.playerDetach();
    super.destroy(world);
  }
}
