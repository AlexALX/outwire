// js/ui/common/screen_keyboard.js
// A keyboard on the screen for the player and for a Wire Keyboard, see js/platform/keyboard.js. The one that a phone has by itself only
// types letters: it has no arrows, and nobody learns from it which key is held.

import { drawIcon } from "./icons.js";
import { isTouchScreen } from "./keyboard_shortcuts.js";
import { describeCapture, watchCapture } from "./player_input_bar.js";

const LATCH_MS = 400; // Shift stays down after a shorter tap, until the next key
const WIDE = "(min-width: 700px)"; // there is room for two pages beside each other

/** They change what other keys do. */
const MODIFIERS = new Set(["ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight", "AltLeft", "AltRight", "MetaLeft", "MetaRight"]);

const letters = (text) => [...text].map((letter) => `Key${letter}`);
const digits = (text, name = "Digit") => [...text].map((digit) => `${name}${digit}`);
const functionKeys = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => `F${from + i}`);

/**
 * Above all pages. A row has the names of KeyboardEvent.code, [name, width], or a number: an empty place of this width. Enter is also
 * at its usual place below the letters, but menus need it beside the arrows.
 */
export const FIXED_KEYS = [
  "Escape", "Tab", "ControlLeft", "AltLeft", "ArrowLeft", "ArrowUp", "ArrowDown", "ArrowRight", ["Enter", 1.5]
];

export const KEY_PAGES = Object.freeze({
  letters: {
    title: "ABC",
    rows: [
      digits("1234567890"),
      letters("QWERTYUIOP"),
      [0.5, ...letters("ASDFGHJKL"), 0.5],
      [["ShiftLeft", 1.5], ...letters("ZXCVBNM"), ["Backspace", 1.5]],
      [["Comma", 1.5], ["Space", 5], ["Period", 1.5], ["Enter", 2]]
    ]
  },
  symbols: {
    title: "Fn ;=",
    rows: [
      functionKeys(1, 6),
      functionKeys(7, 12),
      ["Backquote", "Minus", "Equal", "BracketLeft", "BracketRight", "Backslash"],
      ["Semicolon", "Quote", "Slash", "IntlBackslash", ["AltRight", 2]],
      [["ShiftLeft", 1.5], "Insert", "Delete", "Home", "End", "PageUp", "PageDown"]
    ]
  },
  numpad: {
    title: "Num",
    rows: [
      ["PrintScreen", "ScrollLock", "Pause", 0.3, "NumLock", "NumpadDivide", "NumpadMultiply", "NumpadSubtract"],
      [["CapsLock", 1.5], ["ContextMenu", 1.5], 0.3, ...digits("789", "Numpad"), "NumpadAdd"],
      [["MetaLeft", 1.5], ["MetaRight", 1.5], 0.3, ...digits("456", "Numpad"), "Backspace"],
      [["ShiftRight", 1.5], ["ControlRight", 1.5], 0.3, ...digits("123", "Numpad"), "NumpadEnter"],
      [["Space", 3], 0.3, ["Numpad0", 2], ["NumpadDecimal", 2]]
    ]
  }
});

const LABELS = Object.freeze({
  Escape: "Esc", ControlLeft: "Ctrl", ControlRight: "Ctrl", AltLeft: "Alt", AltRight: "AltGr", MetaLeft: "Win", MetaRight: "Win",
  ShiftLeft: "Shift", ShiftRight: "Shift", CapsLock: "Caps", ContextMenu: "Menu", Space: "Space",
  ArrowLeft: "←", ArrowUp: "↑", ArrowDown: "↓", ArrowRight: "→", Backspace: "⌫", Enter: "⏎", NumpadEnter: "⏎",
  Insert: "Ins", Delete: "Del", PageUp: "PgUp", PageDown: "PgDn", PrintScreen: "PrtSc", ScrollLock: "ScrLk", NumLock: "Num",
  Backquote: "`", Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Backslash: "\\", IntlBackslash: "<",
  Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/",
  NumpadDivide: "/", NumpadMultiply: "*", NumpadSubtract: "-", NumpadAdd: "+", NumpadDecimal: "."
});

/** @param {object|null} device a keyboard with a layout of its own */
export const getKeyLabel = (code, device = null) =>
  device?.getKeyLabel?.(code) || LABELS[code] || code.replace(/^(Key|Digit|Numpad)/, "");

/**
 * Which keys are down. Every finger holds one, and a short tap on Shift, Ctrl or Alt holds it for the next key, as one hand has no
 * other finger for that.
 */
export class ScreenKeys {
  #controller;
  #fingers = new Map(); // pointerId -> { code, since, isUsed }
  #latched = new Set();

  /** @param {{ pressKey: (code: string) => void, releaseKey: (code: string) => void, device: object|null }} controller */
  constructor(controller) {
    this.#controller = controller;
  }

  isDown(code) {
    return this.#latched.has(code) || this.#isHeld(code);
  }

  #isHeld(code) {
    return [...this.#fingers.values()].some((finger) => finger.code === code);
  }

