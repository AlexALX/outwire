import test from "node:test";
import assert from "node:assert/strict";
import { createChatPanel, registerChatConsoleCommands } from "../../js/ui/common/chat_panel.js";
import { Chat } from "../../js/world/chat.js";
import { ConVarStore } from "../../js/world/convars.js";

const frames = [];
globalThis.requestAnimationFrame = (callback) => frames.push(callback);
const drawFrame = () => frames.splice(0).forEach((callback) => callback());

function createEventTarget() {
  const listeners = new Map();
  return {
    addEventListener(name, callback) {
      listeners.set(name, callback);
    },
    dispatch(name, event) {
      listeners.get(name)?.(event);
    },
    after() {}
  };
}

globalThis.document = { createElement: () => Object.assign(createEventTarget(), { setAttribute() {} }) }; // for the buttons of the history

/** The list of messages, as far as the chat uses it: every line is an element. */
function createLog() {
  const log = { lines: [], scrollTop: 0, renders: 0 };
  return Object.defineProperties(log, {
    innerHTML: {
      get: () => log.lines.join(""),
      set: (html) => {
        log.renders += 1;
        log.lines = html.match(/<div.*?<\/div>/gs) ?? [];
      }
    },
    scrollHeight: { get: () => log.lines.length * 20 },
    firstElementChild: { get: () => ({ remove: () => log.lines.shift() }) },
    insertAdjacentHTML: {
      value: (place, html) => {
        assert.equal(place, "beforeend");
        log.lines.push(html);
      }
    }
  });
}

function createContainer({ log, form = createEventTarget(), input = createEventTarget() }) {
  const parts = { "[data-chat-log]": log, "[data-chat-form]": form, "[data-chat-input]": input };
  return { innerHTML: "", querySelector: (selector) => parts[selector] ?? null };
}

test("chat input restores draft while navigating sent messages", () => {
  const input = Object.assign(createEventTarget(), { value: "" });
  const form = createEventTarget();
  const panel = createChatPanel({
    container: createContainer({ log: createLog(), form, input }),
    chat: new Chat()
  });

  const submit = () => form.dispatch("submit", { preventDefault() {} });
  const press = (key, modifiers = {}) => {
    let prevented = false;
    input.dispatch("keydown", {
      key,
      isComposing: false,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      ...modifiers,
      preventDefault() {
        prevented = true;
      }
    });
    return prevented;
  };

  input.value = "first message";
  submit();
  input.value = "/team second message";
  submit();

  input.value = "unsent draft";
  assert.equal(press("ArrowUp"), true);
  assert.equal(input.value, "/team second message");
  assert.equal(press("ArrowUp"), true);
  assert.equal(input.value, "first message");
  assert.equal(press("ArrowDown"), true);
  assert.equal(input.value, "/team second message");
  assert.equal(press("ArrowDown"), true);
  assert.equal(input.value, "unsent draft");
  assert.equal(press("ArrowUp", { ctrlKey: true }), false);

  panel.destroy();
});

test("say and say_team console commands say it in the chat", () => {
  const log = createLog();
  const sent = [];
  const chat = new Chat();
  chat.onSay((ply, text, teamchat) => {
    sent.push({ ply, text, teamchat });
  });
  const player = { entIndex: 1, name: "Player", isPlayer: true };
  const panel = createChatPanel({
    container: createContainer({ log }),
    defaultPlayer: player,
    chat
  });
  const convars = new ConVarStore();
  registerChatConsoleCommands(convars, panel);

  assert.equal(convars.executeCommand('say "hello everyone"'), "");
  assert.equal(convars.executeCommand('say_team "team message"'), "");
  assert.deepEqual(sent, [
    { ply: player, text: "hello everyone", teamchat: false },
    { ply: player, text: "team message", teamchat: true }
  ]);
  assert.match(log.innerHTML, /\[TEAM\]/);
  assert.match(log.innerHTML, /team message/);

  panel.destroy();
});

test("what chips print is added to the messages that are there", () => {
  const log = createLog();
  const chat = new Chat();
  const panel = createChatPanel({ container: createContainer({ log }), chat });
  const print = (text) => chat.emitOutput({ destination: "chat", segments: [{ color: null, text }], text });
  assert.match(log.innerHTML, /No chat messages yet/);

  print("line 1");
  assert.equal(log.lines.length, 1);
  assert.match(log.innerHTML, /line 1</);

  const { renders } = log;
  for (let i = 2; i <= 305; i++) print(`line ${i}`);
  assert.equal(log.renders, renders, "the other lines are not made again");
  assert.equal(log.lines.length, 300, "only the newest ones stay");
  assert.match(log.lines[0], /line 6</);
  assert.match(log.lines.at(-1), /line 305</);

  assert.equal(frames.length, 1, "all lines of a frame need one scroll");
  drawFrame();
  assert.equal(log.scrollTop, log.scrollHeight);

  const shown = log.innerHTML;
  panel.render();
  assert.equal(log.innerHTML, shown);
  panel.clear();
  assert.match(log.innerHTML, /No chat messages yet/);
  print("after");
  assert.equal(log.lines.length, 1);

  panel.destroy();
});
