// js/ui/common/player_input_bar.js
// How the page shows that the keys go to the player (js/platform/keyboard.js): a button in the
// toolbar, and a bar at the bottom. Shortcuts of the page do not work then, so the bar is shown
// above everything, windows included. A touch screen has a keyboard there instead (screen_keyboard.js),
// and the bar only says why it is not there.

import { isTouchScreen } from "./keyboard_shortcuts.js";

/**
 * Toolbar toggle: "Player input" on/off. Its color and its hint show whether the game has the keys.
 */
export function attachPlayerInputButton(button, controller) {
  if (!button) return () => {};
  const render = () => {
    const on = controller.enabled;
    button.setAttribute("aria-pressed", String(on));
    button.dataset.hint = on
      ? "Keys go to the player (runOnKeys, keyPressed, Wire Keyboard). Click to stop."
      : "Send keyboard input to the player, like playing the game";
  };
  // pointerdown instead of click: Space/Enter while playing must not toggle it.
  button.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    controller.toggle();
  });
  button.addEventListener("click", (e) => {
    // Keyboard activation (when input is off) still works.
    if (e.detail === 0) controller.toggle();
  });
  render();
  return controller.subscribe(render);
}

/**
 * What the bar says, or null while the keys belong to the page.
 * @param {(device: object) => string} [getDeviceName] how the page calls a keyboard
 * @returns {{ paused: boolean, title: string, text: string, leaveKey: string, canStop: boolean }|null}
 *   canStop: nothing but the open window can be clicked
 */
export function describeCapture(controller, getDeviceName = (device) => device.getTipName()) {
  if (!controller.enabled) return null;
  const pageFocus = controller.getPageFocus();
  if (pageFocus) {
    return {
      paused: true,
      title: "Keyboard capture is paused",
      text: pageFocus === "window" ? "Until the window is closed" : "While you are in a text field",
      leaveKey: "",
      canStop: pageFocus !== "window"
    };
  }
  const { device } = controller;
  return {
    paused: false,
    title: "Keyboard is captured, page shortcuts are off",
    text: controller.isPaused()
      ? "Keys do nothing until the ticks go on"
      : `Keys go to ${device ? `"${getDeviceName(device)}"` : "the player"}`,
    leaveKey: device?.getLeaveKeyLabel?.() ?? "",
    canStop: true
  };
}

/**
 * Calls back when what describeCapture() says may be different.
 * @returns {() => void} ends it
 */
export function watchCapture(controller, update, doc = document) {
  doc.addEventListener("toggle", (e) => {
    if (e.target.tagName === "DIALOG") update();
  }, true);
  // The focus decides whether the capture is paused. An element that is removed loses it
  // without an event, which is noticed on the next key or click
  for (const type of ["focusin", "focusout", "pointerup", "keydown"]) {
    doc.defaultView.addEventListener(type, update, true);
  }
  update();
  return controller.subscribe(update);
}

/** @param {{ controller: object, doc?: Document, getDeviceName?: Function }} [options] */
export function attachPlayerInputBar({ controller, doc = document, getDeviceName }) {
  const bar = doc.createElement("div");
  bar.className = "player-input-bar";
  bar.popover = "manual"; // popovers are drawn above modal dialogs
  bar.setAttribute("role", "status");
  bar.innerHTML = `
    <div><strong></strong><span></span></div>
    <span class="player-input-bar-leave"><kbd></kbd> to leave</span>
    <button type="button">Stop</button>
  `;
  doc.body.appendChild(bar);
  const [infoEl, leaveEl, button] = bar.children;
  const [titleEl, textEl] = infoEl.children;
  const keyEl = leaveEl.querySelector("kbd");

  const setText = (el, text) => {
    if (el.textContent !== text) el.textContent = text;
  };
  const render = () => {
    const capture = describeCapture(controller, getDeviceName);
    const state = capture?.paused || !isTouchScreen() ? capture : null;
    if (bar.matches(":popover-open") !== Boolean(state)) bar.togglePopover();
    if (!state) return;
    bar.classList.toggle("is-paused", state.paused);
    setText(titleEl, state.title);
    setText(textEl, state.text);
    setText(keyEl, state.leaveKey);
    leaveEl.hidden = !state.leaveKey;
    button.hidden = !state.canStop;
  };

  // pointerdown instead of click, like the button of the toolbar: the bar must not take the focus
  bar.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.button === 0 && e.target === button) controller.disable();
  });

  // Whatever was shown last is on top, so the bar has to be shown again after a dialog
  doc.addEventListener("toggle", (e) => {
    if (e.target.tagName !== "DIALOG") return;
    if (bar.matches(":popover-open")) bar.hidePopover();
  }, true);
  return watchCapture(controller, render, doc);
}
