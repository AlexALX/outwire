// js/ui/editor_page.js
// The editor page: the code with its tabs and one chip, which runs without a circuit, and all that it prints. The chip runs the tab
// that was shown when the user has started it, and goes on while they look at others. The address says for which language the page is, see
// passed_code.js: its files, tabs and chip are only of this one.

import { createCoreRegistry } from "../expression2/core/init.js";
import { canRunLua } from "../glua/lua_addon.js";
import { attachAbout } from "./common/about_modal.js";
import { ConsoleLog } from "./common/console_log.js";
import { attachConVarConsole } from "./common/convar_console.js";
import { attachHints } from "./common/hints.js";
import { CHIP_MODE, E2Mode } from "./common/e2_mode.js";
import { escapeHtml } from "./common/escape_html.js";
import { CodeFiles, getFileTitle, getShortName, isSameFile, sanitizeChipName, suggestPath } from "./editor/files/code_files.js";
import { createCompareModal } from "./editor/compare/compare_modal.js";
import { askForPath, askToSaveIncludes, removeFile } from "./editor/files/file_questions.js";
import { createExportDupeModal } from "./editor/files/export_dupe_modal.js";
import { createExportFilesModal } from "./editor/files/export_files_modal.js";
import { describeState } from "./editor/files/file_list.js";
import { createFileImport } from "./editor/files/import_files.js";
import { KeptDupe } from "./editor/files/kept_dupe.js";
import { STARFALL_LANGUAGE } from "./editor/languages/starfall_language.js";
import { LuaFiles, loadLua } from "./lua/lua_files.js";
import { StarfallScripts } from "./lua/starfall_scripts.js";
import { attachMasterVolumeControl } from "./common/master_volume_control.js";
import { attachPlayerInputBar, attachPlayerInputButton } from "./common/player_input_bar.js";
import { attachScreenKeyboard } from "./common/screen_keyboard.js";
import { createCodeStore } from "../platform/code_store.js";
import { createDupeStore } from "../platform/dupe_store.js";
import { createBrowserFiles, openUserFiles } from "../platform/files.js";
import { sendHttpRequest, withFailureReport } from "../platform/http.js";
import { PlayerInputController } from "../platform/keyboard.js";
import { createBrowserSound } from "../platform/sound.js";
import { copyText } from "./common/dialog.js";
import { isTouchScreen } from "./common/keyboard_shortcuts.js";
import { readEditorPage, takePassedCode } from "./common/passed_code.js";
import { readTestLink } from "./common/test_link.js";
import { createWebRequestModal } from "./common/web_request_modal.js";
import { createUserFilesModal } from "./common/user_files_modal.js";
import { UnsavedChanges } from "./common/unsaved_changes.js";
import { greetVisitor } from "./common/welcome_modal.js";
import { createChatPanel, registerChatConsoleCommands } from "./common/chat_panel.js";
import { readIncludeFiles, watchIncludes } from "./editor/expression2/include_files.js";
import { createTabView } from "./editor/tabs/tab_view.js";
import { createUpdatesModal } from "./editor/files/updates_modal.js";
import { createWarningLines } from "./common/warning_lines.js";
import { createE2Runner, safeStringify } from "./editor/page/e2_runner.js";
import { createPageFrame } from "./editor/page/page_frame.js";
import { showStarfallPage } from "./editor/page/starfall_page.js";
import { createSwitchedRunner } from "./editor/page/switched_runner.js";

// For tests: editor.html?nowasm is a browser without WebAssembly
if (new URLSearchParams(location.search).has("nowasm")) globalThis.WebAssembly = undefined;

document.getElementById("load-note").remove();
document.querySelector(".page").classList.remove("is-loading"); // the browser draws it after this script
const isStarfall = readEditorPage(location.search) === "starfall";
if (isStarfall) showStarfallPage();
attachHints();
attachAbout(isStarfall ? "starfall" : "editor");
greetVisitor();

const TABS_KEY = isStarfall ? "e2editor.starfallTabs" : "e2editor.tabs"; // in localStorage

