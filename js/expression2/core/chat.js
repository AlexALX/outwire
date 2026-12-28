// js/expression2/core/chat.js
// Port of chat.lua: chips that run when somebody says something, and what was said.

import { isValidEntity } from "../../world/entities.js";
import { registerFunction, registerMethod } from "./init.js";
import { getChipOwner } from "./selfaware.js";

export function registerChatLib(registry) {
  const e2 = registry.__e2;
  const chatAlert = new Set(); // contexts of the chips that called runOnChat(1)
  const messages = new WeakMap(); // player -> their last message: { text, time, ply, teamchat }
  let last = { text: "", time: 0, ply: null, teamchat: false };

  // The message that the chips are getting now
  let author = null;
  let hidden = false;
  let replacement = null;

  e2.registerEvent("chat", [
    { name: "Player", type: "e" },
    { name: "Message", type: "s" },
    { name: "Team", type: "n" }
  ]);
  e2.registerCallback("destruct", (self) => chatAlert.delete(self));

  const { chat, clock } = registry.world;
  chat.onSay((ply, text, teamchat) => {
    const entry = { text, time: clock.nowSec(), ply, teamchat };
    messages.set(ply, entry);
    last = entry;

    author = ply;
    hidden = false;
    replacement = null;
    try {
      e2.triggerEvent("chat", [ply, text, teamchat ? 1 : 0]);
      for (const context of Array.from(chatAlert)) {
        context.data.runByChat = entry;
        context.chip.execute();
        context.data.runByChat = null;
      }
      return hidden ? "" : replacement;
    } finally {
      author = null;
    }
  });

  registerFunction(registry, "runOnChat(n)", (state, [activate]) => {
    if (activate !== 0) chatAlert.add(state);
    else chatAlert.delete(state);
  }, 3);

  registerFunction(registry, "chatClk()", (state) => (state.data.runByChat ? 1 : 0), 3, "n");
  registerFunction(registry, "chatClk(e)", (state, [ply]) => {
    if (!isValidEntity(ply)) return state.throw("Invalid player!", 0);
    return state.data.runByChat?.ply === ply ? 1 : 0;
  }, 3, "n");

  // Only the player who said it can hide or change the message with a chip
  const isAuthor = (state) => author !== null && getChipOwner(registry, state) === author;
  registerFunction(registry, "hideChat(n)", (state, [hide]) => {
    if (isAuthor(state)) hidden = hide !== 0;
  }, 3);
  registerFunction(registry, "modifyChat(s)", (state, [text]) => {
    if (isAuthor(state)) replacement = text;
  }, 3);

  registerFunction(registry, "lastSpoke()", () => last.ply, 3, "e");
  registerFunction(registry, "lastSaid()", () => last.text, 3, "s");
  registerFunction(registry, "lastSaidWhen()", () => last.time, 3, "n");
  registerFunction(registry, "lastSaidTeam()", () => (last.teamchat ? 1 : 0), 3, "n");

  /** A function that reads the last message of a player. */
  const method = (name, ret, fallback, read) => registerMethod(registry, "e", `${name}()`, (state, [ply]) => {
    if (!isValidEntity(ply)) return state.throw("Invalid entity!", fallback);
    if (!ply.isPlayer) return state.throw("Not a player", fallback);
    const entry = messages.get(ply);
    return entry ? read(entry) : fallback;
  }, 3, ret);
  method("lastSaid", "s", "", (entry) => entry.text);
  method("lastSaidWhen", "n", 0, (entry) => entry.time);
  method("lastSaidTeam", "n", 0, (entry) => (entry.teamchat ? 1 : 0));
}
