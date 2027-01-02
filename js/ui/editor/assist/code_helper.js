// js/ui/editor/assist/code_helper.js
// The window of the E2 Helper and of the Starfall Helper: all that a language has, to look for it and to write it into the code. It also
// has the switch for the suggestions, which know the same (completion_list.js).

import { closeOnBackdrop, copyText, createDialog, drawHeader, openDialog } from "../../common/dialog.js";
import { drawIcon } from "../../common/icons.js";
import { isTouchScreen } from "../../common/keyboard_shortcuts.js";
import { SavedSettings } from "../../common/saved_settings.js";
import { escapeHtml } from "../../common/escape_html.js";

const ALL = "All";

/**
 * @typedef {object} HelperItem what the list has, its entries have the same name
 * @property {string} name @property {string} kind @property {string} group @property {object[]} entries
 */

/**
 * @typedef {object} HelperLanguage what the window asks a language
 * @property {string} title of the window
 * @property {string} note below the title
 * @property {string} gameHint at the switch for what only the game has
 * @property {string} storageKey what the browser remembers, the same for all pages
 * @property {string} [theme] class with the colors of its code
 * @property {() => Promise<{ types: string[] }>} load
 * @property {(reference: object, filter: { query: string, type: string, ret: string, isForGame: boolean }) => HelperItem[]} search type and ret:
 *   "": all, "void": nothing
 * @property {(reference: object) => string[]} getGroups in the order of the list
 * @property {(entry: object) => string} formatEntry
 * @property {(entry: object) => string} formatOwner what stands before the name, "": nothing
 * @property {(entry: object) => string[]} getNotes below its description
 * @property {(editor: import("../field/code_editor.js").CodeEditor, item: HelperItem) => void} insert
 * @property {(editor: import("../field/code_editor.js").CodeEditor) => string} [getQuery] what is looked for first when the window opens, without it the word at
 *   the cursor
 * @property {object} [completion] more options for createCompletion()
 */

const drawSelect = (name, label) => `
  <label class="helper-filter">${label}<select name="${name}"></select></label>`;

const createTemplate = ({ title, gameHint }) => `
  ${drawHeader({ icon: "book", title })}
  <div class="helper-bar">
    <label class="search-field">
      ${drawIcon("search")}
      <input name="query" type="text" placeholder="Name or what it does" aria-label="Search" autocomplete="off" spellcheck="false" />
    </label>
    ${drawSelect("type", "Takes")}
    ${drawSelect("ret", "Returns")}
  </div>
  <div class="helper-body">
    <div class="helper-groups" role="group" aria-label="Groups"></div>
    <div class="helper-list" role="listbox" aria-label="Found" tabindex="-1"></div>
    <div class="helper-info"></div>
  </div>
  <footer class="window-footer">
    <label class="helper-switch" data-name="game" data-hint="${gameHint}"><input type="checkbox" name="game" />Show what only the game has</label>
    <label class="helper-switch" data-name="suggest" data-hint="Without it only Ctrl+Space shows them"><input type="checkbox" name="suggest" />Suggestions while typing</label>
    <span class="helper-space"></span>
    <button type="button" data-close="">Close</button>
    <button type="button" class="primary" data-close="insert" data-hint="Write it into the code" data-hint-key="Enter">Insert</button>
  </footer>`;

const drawItem = ({ name, kind, entries }, index, formatOwner) => {
  const [first] = entries, { ret } = first, owners = new Set(entries.map((entry) => entry.self)), isOld = entries.every(({ deprecated }) => deprecated);
  const owner = owners.size > 1 ? "" : formatOwner(first);
  return `
    <div id="helperItem${index}" class="helper-item" role="option" aria-selected="false" data-kind="${kind}" data-is-old="${isOld}" data-is-here="${entries.some(({ isHere }) => isHere)}">
      <span><i>${owner}</i>${escapeHtml(name)}</span>${entries.length > 1 ? `<em>${entries.length}</em>` : ""}<small>${escapeHtml(ret)}</small>
    </div>`;
};