/** What the button beside the path of a changed file says. */
const STATE_TEXTS = { changed: "Changed by you", outdated: "Newer original" };

const find = (id) => document.getElementById(id);
const starfallScripts = new StarfallScripts();
const codeFiles = isStarfall
  ? new CodeFiles({ store: createCodeStore("e2js.starfall"), language: STARFALL_LANGUAGE, site: starfallScripts.site })
  : new CodeFiles({ store: createCodeStore() });
const { language } = codeFiles;
const keptDupe = new KeptDupe(isStarfall ? createDupeStore("starfall") : createDupeStore());
const webRequestModal = createWebRequestModal({
  getChipName: () => runner.chipName || "The chip"
});
const userFiles = openUserFiles();
const sound = createBrowserSound({ userFiles });
const sendChipRequest = withFailureReport(sendHttpRequest, (text) => showErrorText(text));
const e2Files = createBrowserFiles(userFiles);
const registry = createCoreRegistry({
  sound,
  files: e2Files,
  http: sendChipRequest,
  getScreenSize: () => [window.innerWidth, window.innerHeight],
  // Without its code: an answer stays while the user works on the code of one tab, see runCurrent()
  confirmHttpRequest: ({ url, chipId }) => webRequestModal.confirm({ url, chipId })
});
attachMasterVolumeControl({ slider: find("masterVolumeSlider"), convars: registry.world.convars });

// The original E2 is only there after "npm run fetch-wire", and only used if the user wants it
const wiremodFiles = new LuaFiles("external/wiremod/", "Wiremod");
const e2Mode = isStarfall ? null : new E2Mode({ kind: CHIP_MODE, canRun: canRunLua(), setOriginal: restartChip });

/** What runs the codes of the language. @type {import("./editor/page/e2_runner.js").CodeRunner} */
const runner = isStarfall ? await createStarfall() : createE2();

function createE2() {
  const common = {
    registry,
    loadInclude,
    includeCache: codeFiles.includeCache,
    onError: (text) => {
      showError(text);
      queueMicrotask(updateStatus); // it still counts as running until its execution ends
    }
  };
  const isShown = (name) => frame.output.isShown(name);
  const own = createE2Runner({ ...common, getView: (name) => find(`${name}View`), isShown, onPrinted: renderConsole });
  /** What only the original code needs is not loaded without it. */
  const loadOriginal = async () => {
    const [{ Wiremod }, { createOriginalRunner }] = await Promise.all([import("../wiremod/wiremod.js"), import("./editor/page/original_runner.js")]);
    const wiremod = new Wiremod({
      world: registry.world,
      loadLua,
      loadScripts: () => wiremodFiles.loadScripts(),
      e2Files,
      sound,
      http: async (url, options) => {
        if (!await webRequestModal.confirm({ url, chipId: own.requestId })) throw new Error("Not allowed by the user");
        return sendChipRequest(url, options);
      },
      onPrint: (line) => appendConsoleLine(escapeHtml(line)),
      onError: showErrorText
    });
    return createOriginalRunner({
      ...common, wiremod, isVarsShown: () => isShown("vars"), showVars: (vars) => own.outputs.vars.show(safeStringify(vars))
    });
  };
  return createSwitchedRunner({ own, isOriginal: () => e2Mode.isOriginal, loadOriginal });
}

