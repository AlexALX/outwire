// js/ui/editor/tabs/tab_view.js
// The opened files above the code, and a text field for each of them: so every tab keeps its undo, its cursor and its place.

import { askConfirm } from "../../common/ask_modal.js";
import { drawIcon } from "../../common/icons.js";
import { isTouchScreen } from "../../common/keyboard_shortcuts.js";
import { Popup } from "../../common/popup.js";
import { createCompletion } from "../assist/auto_completion.js";
import { CodeEditor } from "../field/code_editor.js";
import { getShortName, isSameFile } from "../files/code_files.js";
import { EditorTabs } from "./editor_tabs.js";
import { attachTabScroll } from "./tab_scroll.js";
import { escapeHtml } from "../../common/escape_html.js";

const TEMPLATE = `
  <div class="editor-tabs">
    <div class="editor-tab-list" role="tablist" aria-label="Opened files"></div>
    <div class="editor-tab-more" hidden>
      <button type="button" data-scroll="-1" data-hint="Tabs before these" aria-label="Tabs before these">${drawIcon("left")}</button>
      <button type="button" data-scroll="1" data-hint="Tabs after these" aria-label="Tabs after these">${drawIcon("right")}</button>
      <button type="button" data-action="list" data-hint="All opened tabs" aria-label="All opened tabs" aria-haspopup="menu">${drawIcon("down")}</button>
    </div>
    <button type="button" class="editor-tab-new" data-hint="New code" aria-label="New code">${drawIcon("plus")}</button>
  </div>
  <div class="editor-tab-codes"></div>`;

const MENU = `
  <button type="button" role="menuitem" data-action="close">Close</button>
  <button type="button" role="menuitem" data-action="others">Close Others</button>
  <button type="button" role="menuitem" data-action="all">Close All</button>
  <button type="button" role="menuitem" data-action="copy">Copy Path</button>`;

/** Is it all right to lose changes of these tabs? @param {import("./editor_tabs.js").EditorTab[]} tabs */
async function canClose(tabs) {
  const names = tabs.filter((tab) => tab.isDirty && tab.code.trim()).map((tab) => `"${tab.path || tab.title}"`);
  return names.length === 0 || askConfirm({
    title: "Close without Saving?", text: `Changes in ${names.join(", ")} are not saved.`, apply: "Close", icon: "file", isDanger: true
  });
}

/**
 * @param {object} options
 * @param {HTMLElement} options.el an empty element, it gets the tabs and the code below them
 * @param {HTMLElement} options.menuParent what the menu of a tab is in: outside of an open dialog nothing can be clicked
 * @param {import("../files/code_files.js").CodeFiles} options.files
 * @param {object} options.names see CodeEditor
 * @param {object|null} options.completion see createCompletion(), null: there are no suggestions
 * @param {string} options.storageKey
 * @param {boolean} [options.isShownAtOnce] see EditorTabs
 * @param {() => void} options.onInput the user has changed the code that is shown
 * @param {(line: number, column: number) => void} options.onCursor
 * @param {(path: string) => void} options.onOpenInclude see CodeEditor
 * @param {(isOther: boolean) => void} options.onChange see EditorTabs
 * @param {(path: string, before: object) => void} options.onSaved see EditorTabs
 * @param {(err: Error) => void} options.onError a tab cannot be shown, or not be remembered
 */
