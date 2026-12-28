import { escapeHtml } from "./escape_html.js";
import { InputHistory } from "./input_history.js";
import { scrollToEnd } from "./scroll_to_end.js";

const MAX_LINES = 300;

function formatPlayerName(ply) {
  if (!ply || typeof ply !== "object") return "Player";
  return String(ply.name || "Player");
}

function formatTime(ts) {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return "";
  const d = new Date(n * 1000);
  if (Number.isNaN(d.getTime())) return "";
  return d.toTimeString().slice(0, 8);
}

function formatOutputSegment(segment) {
  const text = escapeHtml(String(segment?.text ?? ""));
  const color = segment?.color;
  if (!Array.isArray(color) || color.length < 3) return text;
  const channels = color.slice(0, 3).map((value) => {
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(0, Math.min(255, Math.round(number))) : 255;
  });
  return `<span style="color:rgb(${channels.join(", ")})">${text}</span>`;
}

/** A line of the chat, see pushRecord() for the records. */
function formatRecord(rec) {
  if (rec.kind === "output") {
    const output = Array.isArray(rec.segments)
      ? rec.segments.map(formatOutputSegment).join("")
      : escapeHtml(rec.text);
    return `<div class="e2-chat-line e2-chat-output">${output}</div>`;
  }
  const timeStr = formatTime(rec.time);
  const who = escapeHtml(formatPlayerName(rec.ply));
  const teamBadge = rec.teamchat ? `<span class="e2-chat-tag is-team">[TEAM]</span> ` : "";
  if (rec.hidden) {
    return `<div class="e2-chat-line is-hidden">${timeStr ? `<span class="e2-chat-time">${timeStr}</span> ` : ""}${teamBadge}<span class="e2-chat-tag">[HIDDEN]</span> ${who}: ${escapeHtml(rec.rawText)}</div>`;
  }
  const modBadge = rec.modified ? `<span class="e2-chat-tag is-mod">[MOD]</span> ` : "";
  return `<div class="e2-chat-line">${timeStr ? `<span class="e2-chat-time">${timeStr}</span> ` : ""}${teamBadge}${modBadge}<strong>${who}</strong>: ${escapeHtml(rec.displayText)}</div>`;
}