/** What only Starfall needs is not loaded for E2. */
async function createStarfall() {
  const [{ createPageStarfall }, { createStarfallRunner }] = await Promise.all([import("./lua/page_starfall.js"), import("./editor/page/starfall_runner.js")]);
  const requestId = "starfall";
  const askFor = async (url) => {
    if (!await webRequestModal.confirm({ url, chipId: requestId })) throw new Error("Not allowed by the user");
  };
  const starfall = createPageStarfall({
    world: registry.world,
    scripts: starfallScripts,
    userFiles,
    sound,
    http: async (url, options) => {
      await askFor(url);
      return sendChipRequest(url, options);
    },
    onPrint: (line) => appendConsoleLine(escapeHtml(line)),
    onError: showErrorText
  });
  return createStarfallRunner({
    registry,
    starfall,
    requestId,
    readFile: async (path) => {
      const tab = tabs.find(path);
      return tab?.isDirty ? tab.code : codeFiles.read(path);
    },
    listFiles: async () => {
      await codeFiles.loadList().catch(() => {}); // without it there are those of the user
      return codeFiles.list().map(({ path }) => path);
    },
    loadCode: async (url) => {
      await askFor(url);
      return new TextDecoder().decode(await sendHttpRequest(url));
    },
    onError: (text) => showError(text, { isPrinted: true })
  });
}

const cursorEl = find("cursorPos");
const hasUnsaved = () => tabs.list.some(({ isDirty }) => isDirty);
const unsaved = new UnsavedChanges(window, () => hasUnsaved() && !tabs.write()); // tabs come back with their changes, if there is room for them
const { helper, names } = runner;
const checkIncludes = watchIncludes(() => tabs.active.code, () => tabs.active && refreshIncludes());
const tabView = createTabView({
  onSaved: (path, before) => keptDupe.follow(path, before),
  el: find("codeEditor"),
  menuParent: document.body,
  files: codeFiles,
  names,
  completion: helper.completion,
  storageKey: TABS_KEY,
  isShownAtOnce: true,
  onInput: () => {
    updateHeader();
    checkIncludes();
  },
  onCursor: (line, column) => {
    cursorEl.textContent = `Ln ${line}, Col ${column}`;
  },
  onOpenInclude: (path) => {
    const places = language.getCandidates(path, tabs.active.path);
    openFile(places.find((place) => codeFiles.find(place)) ?? places.at(-1));
  },
  onChange: (isOther) => {
    if (isOther) refreshIncludes();
    updateHeader();
    updateStatus();
  },
  onError: showProblemText
});
const { tabs } = tabView;
document.querySelector(".editor-tabs").after(document.querySelector(".code-header"));
const consoleLog = new ConsoleLog(find("consoleLogOutput"));
attachConVarConsole({
  form: find("consoleCommandForm"),
  input: find("consoleCommandInput"),
  log: consoleLog,
  convars: registry.world.convars
});
const chatPanel = createChatPanel({
  container: find("chatView"),
  chat: registry.world.chat,
  defaultPlayer: registry.world.localPlayer
});
registerChatConsoleCommands(registry.world.convars, chatPanel);

// What the buttons of the output copy and clear, by its tabs
const outputs = { console: consoleLog, chat: chatPanel, ...runner.outputs };
const getOutput = () => outputs[find("output").dataset.tab];

const playerInput = new PlayerInputController().configure({
  playerWorld: registry.world.players,
  player: registry.world.localPlayer
});

let syncVersion = 0;
let includesToken = 0;
/** What the button "Run" has started last. @type {{ tab: import("./editor/tabs/editor_tabs.js").EditorTab, code: string, entryFile: string,
 *   webFiles: Map<string, { url: string, code: string }> }|null} entryFile: how errors call it, webFiles: see RunOptions */
let started = null;
/** What the last run has given. error: "", or why it has stopped, compileTime: ms, null: there is none */
let result = { error: "", warnings: [], compileTime: null };

