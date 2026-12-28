// js/contraptions/motd.js
// The message of the day: a node with a text, which the page shows in a window when somebody opens the circuit. It is only for the page:
// there is no such entity in the game, and E2 does not see it. Its output "Closed" lets a circuit wait until the text was read.

import { BaseEntity } from "../entities/base_entity.js";
import { parseMarkup } from "../libs/text_markup.js";

export const MAX_MOTD_TITLE = 80;
export const MAX_MOTD_TEXT = 10000;

const USUAL_TITLE = "Message of the Day";

/** @typedef {{ title: string, text: string }} Message title: "" for the usual one, text: see parseMarkup() */

/** A valid message, blueprints can have anything. @returns {Message} */
export function normalizeMessage({ title, text } = {}) {
  const read = (value) => (typeof value === "string" ? value : "");
  return {
    title: read(title).replace(/\s+/g, " ").trim().slice(0, MAX_MOTD_TITLE),
    text: read(text).replace(/\r\n?/g, "\n").slice(0, MAX_MOTD_TEXT)
  };
}

export class MotdNode extends BaseEntity {
  static className = "motd";
  static title = USUAL_TITLE;
  static printName = USUAL_TITLE;
  static category = "Page";
  static isInWorld = false;
  static isSingle = true;

  #isClosed = false;
  #preview = null; // of the text as it is now

  constructor(opts = {}) {
    super(opts);
    this.setMessage(opts.config ?? {});
    this.adjustPorts("outputs", [{ name: "Closed", type: "n" }]);
  }

  /** @param {Partial<Message>} message */
  setMessage(message) {
    this.config = normalizeMessage(message);
    this.#preview = null;
  }

  /** @returns {Message} with the title that is shown */
  get message() {
    const { title, text } = this.config;
    return { title: title || USUAL_TITLE, text };
  }

  /** It is always 0 for at least a tick, so a circuit sees the change also if nobody has to read the message. It stays 1 after that. */
  think(_dt, world) {
    if (this.#isClosed || world.isMessageOpen()) return;
    this.#isClosed = true;
    this.setOutput("Closed", 1);
  }

  getTipName() {
    return this.message.title;
  }

  getCardHeaderActions() {
    return [{ id: "show", label: "Open", actionId: "show" }, { id: "configure", label: "Edit", actionId: "configure" }];
  }

  /** Somebody only reads it there. */
  getSceneActions() {
    return [];
  }

  getInspectorActions() {
    return [{ id: "configure", label: "Edit", primary: true }, { id: "show", label: "Open" }];
  }

  async performAction(actionId, _payload, ctx = {}) {
    if (actionId === "configure") await ctx.editMotd?.(this);
    else if (actionId === "show") await ctx.showMotd?.(this);
  }

  renderCardPreview() {
    const { text } = this.config;
    this.#preview ??= {
      previewKey: text || "empty",
      tag: "div",
      className: "motd-card markup",
      children: text.trim() ? parseMarkup(text) : [{ tag: "p", className: "muted", text: "No text yet" }]
    };
    return this.#preview;
  }
}