export function createChatPanel({
  container,
  chat,
  defaultPlayer = null,
  onAfterDispatch = null,
  onToggle = null
}) {
  if (!container) return null;

  const ply = defaultPlayer ?? { id: 0, entIndex: 0, name: "Player", isPlayer: true };

  container.innerHTML = `
    <div class="e2-chat-panel">
      <div class="e2-chat-toolbar">
        <span class="e2-chat-title">Chat</span>
        <span class="e2-chat-hint">/team msg · /clear</span>
        ${onToggle ? `<button type="button" class="e2-chat-close" data-chat-close data-hint="Hide" aria-label="Hide the chat">×</button>` : ""}
      </div>
      <div class="e2-chat-log" data-chat-log></div>
      <form class="e2-chat-form" data-chat-form>
        <input
          type="text"
          class="e2-chat-input"
          data-chat-input
          placeholder="Say something or /team text..."
          autocomplete="off"
          spellcheck="false"
        />
        <button type="submit" class="e2-chat-send">Send</button>
      </form>
    </div>
  `;

  const logEl = container.querySelector("[data-chat-log]");
  const formEl = container.querySelector("[data-chat-form]");
  const inputEl = container.querySelector("[data-chat-input]");
  const closeEl = container.querySelector("[data-chat-close]");

  const history = [];
  const sentMessages = inputEl && new InputHistory(inputEl);
  let centerTimer = null;
  let centerEl = null;

  /** Adds one line: a chip may print many of them in a tick. */
  const pushRecord = (record) => {
    history.push(record);
    panel.onNews?.();
    if (history.length === 1) {
      render(); // instead of the text that there are none
      return;
    }
    logEl.insertAdjacentHTML("beforeend", formatRecord(record));
    if (history.length > MAX_LINES) {
      history.shift();
      logEl.firstElementChild.remove();
    }
    scrollToEnd(logEl);
  };

  const showCenterOutput = (text) => {
    const doc = container.ownerDocument ?? globalThis.document;
    if (!doc?.body) return;
    if (!centerEl) {
      centerEl = doc.createElement("div");
      centerEl.className = "e2-hud-center";
      Object.assign(centerEl.style, {
        position: "fixed",
        left: "50%",
        top: "50%",
        transform: "translate(-50%, -50%)",
        zIndex: "10000",
        maxWidth: "80vw",
        padding: "8px 14px",
        borderRadius: "4px",
        background: "rgba(0, 0, 0, 0.72)",
        color: "#fff",
        font: "600 20px system-ui, sans-serif",
        textAlign: "center",
        pointerEvents: "none",
        display: "none"
      });
      doc.body.appendChild(centerEl);
    }
    centerEl.textContent = text;
    centerEl.style.display = "block";
    if (centerTimer !== null) clearTimeout(centerTimer);
    centerTimer = setTimeout(() => {
      if (centerEl) centerEl.style.display = "none";
      centerTimer = null;
    }, 3000);
  };

  const pushOutput = (output) => {
    const record = typeof output === "string" ? { text: output } : output ?? {};
    const text = String(record.text ?? "");
    if (record.destination === "center") {
      showCenterOutput(text);
      return;
    }
    pushRecord({
      kind: "output",
      text,
      segments: Array.isArray(record.segments) ? record.segments : null
    });
  };

  const render = () => {
    if (!logEl) return;
    if (history.length === 0) {
      logEl.innerHTML = `<div class="e2-chat-empty">No chat messages yet</div>`;
      return;
    }
    logEl.innerHTML = history.map(formatRecord).join("");
    scrollToEnd(logEl);
  };

  if (closeEl && typeof onToggle === "function") {
    closeEl.addEventListener("click", () => onToggle(false));
  }

  inputEl?.addEventListener("keydown", (e) => {
    if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
    if (sentMessages.handleKey(e)) e.preventDefault();
  });

  const unsubscribeOutput = chat.subscribeOutput(pushOutput);

  const dispatchPlayerMessage = (text, teamchat) => {
    const time = Date.now() / 1000;
    const shown = chat.say(ply, text, teamchat);
    pushRecord({
      ply,
      rawText: text,
      displayText: shown,
      teamchat,
      hidden: shown === "",
      modified: shown !== text,
      time
    });

    onAfterDispatch?.();
    return shown;
  };

  formEl?.addEventListener("submit", (e) => {
    e.preventDefault();
    const raw = String(inputEl?.value ?? "").trim();
    if (!raw) return;
    inputEl.value = "";

    if (raw === "/clear") {
      history.length = 0;
      render();
      return;
    }

    sentMessages.add(raw);

    const isTeam = /^\/team\s+/i.test(raw);
    const text = isTeam ? raw.replace(/^\/team\s+/i, "").trim() : raw;
    if (!text) return;
    dispatchPlayerMessage(text, isTeam);
  });

  render();

  const panel = {
    /** @type {(() => void)|null} there is a new line, set by the page */
    onNews: null,
    render,
    pushOutput,
    say(text, teamchat = false) {
      const message = String(text ?? "").trim();
      if (!message) return "";
      return dispatchPlayerMessage(message, Boolean(teamchat));
    },
    pushSystem(text) {
      pushRecord({
        ply: { id: -1, name: "System", isPlayer: false },
        rawText: String(text ?? ""),
        displayText: String(text ?? ""),
        teamchat: false,
        hidden: false,
        modified: false,
        time: Date.now() / 1000
      });
    },
    clear() {
      history.length = 0;
      render();
    },
    /** All lines as a text. */
    get text() {
      return history.length > 0 ? Array.from(logEl.children, (line) => line.textContent).join("\n") : "";
    },
    destroy() {
      unsubscribeOutput?.();
      if (centerTimer !== null) clearTimeout(centerTimer);
      centerEl?.remove();
    }
  };
  return panel;
}

export function registerChatConsoleCommands(convars, chatPanel) {
  if (typeof convars?.registerCommand !== "function") {
    throw new TypeError("Convar store must support console commands");
  }
  if (typeof chatPanel?.say !== "function") {
    throw new TypeError("Chat panel must support sending messages");
  }

  convars.registerCommand("say", (args) => {
    chatPanel.say(args.join(" "), false);
    return "";
  });
  convars.registerCommand("say_team", (args) => {
    chatPanel.say(args.join(" "), true);
    return "";
  });
}