const compareModal = createCompareModal({
  files: codeFiles,
  names,
  getEditedCode: (path) => {
    const tab = tabs.find(path);
    return tab?.isDirty ? tab.code : null;
  },
  removeFile: removeSaved
});
const updatesModal = createUpdatesModal({ files: codeFiles, compareFile: compareModal.open, showNote });
const exportDupeModal = createExportDupeModal({ kept: keptDupe, files: codeFiles, tabs, names, checker: runner.checker, showNote, showError: showProblemText });
const exportModal = createExportFilesModal({
  files: codeFiles, tabs, showNote, showError: showProblemText, keptDupe, exportDupe: exportDupeModal.open
});
const fileImport = createFileImport({
  files: codeFiles, tabs, names, keptDupe, showNote, showError: showProblemText, openTab: (_note, open) => openTab(open) // the header says where it is from
});
const frame = createPageFrame({
  actions: {
    run: runCurrent,
    save: () => saveCurrent(),
    saveAs: () => saveCurrent({ isNew: true }),
    showHelper: () => helper.open(tabs.active?.editor).catch((err) => showProblemText(`The ${language.title} Helper cannot be loaded: ${err?.message || err}`)),
    openFile,
    removeFile: removeSaved,
    compareFile: compareModal.open,
    showUpdates: updatesModal.open,
    exportDupe: exportDupeModal.open
  },
  files: codeFiles,
  keptDupe,
  onShowOutput: showOutput,
  onShowProblem: showProblem,
  e2Mode,
  getProblemText: (what) => (what === "error" ? result.error : result.warnings.map(({ text }) => text).join("\n")),
  getStatus: () => ({
    runner,
    name: started && started.tab !== tabs.active ? getTabName(started.tab) : "",
    error: result.error,
    compileTime: result.compileTime,
    warnings: result.warnings.length
  })
});
chatPanel.onNews = () => frame.output.mark("chat"); // print() writes there and not into the console
consoleLog.onNews = () => frame.output.mark("console");
// Their icons are there now
attachPlayerInputButton(find("playerInputBtn"), playerInput);
attachPlayerInputBar({ controller: playerInput });
attachScreenKeyboard({ controller: playerInput, page: document.querySelector(".page") });

/** A tab of the output can be seen now. The first call comes while the page is made. */
function showOutput(tab) {
  if (tab === "console") consoleLog.showEnd();
  if (tab === "chat") chatPanel.render();
  if (tab in runner.outputs) queueMicrotask(() => runner.updateOutputs());
}

/**
 * Goes to the line of an error, also in an included file, or of a warning.
 * @param {{ file: string, line: number, column: number }|null} place
 * @param {typeof started} [start] of which code it is
 * @param {{ isWarning?: boolean }} [options]
 * @returns {Promise<boolean>} false: there is no such place
 */
async function goToPlace(place, start = started, options) {
  if (!place || !start) return false;
  const { tab } = start, isOwn = !place.file || place.file === start.entryFile;
  const path = isOwn ? tab.path : place.file, web = isOwn ? null : start.webFiles.get(place.file);
  const isOpened = isOwn && tabs.list.includes(tab);
  if (!isOpened && !path) return false; // the tab was closed, and its code was in no file
  const open = () => {
    if (isOpened) return tabs.activate(tab);
    return web ? tabs.openCode({ title: path, note: `From ${web.url}`, code: web.code }) : tabs.openFile(path);
  };
  if (!await openTab(open)) return true;
  tabs.active.editor.goTo(place.line, place.column, options);
  return true;
}

/** Where the last error is, or the console with it or with the warnings of the last run. */
async function showProblem(what) {
  if (what === "error" && await goToPlace(runner.findErrorPlace(result.error))) return;
  frame.output.show("console");
  if (what !== "warnings") return;
  const list = [...consoleLog.el.querySelectorAll("details.status-warn")].at(-1);
  if (!list) return;
  list.open = true;
  list.scrollIntoView({ block: "nearest" });
}

function formatCssColor(color) {
  if (!Array.isArray(color) || color.length < 3) return null;
  const clamp = (n) => {
    const v = Number(n);
    if (!Number.isFinite(v)) return null;
    return Math.max(0, Math.min(255, Math.round(v)));
  };
  const r = clamp(color[0]);
  const g = clamp(color[1]);
  const b = clamp(color[2]);
  if (r === null || g === null || b === null) return null;
  return `rgb(${r}, ${g}, ${b})`;
}

