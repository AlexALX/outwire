// js/ui/editor/assist/e2_helper.js
// The E2 Helper, as in the game: a window with all functions, events and constants of E2, to look for them and to write them into the
// code. It also has the switch for the suggestions, which know the same (completion_list.js).

import { closeOnBackdrop, copyText, createDialog, drawHeader, openDialog } from "../../common/dialog.js";
import { drawIcon } from "../../common/icons.js";
import { isTouchScreen } from "../../common/keyboard_shortcuts.js";
import { SavedSettings } from "../../common/saved_settings.js";
import { getInsertion } from "../expression2/completion.js";
import { formatEntry, loadE2Reference } from "../expression2/e2_reference.js";
import { GROUP_NAMES, searchReference } from "../expression2/helper_search.js";
import { escapeHtml } from "../../common/escape_html.js";

const ALL = "All";

/** What the browser remembers, the same for both pages. */
const STORAGE_KEY = "e2editor.helper";

const drawSelect = (name, label) => `
  <label class="helper-filter">${label}<select name="${name}"></select></label>`;

const TEMPLATE = `
  ${drawHeader({ icon: "book", title: "E2 Helper" })}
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
    <label class="helper-switch" data-name="game" data-hint="Red names in the editor: they need the game"><input type="checkbox" name="game" />Show what only the game has</label>
    <label class="helper-switch" data-name="suggest" data-hint="Without it only Ctrl+Space shows them"><input type="checkbox" name="suggest" />Suggestions while typing</label>
    <span class="helper-space"></span>
    <button type="button" data-close="">Close</button>
    <button type="button" class="primary" data-close="insert" data-hint="Write it into the code" data-hint-key="Enter">Insert</button>
  </footer>`;

const drawItem = ({ name, kind, entries }, index) => {
  const [{ self, ret }] = entries, owners = new Set(entries.map((entry) => entry.self)), isOld = entries.every(({ deprecated }) => deprecated);
  const owner = owners.size > 1 ? "" : self && `${self}:`;
  return `
    <div id="helperItem${index}" class="helper-item" role="option" aria-selected="false" data-kind="${kind}" data-is-old="${isOld}" data-is-here="${entries.some(({ isHere }) => isHere)}">
      <span><i>${owner}</i>${escapeHtml(name)}</span>${entries.length > 1 ? `<em>${entries.length}</em>` : ""}<small>${ret}</small>
    </div>`;
};

function drawEntry(entry, index) {
  const { kind, ret, value, text, deprecated, cost, isHere } = entry;
  const notes = [kind === "function" && `Cost ${cost}`, kind === "constant" && value && `Is ${value}`, !isHere && "Only in the game"].filter(Boolean);
  return `
    <section class="helper-entry" data-kind="${kind}">
      <div>
        <code>${escapeHtml(formatEntry(entry))}${ret ? ` <i>\u2192 ${escapeHtml(ret)}</i>` : ""}</code>
        <button type="button" class="ghost" data-copy="${index}" data-hint="Copy" aria-label="Copy">${drawIcon("copy")}</button>
      </div>
      ${deprecated ? `<p class="helper-old">${escapeHtml(deprecated)}</p>` : ""}
      ${text ? `<p>${escapeHtml(text)}</p>` : ""}
      ${notes.length ? `<small>${escapeHtml(notes.join(" \u00b7 "))}</small>` : ""}
    </section>`;
}

/**
 * @param {object} [options]
 * @param {boolean} [options.isForGame] show what only the game has until the user changes it
 * @param {boolean} [options.hasCompletion] false: no switch for the suggestions, as the editor has none
 */
export function createE2Helper({ isForGame = false, hasCompletion = true } = {}) {
  // Suggestions while the user types, and what only the game has
  const settings = new SavedSettings({ storageKey: STORAGE_KEY, defaults: { suggest: true, game: isForGame } });
  let ui = null, reference = null;
  let group = ALL;
  let shown = []; // items of the list
  let selected = 0;

  function build() {
    const dialog = createDialog("window helper-modal", "E2 Helper", TEMPLATE), find = (selector) => dialog.querySelector(selector);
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
    ui.infoEl.innerHTML = `<h3 data-kind="${item.kind}">${escapeHtml(item.name)}<small>${item.group}</small></h3>${item.entries.map(drawEntry).join("")}`;
    ui.infoEl.scrollTop = 0;
  }

  function search() {
    const found = searchReference(reference, {
      query: ui.query.value.trim(), type: ui.type.value, ret: ui.ret.value, isForGame: settings.get("game")
    });
    const counts = new Map([[ALL, found.length]]);
    for (const item of found) counts.set(item.group, (counts.get(item.group) ?? 0) + 1);
    if (!counts.get(group)) group = ALL;
    ui.groupsEl.innerHTML = [ALL, ...GROUP_NAMES].filter((name) => counts.get(name)).map((name) => (
      `<button type="button" data-group="${name}" aria-pressed="${name === group}"><span>${name}</span><small>${counts.get(name)}</small></button>`
    )).join("");
    shown = group === ALL ? found : found.filter((item) => item.group === group);
    ui.listEl.innerHTML = shown.map(drawItem).join("") || "<p>Nothing found</p>";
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
    ui.noteEl.textContent = "Functions, events and constants of Expression 2, with descriptions from Wiremod";
  }

  /** Writes what was found into the code, instead of the beginning of its name. */
  function insert(editor, { name, kind, entries }) {
    editor?.insertName(name, (rest) => getInsertion({ kind, name, entries, params: kind === "event" ? formatEntry(entries[0]).slice(name.length) : "" }, rest));
  }

  return {
    /** For createCompletion(): the switch in the window turns the suggestions off */
    completion: { isForGame, isOn: () => settings.get("suggest") },

    /**
     * Shows the window, with what is known of the word at the cursor, and writes into the editor what the user takes.
     * @param {import("../field/code_editor.js").CodeEditor|null} [editor]
     * @throws {Error} the descriptions cannot be loaded
     */
    async open(editor = null) {
      if (document.querySelector(".helper-modal[open]")) return;
      const word = editor?.getWord().trim() ?? "";
      if (!reference) {
        reference = await loadE2Reference();
        build();
        showReference();
      }
      ui.query.value = /^\w{2,}$/.test(word) ? word : "";
      ui.type.value = "";
      ui.ret.value = "";
      group = ALL;
      search();
      if (!shown.length) {
        ui.query.value = ""; // a variable, for example
        search();
      }
      const closed = openDialog(ui.dialog);
      if (!isTouchScreen()) ui.query.select();
      select(0);
      if (await closed === "insert" && shown.length) insert(editor, shown[selected]);
    }
  };
}