  /** @param {number} now ms */
  press(pointerId, code, now) {
    if (this.#latched.delete(code)) {
      this.#controller.releaseKey(code);
      return;
    }
    if (this.#isHeld(code)) return;
    if (!MODIFIERS.has(code)) for (const finger of this.#fingers.values()) finger.isUsed = true;
    const finger = { code, since: now, isUsed: false };
    this.#fingers.set(pointerId, finger);
    const { device } = this.#controller;
    this.#controller.pressKey(code);
    if (this.#controller.device !== device) finger.isUsed = true; // the player has left it with this key
  }

  /** @param {boolean} [isCancelled] the browser has taken the finger away */
  release(pointerId, now, isCancelled = false) {
    const finger = this.#fingers.get(pointerId);
    if (!finger) return;
    this.#fingers.delete(pointerId);
    const { code, since, isUsed } = finger;
    const isModifier = MODIFIERS.has(code);
    if (isModifier && !isUsed && !isCancelled && now - since < LATCH_MS) {
      this.#latched.add(code);
      return;
    }
    this.#controller.releaseKey(code);
    if (!isModifier) this.#releaseLatched();
  }

  #releaseLatched() {
    for (const code of this.#latched) this.#controller.releaseKey(code);
    this.#latched.clear();
  }

  releaseAll() {
    for (const { code } of this.#fingers.values()) this.#controller.releaseKey(code);
    this.#fingers.clear();
    this.#releaseLatched();
  }
}

const drawKey = (key) => {
  if (typeof key === "number") return `<i style="--width: ${key}"></i>`;
  const [code, width = 1] = [key].flat();
  return `<button type="button" tabindex="-1" data-code="${code}" aria-label="${code}" style="--width: ${width}"></button>`;
};
const drawRow = (keys) => `<div class="screen-keyboard-row">${keys.map(drawKey).join("")}</div>`;

/**
 * Shows it at the end of the page while the player gets the keys, on touch screens only.
 * @param {{ controller: object, page: HTMLElement, getDeviceName?: Function }} options controller: a PlayerInputController
 */
export function attachScreenKeyboard({ controller, page, getDeviceName }) {
  if (!isTouchScreen()) return;
  const pages = Object.entries(KEY_PAGES);
  const el = document.createElement("section");
  el.className = "screen-keyboard";
  el.hidden = true;
  el.setAttribute("aria-label", "Keyboard");
  el.innerHTML = `
    <div class="screen-keyboard-bar">
      <div class="segments" role="group" aria-label="Keys">
        ${pages.map(([id, { title }]) => `<button type="button" data-keys="${id}">${title}</button>`).join("")}
      </div>
      <span></span>
      <button type="button" class="screen-keyboard-close" aria-label="Close the keyboard">${drawIcon("close")}</button>
    </div>
    ${drawRow(FIXED_KEYS)}
    <div class="screen-keyboard-pages">
      ${pages.map(([id, { rows }]) => `<div data-page="${id}">${rows.map(drawRow).join("")}</div>`).join("")}
    </div>`;
  page.append(el);
  // For what lies above the page but not on the keys, 0 while it is hidden
  new ResizeObserver(() => document.body.style.setProperty("--screen-keyboard-height", `${el.offsetHeight}px`)).observe(el);

  const keys = new ScreenKeys(controller);
  const keyEls = [...el.querySelectorAll("[data-code]")];
  const textEl = el.querySelector(".screen-keyboard-bar > span");
  const wide = window.matchMedia(WIDE);
  let wantedPage = "letters";

  const showPage = () => {
    const shown = wide.matches && wantedPage === "letters" ? "symbols" : wantedPage; // the letters are always there then
    for (const pageEl of el.querySelectorAll("[data-page]")) {
      pageEl.hidden = pageEl.dataset.page !== shown && !(wide.matches && pageEl.dataset.page === "letters");
    }
    for (const tab of el.querySelectorAll("[data-keys]")) {
      tab.hidden = wide.matches && tab.dataset.keys === "letters";
      tab.setAttribute("aria-pressed", String(tab.dataset.keys === shown));
    }
  };

  const showKeys = () => {
    const { device } = controller;
    for (const keyEl of keyEls) {
      const { code } = keyEl.dataset;
      const label = getKeyLabel(code, device);
      if (keyEl.textContent !== label) keyEl.textContent = label;
      keyEl.classList.toggle("is-down", keys.isDown(code));
      keyEl.classList.toggle("is-leave-key", Boolean(device?.isLeaveKey(code)));
    }
  };

  const update = () => {
    const state = describeCapture(controller, getDeviceName);
    const isShown = Boolean(state && !state.paused);
    if (!isShown) keys.releaseAll();
    el.hidden = !isShown;
    document.body.dataset.keyboard = String(isShown);
    if (!isShown) return;
    textEl.textContent = state.text;
    showKeys();
  };

  el.addEventListener("pointerdown", (e) => {
    e.preventDefault(); // the focus stays where it is
    if (e.button !== 0) return;
    const { code, keys: pageId } = e.target.closest("button")?.dataset ?? {};
    if (code) {
      el.setPointerCapture(e.pointerId); // the key may be on a page that is closed meanwhile
      keys.press(e.pointerId, code, e.timeStamp);
      showKeys();
    } else if (pageId) {
      wantedPage = pageId;
      showPage();
    }
  });
  for (const type of ["pointerup", "pointercancel"]) {
    el.addEventListener(type, (e) => {
      keys.release(e.pointerId, e.timeStamp, type === "pointercancel");
      showKeys();
    });
  }
  // Not with the press, or what is below the button would get the rest of the tap
  el.querySelector(".screen-keyboard-close").addEventListener("click", () => controller.disable());
  window.addEventListener("blur", () => {
    keys.releaseAll();
    showKeys();
  });
  el.addEventListener("contextmenu", (e) => e.preventDefault());
  wide.addEventListener("change", showPage);
  showPage();
  watchCapture(controller, update);
}