function renderColorEntry(entry) {
  if (typeof entry === "string") return escapeHtml(entry);
  const segments = Array.isArray(entry?.segments) ? entry.segments : [];
  if (segments.length === 0) return escapeHtml(String(entry?.text ?? ""));
  return segments
    .map((seg) => {
      const text = escapeHtml(String(seg?.text ?? ""));
      const cssColor = formatCssColor(seg?.color);
      return cssColor ? `<span style="color:${cssColor}">${text}</span>` : text;
    })
    .join("");
}

function appendConsoleLine(html, isQuiet = false) {
  return consoleLog.add({ className: "convar-console-line", html, isQuiet });
}

/** Adds what the chip has printed since the last time. */
function renderConsole(chip) {
  for (const entry of consoleLog.takePrinted(chip)) appendConsoleLine(renderColorEntry(entry));
}

function showErrorText(text) {
  appendConsoleLine(`<span class="log-err">${escapeHtml(text)}</span>`);
}

/** The chip has stopped with an error, or has not even started. @param {{ isPrinted?: boolean }} [options] the console has it already */
function showError(text, { isPrinted = false } = {}) {
  result.error = text;
  if (!isPrinted) showErrorText(text);
  updateStatus();
}

/** The same where the user sees it: what they have done with a file has not worked. */
function showProblemText(err) {
  frame.output.show("console");
  showErrorText(String(err?.message || err));
}

/** What the user has just done, so it is no news. */
function showNote(text) {
  appendConsoleLine(`<span class="log-meta">${escapeHtml(text)}</span>`, true);
}

/** Only their number at first: scripts for the game can have hundreds of them. A click on one goes to its line. */
function showWarnings(warnings) {
  if (warnings.length === 0) return;
  const start = started; // another code can run when one of them is clicked
  const line = appendConsoleLine(`<details class="status-warn"><summary>${warnings.length} warning(s)</summary></details>`);
  line.firstElementChild.append(...createWarningLines(warnings, (place) => goToPlace(place, start, { isWarning: true })));
}

/** What a tab is called in the list of tabs. */
const getTabName = (tab) => (tab.path ? getShortName(tab.path, tabs.list.map(({ path }) => path).filter(Boolean)) : tab.title);
/** The name of the chip that a tab has. */
const getChipName = (tab) => language.getName(tab.code ?? "") || getFileTitle(tab.path || tab.title.replace(/ \((AdvDupe2|zip)\)$/, ""));

/** What is said about the source of the code, beside its name. */
function describeSource({ path, note }) {
  if (!path) return note;
  return codeFiles.find(path)?.state === "own" ? `${path} \u00b7 ${describeState("own")}` : path;
}

/** Shows the name of the chip and where it is from, and what the button "Run" would do. */
function updateHeader() {
  if (hasUnsaved()) unsaved.mark();
  else unsaved.clear();
  const { active } = tabs;
  if (!active) return;
  const name = getChipName(active), state = codeFiles.find(active.path)?.state, stateBtn = find("chipState");
  find("chipName").textContent = name;
  find("chipSource").textContent = describeSource(active);
  stateBtn.hidden = !(state in STATE_TEXTS);
  if (!stateBtn.hidden) {
    stateBtn.textContent = STATE_TEXTS[state];
    stateBtn.dataset.state = state;
    stateBtn.dataset.hint = `${describeState(state)}. Click to compare`;
  }
  document.title = `${active.isDirty ? "* " : ""}${name} - ${language.title} Editor`;
  frame.library.setCurrent(active.path);
  updateRunButton();
}

/** The button says when the code is not the one that runs any more. */
function updateRunButton() {
  const { active } = tabs, isOther = started !== null && started.tab !== active, button = find("runBtn");
  const isChanged = started !== null && (isOther || active.code !== started.code);
  button.classList.toggle("is-changed", isChanged);
  const hint = isOther ? `Compile the code of this tab and start it instead of ${getTabName(started.tab)}` : "The code has changed: compile and start it again";
  button.dataset.hint = isChanged ? hint : "Compile the code and start it";
}