/** What the arguments and the results are for, if somebody has written it. */
function drawDetails({ args, returns = [] }) {
  const lines = [...args, ...returns.map(({ type, text }) => ({ name: `\u2192 ${type}`, text }))].filter(({ text }) => text);
  return lines.length ? `<dl>${lines.map(({ name, text }) => `<div><dt>${escapeHtml(name)}</dt><dd>${escapeHtml(text)}</dd></div>`).join("")}</dl>` : "";
}

function drawEntry(entry, index, hasLimits, { formatEntry, getNotes }) {
  const { kind, ret, text, deprecated, limit } = entry, notes = getNotes(entry);
  return `
    <section class="helper-entry" data-kind="${kind}">
      <div>
        <code>${escapeHtml(formatEntry(entry))}${ret ? ` <i>\u2192 ${escapeHtml(ret)}</i>` : ""}</code>
        <button type="button" class="ghost" data-copy="${index}" data-hint="Copy" aria-label="Copy">${drawIcon("copy")}</button>
      </div>
      ${deprecated ? `<p class="helper-old">${escapeHtml(deprecated)}</p>` : ""}
      ${text ? `<p>${escapeHtml(text)}</p>` : ""}
      ${drawDetails(entry)}
      ${hasLimits && limit ? `<p class="helper-limit">${escapeHtml(limit)}</p>` : ""}
      ${notes.length ? `<small>${escapeHtml(notes.join(" \u00b7 "))}</small>` : ""}
    </section>`;
}

/**
 * @param {HelperLanguage} language
 * @param {object} [options]
 * @param {boolean} [options.isForGame] the codes are for the game: show what only it has until the user changes it, and not what
 *   functions cannot do here
 * @param {boolean} [options.hasCompletion] false: no switch for the suggestions, as the editor has none
 */
