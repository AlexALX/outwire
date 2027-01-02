// js/world/chat.js
// The chat of the world: what players say, and texts that addons show to them.

export class Chat {
  constructor() {
    this.sayListeners = new Set();
    this.shownListeners = new Set();
    this.outputListeners = new Set();
  }

  /**
   * Hook "PlayerSay": the listener gets (ply, text, teamchat) and can return the text that
   * others will see instead, "" hides the message.
   */
  onSay(listener) {
    this.sayListeners.add(listener);
    return () => this.sayListeners.delete(listener);
  }

  /**
   * Hook "OnPlayerChat": what the player of this page gets to see of a message. The listener gets (ply, text, teamchat) and can return
   * true to hide it.
   */
  onShown(listener) {
    this.shownListeners.add(listener);
    return () => this.shownListeners.delete(listener);
  }

  /** A player says something. Returns what others see of it, "" if the message was hidden. */
  say(ply, text, teamchat = false) {
    let shown = String(text ?? "");
    for (const listener of Array.from(this.sayListeners)) {
      shown = listener(ply, shown, Boolean(teamchat)) ?? shown;
    }
    if (!shown) return shown;
    const isHidden = Array.from(this.shownListeners, (listener) => listener(ply, shown, Boolean(teamchat))).includes(true);
    return isHidden ? "" : shown;
  }

  /** The listener gets the texts of addons: { destination: "chat"|"center", text, segments }. */
  subscribeOutput(listener) {
    if (typeof listener !== "function") return () => {};
    this.outputListeners.add(listener);
    return () => this.outputListeners.delete(listener);
  }

  emitOutput(output) {
    for (const listener of Array.from(this.outputListeners)) listener(output);
  }
}