export function createTabView({ el, menuParent, files, names, completion, storageKey, isShownAtOnce, onInput, onCursor, onOpenInclude, onChange, onSaved, onError }) {
  el.classList.add("editor-tab-view");
  el.innerHTML = TEMPLATE;
  if (files.language.theme) el.classList.add(files.language.theme); // for the background of the opened tab too
  const listEl = el.querySelector(".editor-tab-list"), codesEl = el.querySelector(".editor-tab-codes");
  const menu = new Popup("node-menu");
  menu.el.setAttribute("role", "menu");
  menu.el.innerHTML = MENU;
  const listBtn = el.querySelector("[data-action=list]"), listMenu = new Popup("node-menu tab-menu", listBtn);
  listMenu.el.setAttribute("role", "menu");
  menuParent.append(menu.el, listMenu.el);
  const scroll = attachTabScroll({
    bar: el.querySelector(".editor-tabs"), list: listEl, buttons: el.querySelector(".editor-tab-more"), newButton: el.querySelector(".editor-tab-new")
  });
  let main = ""; // what the chip runs: path of a file, or a tab
  let menuTab = null;
  let shownHtml = "";
  let wasDirty = false;

  const tabs = new EditorTabs({
    files,
    storageKey,
    isShownAtOnce,
    onSaved,
    onError,
    createEditor: (tab) => {
      const editorEl = document.createElement("div");
      codesEl.append(editorEl);
      return new CodeEditor(editorEl, {
        code: tab.code,
        names,
        language: files.language,
        completion: completion && createCompletion({ ...completion, getFiles: () => ({ list: files.list(), path: tab.path }) }),
        onOpenInclude,
        onInput: () => {
          tab.isNew = false;
          tabs.planWrite();
          if (tab.isDirty !== wasDirty) draw();
          onInput();
        },
        onCursor: (line, column) => {
          if (tab === tabs.active) onCursor(line, column);
        }
      });
    },
    onChange: (isOther) => {
      for (const { editor } of tabs.list) editor?.element.classList.toggle("is-shown", editor === tabs.active?.editor);
      draw();
      if (isOther) {
        scroll.showActive();
        tabs.active.editor.restoreView();
      }
      onChange(isOther);
    }
  });
  window.addEventListener("pagehide", () => tabs.write());

  const getPaths = () => tabs.list.map(({ path }) => path).filter(Boolean);
  const getName = (tab, paths) => (tab.path ? getShortName(tab.path, paths) : tab.title);

  function drawTab(tab, index, paths) {
    const isActive = tab === tabs.active, name = escapeHtml(getName(tab, paths));
    const isMain = tab === main || (typeof main === "string" && main !== "" && tab.path !== "" && isSameFile(main, tab.path));
    const className = ["editor-tab", isActive && "is-active", isMain && "is-main"].filter(Boolean).join(" ");
    const note = tab.path || tab.note || (tab.origin ? `${tab.origin}, as the chip has it` : "This code is from no file");
    return `
      <div class="${className}" role="presentation" data-index="${index}" data-hint="${escapeHtml(note)}${tab.isDirty ? ". Not saved" : ""}">
        <button type="button" role="tab" aria-selected="${isActive}" tabindex="${isActive ? 0 : -1}">
          ${isMain ? drawIcon("chip") : ""}<span>${name}</span>${tab.isDirty ? '<i class="unsaved-dot"></i>' : ""}
        </button>
        <button type="button" class="editor-tab-close" tabindex="-1" aria-label="Close ${name}">${drawIcon("close")}</button>
      </div>`;
  }

  function draw() {
    const paths = getPaths();
    const html = tabs.list.map((tab, index) => drawTab(tab, index, paths)).join("");
    wasDirty = tabs.active?.isDirty ?? false;
    if (html === shownHtml) return;
    shownHtml = html;
    const { scrollLeft } = listEl, hadFocus = listEl.contains(document.activeElement);
    listEl.innerHTML = html;
    listEl.scrollLeft = scrollLeft;
    scroll.update();
    if (hadFocus) listEl.querySelector("[aria-selected=true]")?.focus();
  }

  /** The menu with all tabs, for more of them than there is room for. */
  function openListMenu() {
    const paths = getPaths();
    listMenu.el.innerHTML = tabs.list.map((tab, index) => `
      <button type="button" role="menuitemradio" aria-checked="${tab === tabs.active}" data-index="${index}">
        ${drawIcon("check")}<span>${escapeHtml(getName(tab, paths))}</span>${tab.isDirty ? '<i class="unsaved-dot"></i>' : ""}
      </button>`).join("");
    listMenu.openAtButton();
    const activeEl = listMenu.el.querySelector("[aria-checked=true]");
    activeEl?.scrollIntoView({ block: "nearest" });
    activeEl?.focus({ preventScroll: true });
  }

  const activate = (tab) => tabs.activate(tab).catch(onError);
  /** Not for a finger: the keyboard of the phone would come. */
  const focusCode = () => {
    if (!isTouchScreen()) tabs.active?.editor.textarea.focus();
  };
  const close = async (list) => {
    if (await canClose(list)) await tabs.close(list);
  };
  const getTab = ({ target }) => tabs.list[target.closest(".editor-tab")?.dataset.index];

  listEl.addEventListener("click", (e) => {
    const tab = getTab(e);
    if (!tab) return;
    if (e.target.closest(".editor-tab-close")) close([tab]);
    else activate(tab).then(focusCode);
  });
  listEl.addEventListener("mousedown", (e) => {
    if (e.button === 1) e.preventDefault(); // the browser would begin to scroll
  });
  listEl.addEventListener("auxclick", (e) => {
    if (e.button === 1 && getTab(e)) close([getTab(e)]);
  });
  listEl.addEventListener("keydown", (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key], { length } = tabs.list;
    if (step) activate(tabs.list[(tabs.list.indexOf(tabs.active) + step + length) % length]);
    else if (e.key === "Delete") close([tabs.active]);
    else return;
    e.preventDefault();
  });
  listEl.addEventListener("contextmenu", (e) => {
    menuTab = getTab(e) ?? null;
    if (!menuTab) return;
    e.preventDefault();
    menu.el.querySelector("[data-action=others]").disabled = tabs.list.length < 2;
    menu.el.querySelector("[data-action=copy]").disabled = !menuTab.path;
    menu.open({ x: e.clientX, y: e.clientY });
  });
  menu.el.addEventListener("click", (e) => {
    const action = e.target.closest("button")?.dataset.action;
    if (!action) return;
    menu.close();
    if (action === "close") close([menuTab]);
    if (action === "others") close(tabs.list.filter((tab) => tab !== menuTab)).then(() => activate(menuTab));
    if (action === "all") close([...tabs.list]);
    if (action === "copy") navigator.clipboard?.writeText(menuTab.path).catch(() => {}); // the hint of the tab has it too
  });
  listBtn.addEventListener("click", () => (listMenu.isOpen ? listMenu.close() : openListMenu()));
  listMenu.el.addEventListener("click", (e) => {
    const tab = tabs.list[e.target.closest("button")?.dataset.index];
    if (!tab) return;
    listMenu.close();
    activate(tab).then(focusCode);
  });
  listMenu.el.addEventListener("keydown", (e) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[e.key], items = [...listMenu.el.children];
    if (!step) return;
    e.preventDefault();
    items[(items.indexOf(document.activeElement) + step + items.length) % items.length].focus();
  });
  el.querySelector(".editor-tab-new").addEventListener("click", async () => {
    await tabs.addNew();
    focusCode();
  });

  return {
    tabs,
    /** Marks what a chip runs. @param {string|import("./editor_tabs.js").EditorTab} path of a file, or a tab, "": nothing */
    setMain(path) {
      if (path === main) return;
      main = path;
      draw();
    },
    closeMenu: () => {
      menu.close();
      listMenu.close();
    }
  };
}