function updateStatus() {
  frame.status.update();
  const isRunning = runner.isRunning || runner.isStarting;
  find("stopBtn").disabled = !isRunning;
  const running = isRunning ? started.tab : null;
  tabView.setMain(running ?? "");
  frame.library.setMain(codeFiles.find(running?.path ?? "")?.path ?? "");
}

/** Files that were read once stay there until they change. */
async function loadInclude(path) {
  const key = language.normalizePath(path), { includeCache } = codeFiles;
  if (!includeCache.has(key)) includeCache.set(key, await codeFiles.readInclude(key));
  return includeCache.get(key);
}

/** The highlighter of E2 needs the files that the shown code includes, also if it does not run. */
async function refreshIncludes() {
  if (isStarfall) return;
  const token = ++includesToken, tab = tabs.active;
  const includes = await readIncludeFiles(tab.code, loadInclude);
  if (token === includesToken) tab.setIncludes(includes);
}

/** A chip can read the files that it includes, so changes of them in other tabs have to be saved. @returns {Promise<boolean>} can it run? */
async function saveIncludes(tab) {
  if (!runner.readsSavedFiles) return true;
  const unsaved = tabs.list.filter((other) => other !== tab && other.path && other.isDirty);
  if (unsaved.length === 0) return true;
  const includes = [...(await readIncludeFiles(tab.code, loadInclude)).keys()].map(language.normalizePath);
  const used = unsaved.filter(({ path }) => includes.some((include) => isSameFile(include, path)));
  if (used.length === 0) return true;
  if (!await askToSaveIncludes(used.map(({ path }) => path), "Run")) return false;
  for (const other of used) {
    if (!await saveTab(other, other.path)) return false;
  }
  return true;
}

function runCurrent() {
  return runTab(tabs.active);
}

/** The user has changed what runs the chip: what was started runs again, also if it has stopped with an error. */
async function restartChip() {
  const tab = runner.isRunning || runner.isStarting || result.error ? started?.tab : null;
  syncVersion += 1; // what is being started
  runner.reset();
  if (tab && tabs.list.includes(tab)) await runTab(tab);
  else updateStatus();
}

async function runTab(tab) {
  if (!tab || !await saveIncludes(tab)) return;
  const runId = ++syncVersion, { code } = tab;
  if (started?.tab !== tab) webRequestModal.forget(runner.requestId);
  started = { tab, code, entryFile: tab.path || `${sanitizeChipName(getChipName(tab))}.txt`, webFiles: new Map() };
  updateRunButton();
  result = { error: "", warnings: [], compileTime: null };

  const start = started, startMs = performance.now(), isOld = () => runId !== syncVersion;
  const running = runner.run(code, {
    entryFile: started.entryFile,
    isOld,
    onIncludes: (includes) => tab.setIncludes(includes),
    onWebFiles: (files) => (start.webFiles = files),
    onCompiled: ({ warnings, compileTime }) => {
      Object.assign(result, { warnings, compileTime });
      showWarnings(warnings);
    }
  });
  updateStatus(); // a start can take a while
  try {
    await running;
    if (isOld()) return;
    showNote(`Done in ${(performance.now() - startMs).toFixed(2)} ms`);
  } catch (err) {
    if (isOld()) return;
    showError(err.message, err);
  }
  updateStatus();
}

/** Shows something in a tab. It only runs with "Run": what the user looks at can be a part of what runs. @param {() => Promise<boolean>} open */
async function openTab(open) {
  try {
    if (!await open()) return false;
  } catch (err) {
    showProblemText(err);
    return false;
  }
  if (!isTouchScreen()) tabs.active.editor.textarea.focus();
  return true;
}

function openFile(path) {
  return openTab(() => tabs.openFile(path));
}

/** @param {string} path of an E2 test, see test_link.js */
async function openTest(path) {
  const res = await fetch(`./${path}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Failed to load ${path}: ${res.status}`);
  return tabs.openCode({ title: path.split("/").pop(), note: path, code: await res.text() });
}