export function createCodeHelper(language, { isForGame = false, hasCompletion = true } = {}) {
  const { title, storageKey, theme = "", formatEntry, formatOwner } = language;
  // Suggestions while the user types, and what only the game has
  const settings = new SavedSettings({ storageKey, defaults: { suggest: true, game: isForGame } });
  let ui = null, reference = null;
  let group = ALL;
  let shown = []; // items of the list
  let selected = 0;

  function build() {
    const dialog = createDialog(`window helper-modal ${theme}`.trim(), title, createTemplate(language)), find = (selector) => dialog.querySelector(selector);
    closeOnBackdrop(dialog);
    ui = {
      dialog, groupsEl: find(".helper-groups"), listEl: find(".helper-list"), infoEl: find(".helper-info"), noteEl: find(".window-title small"),
      query: find("[name=query]"), type: find("[name=type]"), ret: find("[name=ret]"), insertBtn: find("[data-close=insert]")
    };
    find("[data-name=suggest]").hidden = !hasCompletion;
    for (const name of ["game", "suggest"]) {
      const box = find(`[name=${name}]`);
      box.checked = settings.get(name);
      box.addEventListener("change", () => {
        settings.set({ [name]: box.checked });
        if (name === "game") search();
      });
    }
    ui.query.addEventListener("input", () => search());
    for (const select of [ui.type, ui.ret]) select.addEventListener("change", () => search());
    ui.groupsEl.addEventListener("click", (e) => {
      const name = e.target.closest("button")?.dataset.group;
      if (!name) return;
      group = name;
      search();
    });
    ui.listEl.addEventListener("click", (e) => {
      const index = [...ui.listEl.children].indexOf(e.target.closest(".helper-item"));
      if (index >= 0) select(index);
    });
    ui.listEl.addEventListener("dblclick", (e) => {
      if (e.target.closest(".helper-item")) dialog.close("insert");
    });
    ui.infoEl.addEventListener("click", (e) => {
      const button = e.target.closest("[data-copy]");
      if (button) copyText(formatEntry(shown[selected].entries[button.dataset.copy]), button);
    });
    dialog.addEventListener("keydown", (e) => {
      const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 12, PageUp: -12 }[e.key], isInList = e.target === ui.query || e.target === ui.listEl;
      if (step && isInList && shown.length) select(Math.max(0, Math.min(shown.length - 1, selected + step)));
      else if (e.key === "Enter" && isInList && shown.length) dialog.close("insert");
      else return;
      e.preventDefault();
    });
  }

  function select(index) {
    ui.listEl.children[selected]?.setAttribute("aria-selected", "false");
    selected = index;
    const el = ui.listEl.children[index], item = shown[index];
    el.setAttribute("aria-selected", "true");
    el.scrollIntoView({ block: "nearest" });
    ui.query.setAttribute("aria-activedescendant", el.id);
    ui.infoEl.innerHTML = `<h3 data-kind="${item.kind}">${escapeHtml(item.name)}<small>${item.group}</small></h3>${item.entries.map((entry, i) => drawEntry(entry, i, !isForGame, language)).join("")}`;
    ui.infoEl.scrollTop = 0;
  }

  function search() {
    const found = language.search(reference, {
      query: ui.query.value.trim(), type: ui.type.value, ret: ui.ret.value, isForGame: settings.get("game")
    });
    const counts = new Map([[ALL, found.length]]);
    for (const item of found) counts.set(item.group, (counts.get(item.group) ?? 0) + 1);
    if (!counts.get(group)) group = ALL;
    ui.groupsEl.innerHTML = [ALL, ...language.getGroups(reference)].filter((name) => counts.get(name)).map((name) => (
      `<button type="button" data-group="${name}" aria-pressed="${name === group}"><span>${name}</span><small>${counts.get(name)}</small></button>`
    )).join("");
    shown = group === ALL ? found : found.filter((item) => item.group === group);
    ui.listEl.innerHTML = shown.map((item, i) => drawItem(item, i, formatOwner)).join("") || "<p>Nothing found</p>";
    ui.listEl.scrollTop = 0;
    ui.insertBtn.disabled = shown.length === 0;
    selected = 0;
    if (shown.length) select(0);
    else ui.infoEl.innerHTML = "";
  }

  function showReference() {
    const types = reference.types.toSorted(), drawOptions = (names) => names.map((type) => `<option value="${type}">${type || "anything"}</option>`).join("");
    ui.type.innerHTML = drawOptions(["", ...types]);
    ui.ret.innerHTML = drawOptions(["", "void", ...types]);
    ui.noteEl.textContent = language.note;
  }

  return {
    /** For createCompletion(): the switch in the window turns the suggestions off */
    completion: { ...language.completion, isForGame, isOn: () => settings.get("suggest") },

    /**
     * Shows the window, with what is known of the word at the cursor, and writes into the editor what the user takes.
     * @param {import("../field/code_editor.js").CodeEditor|null} [editor]
     * @throws {Error} the descriptions cannot be loaded
     */
    async open(editor = null) {
      if (document.querySelector(".helper-modal[open]")) return;
      const word = editor?.getWord().trim() ?? "";
      if (!reference) {
        reference = await language.load();
        build();
        showReference();
      }
      ui.type.value = "";
      ui.ret.value = "";
      group = ALL;
      // A variable, for example, finds nothing
      for (const query of new Set([editor && language.getQuery?.(editor), /^\w{2,}$/.test(word) && word, ""])) {
        if (typeof query !== "string") continue;
        ui.query.value = query;
        search();
        if (shown.length) break;
      }
      const closed = openDialog(ui.dialog);
      if (!isTouchScreen()) ui.query.select();
      select(0);
      if (await closed === "insert" && shown.length && editor) language.insert(editor, shown[selected]);
    }
  };
}