/** Saves the code of a tab as this file in the browser. @returns {Promise<boolean>} is it done? */
async function saveTab(tab, path) {
  try {
    await tabs.save(tab, path);
  } catch (err) {
    showProblemText(`"${path}" is not saved: ${err?.message || err}`);
    return false;
  }
  showNote(`Saved "${path}" in this browser`);
  return true;
}

/** Saves the code that is shown: a file under its path, anything else where the user wants to have it. */
async function saveCurrent({ isNew = false } = {}) {
  const tab = tabs.active;
  if (!tab) return;
  const path = tab.path && !isNew ? tab.path : await askForPath(codeFiles, tab.path || tab.origin || suggestPath(getChipName(tab)));
  if (path) await saveTab(tab, path);
}

async function removeSaved(path) {
  try {
    const done = await removeFile(codeFiles, path);
    if (done) showNote(done);
  } catch (err) {
    showErrorText(String(err?.message || err));
  }
}

codeFiles.subscribe(updateHeader); // the file can be a changed one now

/** What the page shows at first: what another page has asked for, or the tab of the last time. */
async function openFirst() {
  const test = isStarfall ? "" : readTestLink(location.hash), passed = takePassedCode(language.folder);
  if (test) {
    history.replaceState(null, "", location.pathname); // the next time the page only has its tab
    return openTest(test);
  }
  if (!passed) return tabs.activateLast();
  const { code, chipName: title, path, isDirty } = passed;
  if (!path) return tabs.openCode({ title, code, isDirty });
  if (!isDirty) return tabs.openFile(path);
  return tabs.openChanged({ path, code }).catch(() => tabs.openCode({ title, code, isDirty })); // nobody else has this code
}

async function start() {
  const opening = openFirst().catch(showProblemText); // at once if it can: the page is empty until then
  const listing = codeFiles.loadList().catch(showProblemText);
  await opening;
  if (!tabs.active) await tabs.activateLast().catch(showProblemText); // what was asked for is not there
  if (!tabs.active) {
    await listing;
    const list = codeFiles.list(), first = list.find(({ path }) => !path.includes("/")) ?? list[0];
    if (first && tabs.isFirstTime) await tabs.openFile(first.path).catch(showProblemText);
    if (!tabs.active) await tabs.openNew();
  }
  if (started === null && !tabs.active.isNew) await runCurrent(); // the user can be faster
}

const importFileEl = find("importFile");
importFileEl.addEventListener("change", () => {
  const file = importFileEl.files?.[0];
  if (file) fileImport.open(file);
});

find("runBtn").onclick = runCurrent;
find("stopBtn").onclick = () => {
  syncVersion += 1; // also what is being loaded
  runner.stop();
  updateStatus();
};
find("saveBtn").onclick = () => saveCurrent();
find("saveAsBtn").onclick = () => saveCurrent({ isNew: true });
find("chipState").onclick = () => compareModal.open(tabs.active.path);
find("exportBtn").onclick = () => exportModal.open();
find("userFilesBtn").onclick = createUserFilesModal(
  userFiles,
  () => (isStarfall ? ["starfall", "sounds"] : ["files", "sounds"]),
  () => (languageLink.hidden ? [] : ["files", "starfall"]) // the other list is on the page of the other language
).open;
find("importBtn").onclick = () => {
  importFileEl.value = "";
  importFileEl.click();
};
find("clearBtn").onclick = () => getOutput().clear();
find("copyOutputBtn").onclick = (e) => copyText(getOutput().text, e.currentTarget);

window.addEventListener("pagehide", () => {
  registry.world.clock.stop();
});

window.addEventListener("pageshow", () => {
  registry.world.clock.start();
});

const languageLink = find("languageLink");
/** Without the files of StarfallEx there is only E2. */
starfallScripts.isThere().then((isThere) => {
  languageLink.hidden = !isThere && !isStarfall;
  frame.updateToolbar();
});

if (e2Mode) wiremodFiles.isThere().then((isThere) => e2Mode.setThere(isThere));
registry.world.clock.start();
start();
