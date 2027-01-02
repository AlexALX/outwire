import { createCoreRegistry } from "../expression2/core/init.js";
import { attachAbout } from "./common/about_modal.js";
import { ConsoleLog } from "./common/console_log.js";
import { makeBlueprintLink, readBlueprintLink } from "./common/blueprint_link.js";
import { BusyWindow, waitForPaint } from "./common/busy_window.js";
import { attachConVarConsole } from "./common/convar_console.js";
import { attachHints } from "./common/hints.js";
import { getQuotas } from "../expression2/chip/quotas.js";
import { attachMasterVolumeControl } from "./common/master_volume_control.js";
import { attachPlayerInputBar, attachPlayerInputButton } from "./common/player_input_bar.js";
import { attachScreenKeyboard } from "./common/screen_keyboard.js";
import { createBlueprintStore } from "../platform/blueprint_store.js";
import { createCdStore } from "../platform/cd_store.js";
import { createCodeStore } from "../platform/code_store.js";
import { createDupeStore } from "../platform/dupe_store.js";
import { createBrowserFiles, openUserFiles } from "../platform/files.js";
import { sendHttpRequest, withFailureReport } from "../platform/http.js";
import { PlayerInputController } from "../platform/keyboard.js";
import { createBrowserSound } from "../platform/sound.js";
import { CodeFiles } from "./editor/files/code_files.js";
import { KeptDupe } from "./editor/files/kept_dupe.js";
import { STARFALL_LANGUAGE } from "./editor/languages/starfall_language.js";
import { ENTITY_CLASSES } from "../entities/index.js";
import { LuaEntity } from "../entities/lua_entity.js";
import { canRunLua } from "../glua/lua_addon.js";
import { Wiremod } from "../wiremod/wiremod.js";
import { CONTRAPTION_CLASSES } from "../contraptions/index.js";
import { findDhddUse, findUsbChip } from "../libs/alx_pc/hdd.js";
import { isCord } from "../libs/alx_pc/cables.js";
import { canSetConnector } from "../libs/alx_pc/connectors.js";
import { BOARD_SIZE, findFreePlace } from "../circuit/boards.js";
import { CircuitWorld } from "../circuit/circuit_world.js";
import { ReteWorldView } from "./nodes/rete_adapter.js";
import { getShortcutKey, isConsoleKey, isNodeCanvasTarget, shouldHandleNodeShortcuts } from "./common/keyboard_shortcuts.js";
import { createCodeModal } from "./nodes/windows/code_modal.js";
import { createE2Chips } from "./nodes/windows/e2_chips.js";
import { createStarfallChips } from "./nodes/windows/starfall_chips.js";
import { createPageStarfall } from "./lua/page_starfall.js";
import { StarfallScripts } from "./lua/starfall_scripts.js";
import { CIRCUIT_MODE, E2Mode } from "./common/e2_mode.js";
import { LuaFiles, loadLua } from "./lua/lua_files.js";
import { createRenderer, readPicture } from "./lua/lua_renderer.js";
import { drawWiremodScreens } from "./nodes/shown_canvases.js";
import { StarfallView } from "./nodes/starfall_view.js";
import { importBlueprint } from "../circuit/blueprint.js";
import { createBlueprintWindows } from "./nodes/blueprints/blueprint_windows.js";
import { SiteParts } from "./nodes/blueprints/site_parts.js";
import { createBoardPanel } from "./nodes/boards/board_panel.js";
import { drawKeyHelp } from "./nodes/key_help.js";
import { createBeamPanel } from "./nodes/beam_panel.js";
import { createButtonPanel } from "./nodes/button_panel.js";
import { arrangeCards } from "./nodes/canvas/arrange_cards.js";
import { createGamePanels } from "./nodes/game_panel.js";
import { CARD_VIEWS } from "./nodes/canvas/card_view.js";
import { KeyMove } from "./nodes/canvas/key_move.js";
import { Viewport } from "./nodes/canvas/viewport.js";
import { createCablePanel } from "./nodes/cables/cable_panel.js";
import { createConnectorPanel } from "./nodes/cables/connector_panel.js";
import { CircuitHistory } from "./nodes/circuit_history.js";
import { UnsavedChanges } from "./common/unsaved_changes.js";
import { createCdWindows } from "./nodes/cd/cd_windows.js";
import { createChatWindow } from "./nodes/windows/chat_window.js";
import { getDeviceShape } from "./nodes/windows/device_content.js";
import { createDeviceWindows } from "./nodes/windows/device_windows.js";
import { createScene } from "./nodes/scene/scene.js";
import { withoutScene } from "./nodes/scene/scene_layout.js";
import { createDhddModal } from "./nodes/memory/dhdd_modal.js";
import { createGateModal } from "./nodes/windows/gate_modal.js";
import { createMotdWindows } from "./nodes/windows/motd_windows.js";
import { createNodeColorField } from "./nodes/node_color_field.js";
import { describePart, describeSitePart, getChosenColor, getComponentKind, PART_PREFIX, SITE_PART_PREFIX } from "./nodes/component_kinds.js";
import { drawIcon, fillIcons } from "./common/icons.js";
import { guardLinks } from "./common/markup_view.js";
import { copyNodes, getCommonBox, moveCopy, toCopy } from "./nodes/node_clipboard.js";
import { createPageFrame } from "./nodes/page/page_frame.js";
import { showMessage } from "./common/ask_modal.js";
import { copyText } from "./common/dialog.js";
import { pickSaveTarget, saveBlob } from "./common/save_file.js";
import { createWebRequestModal } from "./common/web_request_modal.js";
import { createUserFilesModal } from "./common/user_files_modal.js";
import { greetVisitor } from "./common/welcome_modal.js";
import { createWrittenFileModal } from "./nodes/windows/written_file_modal.js";
import { createWrittenFiles } from "./nodes/windows/written_files.js";
import { NewsMarks } from "./common/news_marks.js";
import { createChatPanel, registerChatConsoleCommands } from "./common/chat_panel.js";
import { escapeHtml } from "./common/escape_html.js";
import { SPECIAL_OUTPUTS } from "../wire/wirelib.js";

// For tests: nodes.html?nowasm is a browser without WebAssembly
if (new URLSearchParams(location.search).has("nowasm")) globalThis.WebAssembly = undefined;

document.getElementById("load-note").remove();
document.querySelector(".page").classList.remove("is-loading"); // the browser draws it after this script
attachHints();
attachAbout("nodes");
const greeting = greetVisitor();
fillIcons(document.body);

const STARFALL_REQUEST = "starfall"; // Starfall does not say which of its chips sends a request
const E2_REQUEST = "e2"; // and neither does the original E2
const CHIP_NAMES = new Map([[STARFALL_REQUEST, "A Starfall chip"], [E2_REQUEST, "An E2 chip"]]);
const getChipName = (chipId) => (CHIP_NAMES.has(chipId) ? CHIP_NAMES.get(chipId) : getDisplayName(world.entities.get(chipId)) || "A chip");
const webRequestModal = createWebRequestModal({ getChipName });
const writtenFileModal = createWrittenFileModal({
  getChipName,
  saveFile: saveWrittenFile,
  asksForPlace: typeof window.showSaveFilePicker === "function"
});
const writtenFiles = createWrittenFiles({
  onReady: writtenFileModal.offer,
  isPaused: () => document.hidden
});
const userFiles = openUserFiles();
const browserSound = createBrowserSound({ userFiles });
const logError = (text) => consoleLog.add({ className: "nodes-console-line", html: `<span class="log-err">${escapeHtml(text)}</span>` });
const sendChipRequest = withFailureReport(sendHttpRequest, logError);
const e2Files = createBrowserFiles(userFiles);
const offerWrittenFile = (file) => writtenFiles.add({
  ...file,
  read: () => userFiles.readBytes(`e2files/${file.path}`),
  remove: () => userFiles.remove([`e2files/${file.path}`])
});
const getScreenSize = () => [window.innerWidth, window.innerHeight];
const registry = createCoreRegistry({
  sound: browserSound,
  files: e2Files,
  http: sendChipRequest,
  getScreenSize,
  onFileWritten: offerWrittenFile,
  confirmHttpRequest: webRequestModal.confirm
});
const { clock } = registry.world;
getQuotas(registry); // the console has their convars from the start
attachMasterVolumeControl({
  slider: document.getElementById("masterVolumeSlider"),
  convars: registry.world.convars
});

const chatPanelEl = document.getElementById("nodesChatPanel");
const consolePanelEl = document.getElementById("nodesConsolePanel");
const consoleLog = new ConsoleLog(document.getElementById("nodesConsoleLog"));
attachConVarConsole({
  form: document.getElementById("nodesConsoleCommandForm"),
  input: document.getElementById("nodesConsoleCommandInput"),
  log: consoleLog,
  convars: registry.world.convars
});

function formatConsoleColor(color) {
  if (!Array.isArray(color) || color.length < 3) return null;
  const channels = color.slice(0, 3).map((value) => {
    const channel = Number(value);
    return Number.isFinite(channel) ? Math.max(0, Math.min(255, Math.round(channel))) : null;
  });
  if (channels.some((channel) => channel === null)) return null;
  return `rgb(${channels.join(", ")})`;
}

function renderConsoleEntry(entry) {
  if (typeof entry === "string") return escapeHtml(entry);

  const segments = Array.isArray(entry?.segments) ? entry.segments : [];
  if (segments.length > 0) {
    return segments
      .map((segment) => {
        const text = escapeHtml(String(segment?.text ?? ""));
        const color = formatConsoleColor(segment?.color);
        return color ? `<span style="color:${color}">${text}</span>` : text;
      })
      .join("");
  }

  const text = escapeHtml(String(entry?.text ?? ""));
  const color = formatConsoleColor(entry?.color);
  return color ? `<span style="color:${color}">${text}</span>` : text;
}

const drawConsoleSource = (entity) => `<span class="nodes-console-source">[${escapeHtml(getDisplayName(entity))}]</span>`;

/** Adds what chips have printed since the last time. */
function renderNodesConsole() {
  for (const entity of world.entities.values()) {
    const context = entity.chip?.context;
    if (!context) continue;

    for (const entry of consoleLog.takePrinted(context)) {
      consoleLog.add({ className: "nodes-console-line", html: `${drawConsoleSource(entity)} ${renderConsoleEntry(entry)}` });
    }
  }
}

const chatPanel = createChatPanel({
  container: chatPanelEl,
  chat: registry.world.chat,
  defaultPlayer: registry.world.localPlayer,
  onAfterDispatch: () => {
    world.propagateWires();
    view.refreshReadouts();
    if (selectedEntity) renderInspector(selectedEntity);
    renderNodesConsole();
  }
});
registerChatConsoleCommands(registry.world.convars, chatPanel);

const showNewestLines = () => {
  chatPanel.render();
  consoleLog.showEnd();
};
const chatWindow = createChatWindow({
  el: document.getElementById("nodesChatDrawer"),
  header: document.querySelector(".output-header"),
  grip: document.getElementById("chatGrip"),
  onShow: showNewestLines
});
const toggleChatBtn = document.getElementById("toggleChatBtn");
toggleChatBtn.onclick = () => chatWindow.toggle();
document.getElementById("closeNodesOutputBtn").onclick = () => chatWindow.close();
document.getElementById("foldChatBtn").onclick = () => chatWindow.setFolded(!chatWindow.state.folded);
const getOutput = () => (chatWindow.state.tab === "chat" ? chatPanel : consoleLog);
document.getElementById("clearOutputBtn").onclick = () => getOutput().clear();
document.getElementById("copyOutputBtn").onclick = (e) => copyText(getOutput().text, e.currentTarget);
const outputTabButtons = document.querySelectorAll("[data-output-tab]");
for (const button of outputTabButtons) {
  button.onclick = () => {
    chatWindow.setTab(button.dataset.outputTab);
    showNewestLines();
  };
}
const news = new NewsMarks({
  tabs: outputTabButtons,
  button: toggleChatBtn,
  isShown: chatWindow.isTabShown,
  isOpen: () => chatWindow.state.open // the tabs of a folded one can be seen too
});
chatPanel.onNews = () => news.mark("chat");
consoleLog.onNews = () => news.mark("console");
chatWindow.watch(({ open, tab }) => {
  news.update();
  toggleChatBtn.setAttribute("aria-pressed", String(open));
  for (const button of outputTabButtons) {
    button.setAttribute("aria-selected", String(button.dataset.outputTab === tab));
  }
  chatPanelEl.hidden = tab !== "chat";
  consolePanelEl.hidden = tab !== "console";
});

const codeFiles = new CodeFiles({ store: createCodeStore() });
const { includeCache } = codeFiles;
const loadInclude = (path) => codeFiles.readInclude(path);

// Without the files of StarfallEx a circuit keeps its Starfall chips, but they do not run, and the page does not offer new ones
const starfallScripts = new StarfallScripts();
const starfallFiles = new CodeFiles({ store: createCodeStore("e2js.starfall"), language: STARFALL_LANGUAGE, site: starfallScripts.site });
/** Requests of Lua chips, the user allows them first. @param {string} chipId see CHIP_NAMES */
const createLuaRequest = (chipId) => async (url, options) => {
  if (!await webRequestModal.confirm({ url, chipId })) throw new Error("Not allowed by the user");
  return sendChipRequest(url, options);
};
const writeToConsole = (line) => consoleLog.add({ className: "nodes-console-line", html: escapeHtml(line) });
const starfall = createPageStarfall({
  world: registry.world,
  scripts: starfallScripts,
  userFiles,
  sound: browserSound,
  http: createLuaRequest(STARFALL_REQUEST),
  onPrint: writeToConsole,
  onError: logError
});
// The original E2 is only there after "npm run fetch-wire", and only used if the user wants it
const wiremodFiles = new LuaFiles("external/wiremod/", "Wiremod");
const wiremod = new Wiremod({
  world: registry.world,
  loadLua,
  loadScripts: () => wiremodFiles.loadScripts(),
  e2Files,
  onFileWritten: (path) => offerWrittenFile({ name: path, path, chipId: E2_REQUEST }),
  createRenderer: () => createRenderer({ getScreenSize }),
  readPicture,
  sound: browserSound,
  http: createLuaRequest(E2_REQUEST),
  onPrint: writeToConsole,
  onError: logError
});
const e2Mode = new E2Mode({ kind: CIRCUIT_MODE, canRun: canRunLua(), setOriginal: restartCircuit });

const nodeClasses = new Map([...ENTITY_CLASSES, ...CONTRAPTION_CLASSES]);
const playerInput = new PlayerInputController();
const world = new CircuitWorld(nodeClasses, {
  e2: { registry, loadInclude, includeCache }, starfall, wiremod: e2Mode.isOriginal ? wiremod : null, playerInput
});
const view = new ReteWorldView(document.getElementById("rete"), world);
new StarfallView({ starfall, world, clock, view }).start();
drawWiremodScreens(world);
const busy = new BusyWindow();
const onProgress = (done, total) => busy.setProgress(done, total);
const MANY_NODES = 30; // take so long that the page has to say it
const LOOSE_GAP = 160; // pixels, from the cards of a dupe that have a place to those that need one
const history = new CircuitHistory({ world, restore: (nodes) => insertNodes(nodes, { keepNumbers: true }) });
view.history = history;
const unsaved = new UnsavedChanges(window, () => !blueprints.isEmpty()), markUnsaved = () => unsaved.mark();
history.onStep = markUnsaved; // what is not in the history marks it too: settings, names, codes and memories
const viewport = new Viewport(view);
const scene = createScene({ el: document.getElementById("scene"), view, history });

playerInput.configure({
  playerWorld: registry.world.players,
  player: registry.world.localPlayer,
  isPaused: () => !clock.isRunning,
  onInput: () => {
    world.propagateWires();
    view.refreshReadouts();
  }
});
attachPlayerInputButton(document.getElementById("playerInputBtn"), playerInput);
attachPlayerInputBar({ controller: playerInput, getDeviceName: getDisplayName });
attachScreenKeyboard({ controller: playerInput, page: document.querySelector(".page"), getDeviceName: getDisplayName });
world.subscribe((event) => {
  if (event.type === "entity:console" || event.type === "entity:added" || event.type === "entity:removed") {
    renderNodesConsole();
  }
});
const inspectorEl = document.getElementById("inspector");
const EMPTY_INSPECTOR = inspectorEl.innerHTML;
let shownSelection = ""; // HTML of the inspector while several nodes are selected
let cablePanel = null; // from createCablePanel(), null: the inspector does not show a plug
let boardPanel = null; // from createBoardPanel(), null: the inspector does not show a board
let nodeColorField = null; // from createNodeColorField(), null: the inspector has nothing with a color

let pageFrame = null; // from createPageFrame(), it comes last
let selectedEntity = null; // the one in the inspector, null: none or several
let clipboard = null; // from copyNodes()
let lastEdit = Promise.resolve(); // the last paste, undo or redo, the next one waits for it
let spawnOffset = 0;

// Cascade step is in screen pixels, so converted to world units it stays
// visually constant regardless of the current zoom.
function nextPos(baseX, baseY) {
  const shift = ((spawnOffset++ % 6) * 28) / view.getZoom();
  return { x: baseX + shift, y: baseY + shift };
}

// World position for a new entity: near the center of the visible area,
// using the current pan and zoom of the node editor.
// The size is the one of the card on the screen, by default roughly that of most cards.
function viewportSpawnPos(width = 240, height = 160) {
  const box = viewport.getBox();
  // Shift left/up by half a card so the card itself ends up centered.
  const sx = box.x + Math.max(20, (box.width - width) / 2);
  const sy = Math.max(20, (box.height - height) / 2);
  const pos = view.screenToWorld(sx, sy);
  return nextPos(pos.x, pos.y);
}

/** How the page calls an entity. */
function getDisplayName(entity) {
  return world.getDisplayName(entity);
}

/** The contraption that an entity is a fixed part of, or null. */
function getContraptionOf(entity) {
  const host = world.entities.get(entity?.hostNodeId);
  return host?.parts?.includes(entity) ? host : null;
}

/**
 * Copies the selected nodes, and boards with everything that stands on them. Null: there are none. A part of a contraption
 * stands for all of it.
 * @param {object} [dupeOptions] see exportBlueprintNode()
 */
function copySelection(dupeOptions = {}) {
  const selected = view.getSelectedEntities().map((entity) => getContraptionOf(entity) ?? entity);
  const nodes = view.withCableEnds([...new Set(selected)]);
  const selectedBoards = view.getSelectedBoards();
  if (!nodes.length && !selectedBoards.length) return null;
  const { entities, boards } = view.getWholeBoardContent(selectedBoards);
  const copy = copyNodes(world, [...new Set([...nodes, ...entities])], (id) => view.getCardBox(id), boards, dupeOptions);
  return { ...copy, ids: [...nodes, ...selectedBoards].map(({ id }) => id) }; // these are selected again
}

/**
 * Next to the nodes that were copied when they are on the screen, otherwise into the current view.
 * @param {{ x: number, y: number }|null} wanted where the user wants to have them
 */
function getPastePlace({ box, entities, boards }, wanted) {
  const { x, y, width, height } = box;
  if (wanted) return boards.length ? findFreePlace({ ...wanted, width, height }, view.getBoxes()) : wanted;
  const zoom = view.getZoom();
  const isVisible = view.isWorldPointVisible({ x: x + width / 2, y: y + height / 2 });
  if (boards.length) {
    // On top of others it would not be clear any more what stands on which board
    const place = isVisible ? { x: x + width + 20, y } : viewportSpawnPos(width * zoom, height * zoom);
    return findFreePlace({ ...place, width, height }, view.getBoxes());
  }
  if (!isVisible) return viewportSpawnPos(width * zoom, height * zoom);
  // Contraptions must not stand in each other: the beams of one would hit the disc of the other
  if (entities.some(({ className }) => nodeClasses.get(className)?.isContraption)) return nextPos(x + width + 20, y);
  const step = 40 / zoom;
  return nextPos(x + step, y + step);
}

/** Runs one edit after another: they take a while if there are chips in them. */
function enqueueEdit(edit) {
  const done = lastEdit.then(edit);
  lastEdit = done.catch((err) => console.error("Edit failed:", err));
  return done;
}

/** Shows at once that the page is busy, if that many nodes will take a while. */
const showBusy = ({ entities }) => (entities.length >= MANY_NODES ? busy.show() : null);

/** Adds the nodes and boards of a blueprint, and the labels and panels of its scene, to the circuit. Returns the new ones by their ids in it. */
function insertNodes(copy, options = {}) {
  const spawn = () => spawnNodes(copy, options);
  if (copy.entities.length < MANY_NODES) return spawn();
  return busy.run({ title: options.keepNumbers ? "Restoring Nodes..." : "Pasting Nodes...", icon: "copy" }, spawn);
}

async function spawnNodes(copy, options) {
  // A copy would stand in the scene where the original is, and a part does not mix its scene with the one that is there
  const nodes = scene.count && !options.keepNumbers ? withoutScene(copy) : copy;
  // Nothing may run before all of it is there, as in an import
  const wasRunning = clock.isRunning;
  clock.stop();
  try {
    await showBusy(nodes);
    const { errors, idMap, boards, marks } = await importBlueprint(world, nodes, { clearExisting: false, view, onProgress, ...options });
    if (errors.length) console.warn("Paste warnings:", errors);
    const entities = [...idMap].map(([oldId, id]) => [oldId, world.entities.get(id)]).filter(([, entity]) => entity);
    return new Map([...entities, ...boards, ...marks]);
  } finally {
    if (wasRunning) clock.start();
  }
}

/** Pastes a copy and selects the new nodes. */
async function paste(copy, place = null) {
  if (!copy) return;
  const moved = moveCopy(copy, getPastePlace(copy, place));
  clipboard = moveCopy(moved, moved.box); // the next paste goes next to this one
  const pasted = await insertNodes(moved);
  history.addCreated([...pasted.values()]);
  view.select(moved.ids.map((id) => pasted.get(id)).filter(Boolean));
  if (moved.boards.length) view.showBox(moved.box);
}

/** Goes a step back or forward and selects what has changed. */
async function goInHistory(isRedo) {
  const changed = await (isRedo ? history.redo() : history.undo());
  if (!changed) return;
  await view.waitForCards();
  if (changed.length) view.select(view.withoutBoardContent(changed));
  view.refreshReadouts();
}

/** Removes nodes, the parts of contraptions only with the whole, and boards without what stands on them. */
function removeNodes(entities, boards = []) {
  const removed = view.withCableEnds(entities.filter((entity) => !getContraptionOf(entity)));
  if (!removed.length && !boards.length) return;
  view.select([]);
  history.track(() => {
    for (const { id } of removed) world.removeEntity(id);
    view.removeBoards(boards);
  }, removed);
}

/** Removes nodes and boards together with everything that stands on these. */
function removeWithBoardContent(entities, boards) {
  const content = view.getWholeBoardContent(boards);
  removeNodes([...new Set([...entities, ...content.entities])], content.boards);
}

/** Puts a board under these cards and boards, so that they move together. */
function addBoardUnder(items) {
  const margin = 24;
  const header = 30; // the strip with its name, see nodes.css
  const boxes = view.getBoxes().filter(({ id }) => items.some((item) => item.id === id));
  const { x, y, width, height } = getCommonBox(boxes);
  const board = history.track(() => view.addBoardUnder(items, {
    position: { x: x - margin, y: y - margin - header },
    width: width + 2 * margin,
    height: height + 2 * margin + header
  }));
  view.select([board]);
}

/** A new board, in a place where it does not lie under the cards that are there. */
function createBoard(place) {
  const { width, height } = BOARD_SIZE;
  const zoom = view.getZoom();
  const wanted = place ?? viewportSpawnPos(width * zoom, height * zoom);
  const board = world.boards.add({ position: findFreePlace({ ...wanted, width, height }, view.getBoxes()) });
  view.showBox(board.box);
  return board;
}

const cdWindows = createCdWindows({ world, view, onChange: markUnsaved, history, store: createCdStore(), saveFile: saveDeviceFile, saveArchive: saveDiscArchive });
const gateModal = createGateModal();
const motdWindows = createMotdWindows();
let openings = 0; // circuits that are opened now, until their messages are closed
world.isMessageOpen = () => openings > 0;

/** The message of a circuit that was just opened. Two windows at once are too much, so visitors are greeted before it. */
async function showNewMessage() {
  await greeting;
  const motd = world.getSingle("motd");
  if (motd) await motdWindows.showNew(motd.message, getMotdColor(motd));
}
guardLinks(document);
const deviceWindows = createDeviceWindows({
  view,
  getDisplayName,
  onChange: (id, isOpen) => {
    view.setInWindow(id, isOpen);
    showPlaces();
  }
});
view.onToggleWindow = deviceWindows.toggle;
view.getShownWindows = deviceWindows.save;
scene.watch(() => showPlaces());
const dhddModal = createDhddModal({
  onWrite: markUnsaved,
  findUse: (dhdd) => findDhddUse(world, dhdd),
  findUsbChip: (chip) => findUsbChip(world, chip),
  readCode: (path) => codeFiles.read(path),
  saveFile: saveDeviceFile,
  getDisplayName
});

/** A chip has got another code: its file is kept by blueprints, as "filepath" in the game. @returns {Promise<string>} what is wrong with the code */
async function finishUpload(entity, codeFile, start) {
  unsaved.mark();
  entity.config ??= {};
  if (codeFile) entity.config.codeFile = codeFile;
  else Reflect.deleteProperty(entity.config, "codeFile");
  await start();
  await view.rebuildEntityNode(entity);
  world.propagateWires();
  await view.syncConnectionsFromWorld?.();
  view.refreshReadouts();
  if (selectedEntity === entity) renderInspector(entity);
  return entity.lastError || "";
}

const codeModals = {
  gmod_wire_expression2: createCodeModal({
    getDisplayName,
    kind: createE2Chips({
      registry,
      files: codeFiles,
      getWiremod: () => world.wiremod,
      keptDupe: new KeptDupe(createDupeStore()),
      upload: (entity, code, codeFile) => finishUpload(entity, codeFile, async () => {
        includeCache.clear();
        // A new upload reads the include files again and is not a dupe, like in GMod.
        entity.markFreshUpload?.();
        entity.code = code;
        entity.config.code = code;
        await entity.compile(world);
      })
    })
  }),
  starfall_processor: createCodeModal({
    getDisplayName,
    kind: createStarfallChips({
      starfall,
      files: starfallFiles,
      keptDupe: new KeptDupe(createDupeStore("starfall")),
      loadCode: async (url, { id }) => {
        if (!await webRequestModal.confirm({ url, chipId: id })) throw new Error("Not allowed by the user");
        return new TextDecoder().decode(await sendHttpRequest(url));
      },
      upload: (entity, files, mainFile, codeFile) => finishUpload(entity, codeFile, () => entity.upload(world, files, mainFile).catch(() => {})) // see lastError
    })
  })
};

/** The user has changed what runs the E2 chips, the screens and the CD parts. */
function restartCircuit(isOriginal) {
  return busy.run({ title: "Restarting the Circuit...", icon: "chip" }, async () => {
    if (isOriginal) await busy.show(); // to start Lua takes more than a second
    await world.setWiremod(isOriginal ? wiremod : null, onProgress);
    await view.syncConnectionsFromWorld?.();
    view.refreshReadouts();
    if (selectedEntity) renderInspector(selectedEntity);
  });
}
const openCode = (entity) => codeModals[entity.className].open(entity);

function escapeAttr(v) {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;");
}

function renderSchemaForm(entity, container) {
  const schema = entity.constructor.schema || [];
  if (!schema.length) return;

  const wrap = document.createElement("div");
  wrap.className = "inspector-schema";

  for (const field of schema) {
    const label = document.createElement("label");
    label.className = "inspector-field";

    const span = document.createElement("span");
    span.textContent = field.label;
    label.appendChild(span);

    const curVal = entity.config?.[field.key] ?? "";
    let control;

    if (field.type === "checkbox") {
      control = document.createElement("input");
      control.type = "checkbox";
      control.checked = Boolean(curVal);
    } else if (field.type === "select") {
      control = document.createElement("select");
      for (const opt of field.options || []) {
        const o = document.createElement("option");
        o.value = String(opt.value);
        o.textContent = opt.label;
        if (String(curVal) === String(opt.value)) o.selected = true;
        control.appendChild(o);
      }
    } else {
      control = document.createElement("input");
      control.type = field.type || "text";
      if (field.step) control.step = field.step;
      control.value = String(curVal);
    }

    const commit = async () => {
      let val;
      if (field.type === "checkbox") {
        val = control.checked;
      } else if (field.type === "number") {
        const n = Number(control.value);
        val = Number.isFinite(n) ? n : 0;
      } else {
        val = control.value;
      }

      entity.config = entity.config || {};
      entity.config[field.key] = val;
      entity.updateConfig?.({ [field.key]: val }, world);

      const needsRebuild =
        typeof entity.shouldRebuildNodeForConfig === "function"
          ? entity.shouldRebuildNodeForConfig(field.key, val)
          : false;

      if (needsRebuild && typeof view.rebuildEntityNode === "function") {
        await view.rebuildEntityNode(entity);
        await view.syncConnectionsFromWorld?.();
      }

      world.propagateWires();
      view.refreshReadouts();
    };

    control.addEventListener("change", commit);
    label.appendChild(control);
    wrap.appendChild(label);
  }

  container.appendChild(wrap);
}

function renderEntityEditor(entity, container) {
  const editor = typeof entity.getInspectorEditor === "function" ? entity.getInspectorEditor() : null;
  if (!editor || editor.kind !== "wire-value-entries") return;

  const wrap = document.createElement("div");
  wrap.className = "inspector-value-list";

  for (const item of editor.entries) {
    const row = document.createElement("div");
    row.className = `inspector-value-row${item.valid ? "" : " is-invalid"}`;

    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.value = item.name;
    nameInput.dataset.hint = nameInput.ariaLabel = "Output name";

    const typeSelect = document.createElement("select");
    for (const t of editor.types) {
      const opt = document.createElement("option");
      opt.value = t.id;
      opt.textContent = t.label;
      if (t.id === item.type) opt.selected = true;
      typeSelect.appendChild(opt);
    }

    const valInput = document.createElement("input");
    valInput.type = "text";
    valInput.value = item.value;
    valInput.ariaLabel = "Value";
    valInput.dataset.hint = item.valid ? "Valid value" : item.errorMessage;

    const status = document.createElement("span");
    status.className = `value-status ${item.valid ? "is-ok" : "is-err"}`;
    status.textContent = item.valid ? "✓" : "✕";
    status.dataset.hint = item.errorMessage || "OK";

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.textContent = "×";

    const applyPatch = async (patch, rebuildPorts) => {
      entity.updateEntry(item.index, patch, world);
      const typeChanged =
        patch.type !== undefined ||
        (patch.value !== undefined && entity.config?.guessType && entity.entries[item.index]?.type !== item.type);

      if (rebuildPorts || typeChanged) {
        await view.rebuildEntityNode(entity);
        await view.syncConnectionsFromWorld?.();
      }
      view.refreshReadouts();
      renderInspector(entity);
    };

    nameInput.addEventListener("change", () => applyPatch({ name: nameInput.value }, true));
    typeSelect.addEventListener("change", () => applyPatch({ type: typeSelect.value }, true));
    valInput.addEventListener("input", () => {
      entity.updateEntry(item.index, { value: valInput.value }, world);
      const updated = entity.entries[item.index];
      const v = updated ? entity.validateEntry(updated) : { valid: true, message: "" };
      if (updated && typeSelect.value !== updated.type) {
        typeSelect.value = updated.type;
      }
      status.className = `value-status ${v.valid ? "is-ok" : "is-err"}`;
      status.textContent = v.valid ? "✓" : "✕";
      status.dataset.hint = v.message || "OK";
      row.classList.toggle("is-invalid", !v.valid);
      view.refreshReadouts();
    });
    valInput.addEventListener("change", () => applyPatch({ value: valInput.value }, true));
    removeBtn.addEventListener("click", () => {
      entity.performAction("removeEntry", item.index, { world, view, renderInspector });
      unsaved.mark();
    });

    const rowActions = document.createElement("div");
    rowActions.className = "inspector-value-actions";
    rowActions.append(status, removeBtn);
    row.append(nameInput, typeSelect, valInput, rowActions);
    wrap.appendChild(row);
  }

  container.appendChild(wrap);
}

/** Fields of the inspector are settings and names, except for those that only choose something for a button beside them. */
inspectorEl.addEventListener("input", ({ target }) => {
  if (!target.id.startsWith("actionInput_")) unsaved.mark();
});
const VALUE_ACTIONS = new Set(["addEntry", "resetValues", "pasteSettings"]); // of constants, they are no steps of the history

/** What the actions of entities can use, see performAction(). */
function getActionContext() {
  return {
    world,
    view,
    renderInspector,
    openCodeModal: openCode,
    openDriveModal: cdWindows.openDriveModal,
    openDiscModal: cdWindows.openDiscModal,
    openDiscPicker: cdWindows.openDiscPicker,
    openSectorModal: cdWindows.openSectorModal,
    saveDisc: cdWindows.saveDisc,
    openMemoryModal: dhddModal.open,
    openGateModal,
    editMotd,
    showMotd: (motd) => motdWindows.show(motd.message, getMotdColor(motd))
  };
}

async function openGateModal(gate) {
  const action = await gateModal.open(gate.config.action);
  if (!action || !gate.valid) return;
  history.track(() => gate.setAction(action)); // some wires may not fit any more
  world.propagateWires();
  view.refreshReadouts();
  if (selectedEntity === gate) renderInspector(gate);
}

async function createGate(options) {
  const action = await gateModal.open();
  return action && world.spawnEntity("gmod_wire_gate", { ...options, config: { action } });
}

const getMotdColor = ({ id }) => getChosenColor(world.nodes.get(id));

async function editMotd(motd) {
  const message = await motdWindows.edit(motd.config, getMotdColor(motd));
  if (!message || !motd.valid) return;
  motd.setMessage(message);
  unsaved.mark();
  world.emit({ type: "entity:renamed", node: world.nodes.get(motd.id) });
}

/** A circuit has only one: the user gets the one that is there. */
async function createMotd(options) {
  const existing = world.getSingle("motd");
  if (existing) {
    view.select([existing]);
    view.showBox(view.getCardBox(existing.id));
    return null;
  }
  const config = await motdWindows.edit();
  return config && world.spawnEntity("motd", { ...options, config });
}

const CARD_VIEW_SWITCH_HTML = `
  <div class="inspector-field">
    <span>Ports</span>
    <div class="card-view-switch" role="group" aria-label="Card view">
      ${CARD_VIEWS.map(({ id, label, title }) => `
        <button type="button" data-card-view="${id}" data-hint="${title}">${label}</button>`).join("")}
    </div>
  </div>`;

/** Lets the switch in the inspector change the view of these entities. */
function bindCardViews(entities) {
  const btns = inspectorEl.querySelectorAll("[data-card-view]");
  const show = () => {
    const views = new Set(entities.map(({ id }) => world.nodes.get(id).cardView));
    // None of them is pressed if the cards have different views
    for (const btn of btns) btn.setAttribute("aria-pressed", String(views.size === 1 && views.has(btn.dataset.cardView)));
  };
  for (const btn of btns) {
    btn.onclick = () => {
      history.track(() => {
        for (const { id } of entities) world.updateNode(id, { cardView: btn.dataset.cardView });
      });
      show();
    };
  }
  show();
}

/** The field for the color of these entities, all of them get the same one. */
function createColorChoice(entities) {
  const ids = entities.map(({ id }) => id);
  nodeColorField = createNodeColorField(ids.map((id) => world.nodes.get(id)), {
    onStart: () => history.begin(ids),
    onChange: (color) => {
      for (const id of ids) world.updateNode(id, { color });
    }
  });
  nodeColorField.update();
  return nodeColorField.el;
}

/** Another color, maybe by undo. */
function showNodeColors() {
  nodeColorField?.update();
  const head = selectedEntity && inspectorEl.querySelector(".inspector-head");
  if (head) head.style.setProperty("--kind", getChosenColor(world.nodes.get(selectedEntity.id)));
}

/** The inspector of several nodes and boards: what they are. */
function renderSelection(items) {
  const entities = items.filter((item) => world.entities.has(item.id));
  const groups = Map.groupBy(items, (item) => (entities.includes(item) ? item.constructor.title || item.className : "Board"));
  const getName = (item) => (entities.includes(item) ? getDisplayName(item) : item.displayName);
  // Two plugs can get a rope, or they are a cable already
  const [plug, other] = items.length === 2 && items.every(({ className }) => className === "gmod_wire_plug") ? entities : [];
  const isCable = Boolean(plug) && world.cables.getOther(plug.id) === other;
  const canConnect = Boolean(plug) && world.cables.canConnect(plug, other);
  const ropeTitle = canConnect ? "Makes a cable of them: everything that comes out of one plug goes into the other one"
    : "Both plugs need the same type of connector and the same mode, and none of them may have a rope. Boards have no ropes";
  const addRopeHtml = !plug ? "" : `
    <button type="button" data-add-rope data-hint="${ropeTitle}" ${canConnect ? "" : "disabled"}>Add Rope</button>`;
  const groupsHtml = [...groups].map(([title, members]) => `
    <section class="inspector-section">
      <h3>${escapeHtml(title)} <small>${members.length}</small></h3>
      <ul class="inspector-names">${members.map((item) => `<li>${escapeHtml(getName(item))}</li>`).join("")}</ul>
    </section>`).join("");
  const boardHint = entities.length < items.length ? ", Shift+Delete also what stands on the boards" : "";
  const html = isCable ? `
    <strong>Cable</strong>
    <div class="muted">From ${escapeHtml(getDisplayName(plug))} to ${escapeHtml(getDisplayName(other))}. Drag the rope to move
      all of it, or an end into a socket and out of it. ${drawKeyHelp("Ctrl+C copies it, Delete removes it, Ctrl+Z undoes.")}</div>
    ${CARD_VIEW_SWITCH_HTML}
    <button type="button" data-delete-cable>Delete Cable</button>` : `
    <strong>${items.length} nodes selected</strong>
    <div class="muted">Drag one of them to move all. ${drawKeyHelp(`The arrow keys do it too, with Shift faster and with Ctrl in small steps. Ctrl+C copies them with the wires between them, Ctrl+V pastes, Ctrl+D duplicates, Delete removes${boardHint}, Ctrl+Z undoes.`)}</div>
    ${addRopeHtml}
    <button type="button" data-add-board data-hint="A board under all of them: they move along with it">Add Board</button>
    ${groupsHtml}`;
  if (html === shownSelection) return;
  shownSelection = html;
  cablePanel = null;
  boardPanel = null;
  nodeColorField = null;
  inspectorEl.innerHTML = html;
  if (isCable) {
    bindCardViews(entities);
    inspectorEl.querySelector("[data-delete-cable]").onclick = () => removeNodes(entities);
    appendConnectorPanels(plug);
    return;
  }
  if (entities.length) inspectorEl.querySelector("[data-add-board]").after(createColorChoice(entities));
  inspectorEl.querySelector("[data-add-board]").onclick = () => addBoardUnder(view.getSelected());
  if (plug) inspectorEl.querySelector("[data-add-rope]").onclick = () => view.addRope(plug, other);
}

function renderBoard(board) {
  boardPanel = createBoardPanel(board, {
    onChange: (props) => view.changeBoard(board, props),
    onStart: () => history.begin(),
    onDelete: () => removeNodes([], [board]),
    onDeleteAll: () => removeWithBoardContent([], [board])
  });
  inspectorEl.replaceChildren(...boardPanel.els);
}

/** The settings of a plug or a socket that Wiremod does not have. */
function appendConnectorPanels(entity) {
  const getRope = () => world.cables.get(entity.id);
  const isSocket = entity.className === "gmod_wire_socket";
  inspectorEl.append(createConnectorPanel(entity, {
    onChoose: (type) => {
      history.track(() => view.changeConnector(entity, type));
      cablePanel?.update(); // the rope has the color of the type, and boards have none
    },
    canChoose: (type) => canSetConnector(entity, type, world),
    original: isSocket && !getRope() ? "socket" : "plug" // a socket with a cord is only a plug there
  }));

  const isForCord = getRope() ? isCord(getRope()) : isSocket;
  cablePanel = createCablePanel({
    isCord: isForCord,
    getRope,
    getType: () => entity.config.connector,
    canAdd: () => world.cables.canHaveRope(entity),
    onAdd: () => view.addRope(entity),
    onChange: (look) => view.setRopeLook(entity, look),
    onStart: () => history.begin([entity.id]),
    onRemove: () => (isForCord ? view.removeCable(getRope()) : view.removeRope(entity))
  });
  inspectorEl.append(cablePanel.el);
}

/** Names in the inspector: they change with every letter, and E2 can rename things at any time. */
function showInspectorNames() {
  if (shownSelection) {
    renderSelection(view.getSelected());
    return;
  }
  const node = world.nodes.get(selectedEntity?.id);
  const find = (name) => inspectorEl.querySelector(`[data-${name}]`);
  if (!node || !find("node-title")) return;
  const { entity } = node;
  const setText = (el, text) => {
    if (el && el.textContent !== text) el.textContent = text;
  };
  setText(find("node-title"), node.displayName);
  setText(find("chip-name"), entity.getName());
  const placeholder = entity.getTipName();
  if (find("node-name").placeholder !== placeholder) find("node-name").placeholder = placeholder;
  const wireNameInput = find("wire-name");
  const wireName = entity.wireName ?? "";
  if (wireNameInput && wireNameInput !== document.activeElement && wireNameInput.value !== wireName) {
    wireNameInput.value = wireName;
  }
}

/** Whether the entity in the inspector is in a window and in the scene: both change elsewhere too. */
function showPlaces() {
  if (!selectedEntity) return;
  const target = getContraptionOf(selectedEntity) ?? selectedEntity;
  const places = { window: deviceWindows.isOpen(target), scene: scene.has(target) };
  for (const btn of inspectorEl.querySelectorAll("[data-show-in]")) btn.setAttribute("aria-pressed", String(places[btn.dataset.showIn]));
}

let beamPanel = null; // of the entity in the inspector, null: it has no beams

/** A connector turns also when its card is docked, or by undo. */
function showConnectorSide({ connectorSide }) {
  for (const btn of inspectorEl.querySelectorAll("[data-connector-side]")) {
    btn.setAttribute("aria-pressed", String(btn.dataset.connectorSide === connectorSide));
  }
}

/** Undo can take the connector of a Starfall card away too, and then the inspector has other fields. */
function showLinkConnector({ entity, linkConnector }) {
  const btn = inspectorEl.querySelector("[data-link-connector]");
  if (btn && btn.getAttribute("aria-pressed") !== String(linkConnector)) renderInspector(entity);
}

/** Shows the settings of an entity, or else of the selected board. As long as several of them are selected it is about these. */
function renderInspector(entity) {
  const selected = view.getSelected();
  if (selected.length > 1) {
    selectedEntity = null;
    if (cablePanel) shownSelection = ""; // its settings may be other ones now
    renderSelection(selected);
    return;
  }

  shownSelection = "";
  cablePanel = null;
  boardPanel = null;
  nodeColorField = null;
  const node = world.nodes.get(entity?.id);
  selectedEntity = node ? entity : null; // it may have been removed meanwhile
  if (!node) {
    const [board] = view.getSelectedBoards();
    if (board) renderBoard(board);
    else inspectorEl.innerHTML = EMPTY_INSPECTOR;
    return;
  }

  const actions = typeof entity.getInspectorActions === "function" ? entity.getInspectorActions() : [];
  const actionsHtml = actions
    .map((act, idx) => {
      const cls = act.primary ? "primary" : "";
      if (act.kind === "value-input") {
        return `
          <input id="actionInput_${idx}" type="text" value="${escapeAttr(act.defaultValue ?? "")}" />
          <button type="button" class="${cls}" data-action-idx="${idx}">${escapeAttr(act.label)}</button>
        `;
      }
      if (act.kind === "select") {
        const optionsHtml = act.options
          .map(({ value, label }) => `<option value="${escapeAttr(value)}">${escapeAttr(label)}</option>`)
          .join("");
        return `
          <select id="actionInput_${idx}">${optionsHtml}</select>
          <button type="button" class="${cls}" data-action-idx="${idx}">${escapeAttr(act.label)}</button>
        `;
      }
      return `<button type="button" class="${cls}" data-action-idx="${idx}">${escapeAttr(act.label)}</button>`;
    })
    .join("");

  // Cards inside of another card look like it
  const cardViewsHtml = entity.hostNodeId ? "" : CARD_VIEW_SWITCH_HTML;

  const connectorHtml = !node.connectorSide || entity.hostNodeId ? "" : `
    <div class="inspector-field" data-hint="The edge of the card where another one is docked. What stands there turns with it.">
      <span>Connector</span>
      <div class="card-view-switch" role="group" aria-label="Side of the connector">
        <button type="button" data-connector-side="left">Left</button>
        <button type="button" data-connector-side="right">Right</button>
      </div>
    </div>`;

  const showInHtml = !canShow(entity) ? "" : `
    <div class="inspector-field">
      <span>Show in</span>
      <div class="inspector-chips">
        <button type="button" data-show-in="window" data-hint="A window beside the circuit, which stays until it is closed">Window</button>
        <button type="button" data-show-in="scene" data-hint="The scene has only what you put there, and the circuit is saved with it">Scene</button>
      </div>
    </div>`;

  // A contraption has no entity to link to, nor has a message, and its parts are deleted in its own window
  const contraption = getContraptionOf(entity);
  const canLink = entity.constructor.isInWorld;
  // An output of its own with the same name leaves no place for a special one
  const specialOutputs = SPECIAL_OUTPUTS
    .map(({ name }) => ({ name, isOn: entity.hasSpecialOutput(name) }))
    .filter(({ name, isOn }) => canLink && (isOn || !entity.outputs.has(name)));
  const { hasOptionalConnector } = entity.constructor;
  const linkConnectorHtml = !hasOptionalConnector ? "" : `
          <button type="button" data-link-connector aria-pressed="${node.linkConnector}" data-hint="A connector for screens and HUDs at their chip. Both cards need it, and a chip takes as many as you want. Without it they lose their link.">Starfall Link</button>`;
  const specialOutputsHtml = !specialOutputs.length && !linkConnectorHtml ? "" : `
    <div class="inspector-field" data-hint="Outputs with the entity itself, they can be added to every entity">
      <span>${hasOptionalConnector ? "Extra ports" : "Extra outputs"}</span>
      <div class="inspector-chips">
        ${specialOutputs.map(({ name, isOn }) => `
          <button type="button" data-special-output="${name}" aria-pressed="${isOn}">${name}</button>`).join("")}${linkConnectorHtml}
      </div>
    </div>`;

  // The name that E2 sees. A contraption has none, and the one of a chip comes from its code
  const rope = world.cables.get(entity.id);
  const ropeName = rope && (isCord(rope) ? "Socket with Cord" : view.getCardBox(entity.id).isCableEnd && "Cable");
  const deleteName = ropeName || (canLink ? "Entity" : entity.constructor.title);
  const isChip = Boolean(entity.constructor.capabilities?.codeEditor);
  const chipNameHtml = `
    <div class="inspector-name" data-hint="Set by @name or by setName() in the code">
      <span class="muted">Chip name</span> <span data-chip-name></span>
    </div>`;
  const wireNameHtml = `
    <label class="inspector-field" data-hint="What E2 gets from getName(), like the name given with the Namer tool in the game.">
      <span>Wire name</span>
      <input data-wire-name type="text" autocomplete="off" spellcheck="false" placeholder="${escapeAttr(entity.constructor.printName)}" />
    </label>`;
  const entityNameHtml = isChip ? chipNameHtml : canLink ? wireNameHtml : "";

  // A part of a contraption is deleted in the window of that one
  const deleteHtml = contraption ? "" : `
    <button type="button" id="deleteEntityBtn" data-hint="Delete ${escapeAttr(deleteName)}" data-hint-key="Delete" aria-label="Delete ${escapeAttr(deleteName)}">${drawIcon("trash")}</button>`;
  const { icon, color } = getComponentKind(entity.className);
  const { title } = entity.constructor;

  inspectorEl.innerHTML = `
    <div class="inspector-head" data-kind="${color}">
      ${drawIcon(icon)}
      <div>
        <strong data-node-title></strong>
        <small data-hint="${escapeAttr(entity.className)} · ${escapeAttr(entity.id)}">${escapeAttr(title)}${canLink ? ` · #${entity.entIndex}` : ""}</small>
      </div>
      ${deleteHtml}
    </div>
    <section class="inspector-section" data-node-section>
      <h3>Node</h3>
      <label class="inspector-field" data-hint="Renames only the node. The entity and its code keep their own name, which is shown while this field is empty.">
        <span>Name</span>
        <input data-node-name type="text" autocomplete="off" spellcheck="false" value="${escapeAttr(node.name)}" />
      </label>
      ${cardViewsHtml}
      ${connectorHtml}
      ${showInHtml}
    </section>
    <section class="inspector-section" data-entity-section>
      <h3>${canLink ? "Entity" : entity.constructor.isContraption ? "Contraption" : "Message"}</h3>
      ${actionsHtml ? `<div class="inspector-actions">${actionsHtml}</div>` : ""}
      ${entityNameHtml}
      ${specialOutputsHtml}
      ${contraption ? `<div class="muted">A part of "${escapeAttr(getDisplayName(contraption))}". Use Configure there to change or delete it.</div>` : ""}
      ${entity.lastError ? `<div class="log-err">${escapeAttr(entity.lastError)}</div>` : ""}
    </section>
  `;

  const actionCtx = getActionContext();

  inspectorEl.querySelectorAll("[data-action-idx]").forEach((btn) => {
    const idx = Number(btn.getAttribute("data-action-idx"));
    const act = actions[idx];
    if (!act) return;
    btn.onclick = async () => {
      const inputEl = inspectorEl.querySelector(`#actionInput_${idx}`);
      await history.track(() => entity.performAction(act.id, inputEl?.value, actionCtx));
      if (VALUE_ACTIONS.has(act.id)) unsaved.mark();
    };
  });

  const nameInput = inspectorEl.querySelector("[data-node-name]");
  nameInput.oninput = () => world.updateNode(node.id, { name: nameInput.value });
  const wireNameInput = inspectorEl.querySelector("[data-wire-name]");
  if (wireNameInput) wireNameInput.oninput = () => world.setWireName(entity.id, wireNameInput.value.trim() || null);
  showInspectorNames();

  bindCardViews([entity]);
  inspectorEl.querySelector("[data-node-section]").append(createColorChoice([entity]));
  showNodeColors();
  for (const btn of inspectorEl.querySelectorAll("[data-show-in]")) {
    btn.onclick = () => {
      const target = getContraptionOf(entity) ?? entity;
      if (btn.dataset.showIn === "window") deviceWindows.toggle(target);
      else scene.set([target], !scene.has(target));
    };
  }
  showPlaces();
  for (const btn of inspectorEl.querySelectorAll("[data-connector-side]")) {
    btn.onclick = () => history.track(() => view.turnConnector(entity, btn.dataset.connectorSide));
  }
  showConnectorSide(node);

  const deleteBtn = inspectorEl.querySelector("#deleteEntityBtn");
  if (deleteBtn) {
    deleteBtn.onclick = () => removeNodes([entity]);
  }

  const linkConnectorBtn = inspectorEl.querySelector("[data-link-connector]");
  if (linkConnectorBtn) {
    linkConnectorBtn.onclick = () => history.track(() => world.setLinkConnector(node.id, !node.linkConnector));
  }

  for (const { name, isOn } of specialOutputs) {
    inspectorEl.querySelector(`[data-special-output="${name}"]`).onclick = async () => {
      world.setSpecialOutput(entity.id, name, !isOn);
      unsaved.mark();
      if (typeof view.rebuildEntityNode === "function") {
        await view.rebuildEntityNode(entity);
        await view.syncConnectionsFromWorld?.();
      }
      view.refreshReadouts();
      renderInspector(entity);
    };
  }

  const entitySection = inspectorEl.querySelector("[data-entity-section]");
  renderSchemaForm(entity, entitySection);
  renderEntityEditor(entity, entitySection);
  if (entity.config && "connector" in entity.config) appendConnectorPanels(entity);
  if (entity.setLook) inspectorEl.append(createButtonPanel(entity, () => view.refreshReadouts()));
  inspectorEl.append(...createGamePanels(node, {
    change: () => {
      world.propagateWires();
      view.refreshReadouts();
    },
    open: (text) => view.showValueWindow(text)
  }));
  beamPanel = node.rightAnchor ? createBeamPanel(node, (side) => history.track(() => view.setBeamSide(entity, side))) : null;
  if (beamPanel) inspectorEl.append(beamPanel.el);
}

world.subscribe(({ type, node, props, entityId }) => {
  // Not for every step of a card that is dragged
  const isRenaming = type === "entity:renamed" || type === "world:tick" || (type === "node:changed" && "name" in props);
  if (isRenaming) showInspectorNames();
  if (type === "node:changed" && "color" in props) showNodeColors();
  if (type === "node:changed" && "side" in props && node.entity === selectedEntity) showConnectorSide(node);
  if (type === "node:changed" && "linkConnector" in props && node.entity === selectedEntity) showLinkConnector(node);
  if (type === "node:changed" && "beamSide" in props && node.entity === selectedEntity) beamPanel?.update();
  if (type === "entity:removed" && (shownSelection || selectedEntity?.id === entityId)) {
    renderInspector(view.getSelectedEntities()[0]);
  }
});

world.subscribe(({ type, rope }) => {
  if (type === "cable:changed") cablePanel?.update();
  if (type !== "cable:added" && type !== "cable:removed") return;
  if (rope.ents.some(({ id }) => view.selectedIds.has(id))) renderInspector(view.getSelectedEntities()[0]);
});

world.subscribe(({ type }) => {
  if (type === "board:changed") boardPanel?.update();
  if (type === "board:removed" && (boardPanel || shownSelection)) renderInspector(view.getSelectedEntities()[0]);
});

// A plug and its socket have another button now, also when a rope has pulled the plug out
world.subscribe(({ type, link }) => {
  if (type !== "plug:linked" && type !== "plug:unlinked") return;
  if ([link.socketId, link.plugId].includes(selectedEntity?.id)) renderInspector(selectedEntity);
});

// A disc goes into a drive and out of it also on the canvas, and both have other buttons then
world.subscribe(({ type, entity }) => {
  if (type !== "entity:host-changed") return;
  if (selectedEntity === entity || selectedEntity?.canTake?.(entity)) renderInspector(selectedEntity);
});

view.onSelect = (entity) => {
  renderInspector(entity);
  pageFrame?.updateSelection();
};
view.onOpenBoard = () => inspectorEl.querySelector("[data-board-name]")?.select();

/** The end of a cable is no card, and one that is inside of a contraption is shown with all of that. */
const canShow = ({ id }) => !view.getCardBox(id).isCableEnd;
const openWindow = (entity) => deviceWindows.open(getContraptionOf(entity) ?? entity);

/** What a double click opens, null: nothing. */
function getOpener(entity) {
  if (entity.constructor.capabilities?.codeEditor) return { title: "Open code", icon: "code", open: () => openCode(entity) };
  const target = getContraptionOf(entity) ?? entity;
  const action = getDeviceShape(entity) ? null
    : target.getInspectorActions?.().find(({ id }) => id === "configure" || id === "openMemory");
  if (action) return { title: action.label, icon: "code", open: () => target.performAction(action.id, null, getActionContext()) };
  return canShow(entity) ? { title: "Open in a window", icon: "float", isWindow: true, open: () => openWindow(entity) } : null;
}
view.onOpenEntity = (entity) => getOpener(entity)?.open();
view.onEntityAction = async (entity, action) => {
  await history.track(() => entity.performAction?.(action.actionId, action.payload ?? null, getActionContext()));
};

let hasWarnedOfStarfall = false;

/** Says once why new Starfall chips do nothing. Later their cards still have the error. */
function warnOfStarfall(entities) {
  if (hasWarnedOfStarfall || canRunLua() || !entities.some((entity) => entity instanceof LuaEntity)) return;
  hasWarnedOfStarfall = true;
  showMessage({
    title: "Starfall Cannot Run Here",
    text: "Your browser does not support WebAssembly with exceptions, or it is switched off, so the Starfall compiler cannot be started. " +
      "You can look at the code of Starfall chips and change it, but they do not run. Everything else works, Expression 2 too."
  });
}

/** After blueprints: their chips have run, and some may have other ports now. */
async function finishBlueprint(entities) {
  world.propagateWires();
  await view.syncConnectionsFromWorld?.();
  view.refreshReadouts();
  for (const { lastError, id } of entities) if (lastError) console.warn("Blueprint:", id, lastError);
  warnOfStarfall(entities);
}

/**
 * Puts a circuit on the canvas instead of the one that is there. The page shows its scene, or its place on the canvas, before the first card comes.
 * @param {object} blueprint from readBlueprint()
 */
async function openCircuit(blueprint) {
  const { camera } = blueprint;
  await showBusy(blueprint);
  if (camera?.scene) scene.startLoading();
  else scene.setOpen(false);
  try {
    const ids = await spawnCircuit(blueprint, async () => {
      await viewport.showSaved(camera, toCopy(blueprint).box);
      await waitForPaint();
    });
    await view.waitForCards();
    arrangeLoose(blueprint, view.getCanvasEntities(), ids);
    await viewport.showSaved(camera); // now it is known how big the cards are
    if (camera?.windows) deviceWindows.restore(camera.windows, (id) => world.entities.get(ids.get(id)));
  } finally {
    scene.finishLoading();
  }
}

/**
 * If a dupe only has the places of some cards, the others get theirs beside them.
 * @param {object} blueprint @param {object[]} entities those of it with cards @param {Map<string, string>} ids of the entities by those in the blueprint
 */
function arrangeLoose({ arrange }, entities, ids) {
  if (!Array.isArray(arrange)) {
    if (arrange) arrangeOnCanvas(entities);
    return;
  }
  const looseIds = new Set(arrange.map((id) => ids.get(String(id)))), loose = entities.filter(({ id }) => looseIds.has(id));
  // A plug goes to its socket if that has a place already
  const docked = loose.filter(({ linkedSocketId }) => linkedSocketId && !looseIds.has(linkedSocketId)), rest = loose.filter((item) => !docked.includes(item));
  view.placeDocked(docked);
  if (!rest.length) return;
  const others = view.getBoxes().filter(({ id }) => !looseIds.has(id)), { x, y, height } = getCommonBox(others);
  arrangeOnCanvas(rest, (size) => findFreePlace({ ...size, x, y: y + height + LOOSE_GAP }, others));
}

/** The cards of a dupe, see arrangeCards(). */
function arrangeOnCanvas(entities, getPlace) {
  const box = arrangeCards(world, entities, (id) => view.getCardBox(id), getPlace);
  view.placeDocked(entities.filter(({ linkedSocketId }) => linkedSocketId)); // the end of a cable is much smaller than a card
  view.fitRopes(entities);
  view.refreshReadouts();
  view.redrawWires();
  return box;
}

/** @param {() => Promise} onCleared the old circuit is gone @returns {Promise<Map<string, string>>} ids of the entities by those in the blueprint */
async function spawnCircuit(blueprint, onCleared) {
  const wasRunning = clock.isRunning;
  clock.stop();
  try {
    includeCache.clear();
    webRequestModal.forgetAll();
    const { errors, idMap } = await importBlueprint(world, blueprint, { clearExisting: true, view, onCleared, onProgress });
    history.clear();
    if (errors.length) console.warn("Import warnings:", errors);
    await finishBlueprint([...world.entities.values()]);
    renderInspector(null);
    pageFrame.update();
    return idMap;
  } finally {
    if (wasRunning) clock.start();
  }
}

/**
 * Adds a circuit or a part to the one on the canvas and selects it.
 * @param {object} blueprint from readBlueprint()
 * @param {{ x: number, y: number }} [wanted] where the user wants to have it, by default in the middle where nothing is
 */
async function insertBlueprint(blueprint, wanted) {
  const copy = toCopy(blueprint), { width, height } = copy.box, zoom = view.getZoom();
  const place = wanted ? getPastePlace(copy, wanted)
    : findFreePlace({ ...viewportSpawnPos(width * zoom, height * zoom), width, height }, view.getBoxes());
  // It is where the user wants to have it, or else in the middle. The canvas shows that place before the first card comes
  await (wanted ? view.showBox({ ...place, width, height }) : viewport.showNew({ ...place, width, height }));
  await waitForPaint();
  const spawned = await insertNodes(moveCopy(copy, place)), pasted = [...spawned.values()];
  history.addCreated(pasted);
  await finishBlueprint(pasted.filter(({ id }) => world.entities.has(id)));
  await view.waitForCards();
  const cards = new Set(view.getCanvasEntities());
  if (Array.isArray(blueprint.arrange)) arrangeLoose(blueprint, pasted.filter((item) => cards.has(item)), new Map([...spawned].map(([id, item]) => [id, item.id])));
  else if (blueprint.arrange) {
    const own = new Set(pasted.map(({ id }) => id)), others = view.getBoxes().filter(({ id }) => !own.has(id));
    await viewport.showNew(arrangeOnCanvas(pasted.filter((item) => cards.has(item)), (size) => findFreePlace({ ...size, ...place }, others)));
  }
  view.select(view.withoutBoardContent(pasted.filter((item) => cards.has(item) || world.boards.get(item.id))));
  nodeCanvasFocused = true; // Ctrl+Z takes it away again, although the last click was in a window
}

const FILE_TYPES = {
  zip: { description: "Zip file", accept: { "application/zip": [".zip"] } },
  json: { description: "JSON", accept: { "application/json": [".json"] } }
};

/** Saves a .json or a .zip. @returns {Promise<string|null>} the name that it has got, null: cancelled */
async function saveBlueprintFile({ fileName, getBytes }) {
  const type = FILE_TYPES[fileName.split(".").pop()];
  const target = await pickSaveTarget({ fileName, id: "e2-blueprint", types: [type] });
  if (target === null) return null;
  const bytes = await getBytes(target?.name ?? fileName);
  return saveBlob(new Blob([bytes], { type: Object.keys(type.accept)[0] }), fileName, target);
}

/** Saves an AdvDupe2 file of the whole circuit. */
async function saveCircuitDupe({ fileName, getBytes }) {
  const { description, type } = DEVICE_FORMATS.txt;
  const target = await pickSaveTarget({ fileName, id: "e2-dupe", types: [{ description, accept: { [type]: [".txt"] } }] });
  if (target === null) return null;
  return saveBlob(new Blob([await getBytes()], { type }), fileName, target);
}

const siteParts = new SiteParts();
const blueprints = createBlueprintWindows({
  world,
  view,
  scene,
  store: createBlueprintStore(),
  files: codeFiles,
  hasUserFiles: () => userFiles.list().length > 0,
  siteParts,
  copySelection,
  busy,
  openCircuit: (blueprint) => enqueueEdit(() => openCircuit(blueprint)),
  whileOpening: async (open) => {
    openings += 1;
    const opening = open();
    opening.then((isOpened) => isOpened && showNewMessage())
      .catch((err) => console.error("Message of the day:", err))
      .finally(() => { openings -= 1; });
    await opening;
  },
  onKept: () => unsaved.clear(),
  // Not by location.hash: that would open the circuit again. "history" of this file is that of the undo
  onLink: (link) => window.history.replaceState(null, "", `${location.pathname}${location.search}${makeBlueprintLink(link)}`),
  insert: (blueprint, place) => enqueueEdit(() => insertBlueprint(blueprint, place)),
  saveFile: saveBlueprintFile,
  saveDupe: saveCircuitDupe
});
blueprints.library.subscribe(() => pageFrame?.updateComponents());
siteParts.loadList().then(() => pageFrame?.updateComponents());
document.getElementById("blueprintsBtn").onclick = blueprints.openList;
document.getElementById("userFilesBtn").onclick = createUserFilesModal(userFiles, () => ["files", ...(hasStarfall ? ["starfall"] : []), "sounds"]).open;
document.getElementById("saveCircuitBtn").onclick = blueprints.saveCircuit;

const DEVICE_FORMATS = {
  // The dupes of the game are not text, although they are called .txt
  txt: { description: "AdvDupe2 file", type: "application/octet-stream" },
  json: { description: "AdvDupe2 file as JSON", type: "application/json" },
  img: { description: "Image of the data", type: "application/octet-stream" }
};

/** Saves a file with the data of a CD Disk or a DHDD, see device_save_modal.js. */
async function saveDeviceFile({ fileName, format, content }) {
  const { description, type } = DEVICE_FORMATS[format];
  try {
    const target = await pickSaveTarget({
      fileName,
      id: "cd-disc",
      types: [{ description, accept: { [type]: [`.${format}`] } }]
    });
    if (target === null) return;
    await saveBlob(new Blob([await content], { type }), fileName, target);
  } catch (err) {
    console.error("Export of the data failed:", err);
    showMessage({ title: "The File Is Not Saved", text: err?.message || String(err) });
  }
}

/** Saves a .zip with discs or a .json with drives. They are packed only when the user has chosen where it goes. */
async function saveDiscArchive({ fileName, getBytes }) {
  const type = FILE_TYPES[fileName.split(".").pop()];
  const target = await pickSaveTarget({
    fileName,
    id: "cd-disc",
    types: [type]
  });
  if (target === null) return false;
  await saveBlob(new Blob([await getBytes()], { type: Object.keys(type.accept)[0] }), fileName, target);
  return true;
}

/** Saves a file that a chip has written, see written_file_modal.js. */
async function saveWrittenFile({ fileName, getBytes }) {
  const target = await pickSaveTarget({ fileName, id: "e2-file" });
  if (target === null) return false;
  const blob = new Blob([await getBytes()], { type: "application/octet-stream" });
  await saveBlob(blob, fileName, target);
  return true;
}

clock.start();
const toggleSimBtn = document.getElementById("toggleSimBtn");
const showRunning = () => {
  toggleSimBtn.innerHTML = `${drawIcon(clock.isRunning ? "pause" : "play")}<span>${clock.isRunning ? "Running" : "Paused"}</span>`;
  toggleSimBtn.dataset.hint = clock.isRunning ? "Pause the ticks" : "Let the ticks go on";
  toggleSimBtn.classList.toggle("is-paused", !clock.isRunning);
};
showRunning();
toggleSimBtn.onclick = () => {
  if (clock.isRunning) {
    clock.stop();
    view.refreshReadouts();
  } else {
    clock.start();
  }
  showRunning();
  pageFrame.update();
  playerInput.refresh();
};

const isWindowOpen = () => Boolean(document.querySelector("dialog[open]"));

// Opens and closes the chat and the console, as the console of the game. The keys of the player do not get here.
// The fields do not get the focus: the key would type there and not close the window again
document.addEventListener("keydown", (e) => {
  if (e.repeat || !isConsoleKey(e, document.activeElement) || isWindowOpen()) return;
  e.preventDefault();
  chatWindow.toggle();
});

/** Gives chips their files again as they are now, one after another, as a click with the tool of the game. The console says how it went. */
async function uploadFiles(chips) {
  for (const chip of chips.filter(({ valid }) => valid)) {
    const { path } = chip.config.codeFile;
    let error = "";
    try {
      error = await codeModals[chip.className].uploadMain(chip);
    } catch (err) {
      error = err?.message || String(err);
    }
    if (error === null) continue; // the user does not want it
    const result = error ? `<span class="log-err">${escapeHtml(error)}</span>` : `Uploaded ${escapeHtml(path)}`;
    consoleLog.add({ className: "nodes-console-line", html: `${drawConsoleSource(chip)} ${result}` });
  }
}

/** What the user does with nodes, by keys and in the menus. */
const edits = {
  add: addComponent,
  getOpener,
  canShow,
  openWindow,
  isInScene: (entity) => scene.has(getContraptionOf(entity) ?? entity),
  setInScene: (entities, isIn) =>
    scene.set([...new Set(entities.map((entity) => getContraptionOf(entity) ?? entity))], isIn),
  /** Does the page know which file the chip runs? */
  canUpload: ({ config }) => Boolean(config?.codeFile),
  upload: uploadFiles,
  selectAll: () => view.select([...view.getCanvasEntities(), ...world.boards.getAll()]),
  copy: () => { clipboard = copySelection(); },
  saveAsPart: blueprints.savePart,
  canPaste: () => Boolean(clipboard),
  /** @param {{ x: number, y: number }} [place] on the canvas */
  paste: (place) => enqueueEdit(() => paste(clipboard, place)),
  duplicate: () => enqueueEdit(() => paste(copySelection())),
  remove: () => removeNodes(view.getSelectedEntities(), view.getSelectedBoards()),
  removeWithContent: () => removeWithBoardContent(view.getSelectedEntities(), view.getSelectedBoards()),
  undo: () => enqueueEdit(() => goInHistory(false)),
  redo: () => enqueueEdit(() => goInHistory(true)),
  setCardView: (cardView) => {
    history.track(() => {
      for (const { id } of view.getSelectedEntities()) world.updateNode(id, { cardView });
    });
    renderInspector(view.getSelectedEntities()[0]);
  }
};

// The browser would save the page itself
document.addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || getShortcutKey(e) !== "s" || e.defaultPrevented) return;
  e.preventDefault();
  if (!e.repeat && !isWindowOpen()) blueprints.saveCircuit();
});

const keyMove = new KeyMove(() => view.startKeyMove());
document.addEventListener("keyup", (e) => keyMove.release(e));
window.addEventListener("blur", () => keyMove.end());

let nodeCanvasFocused = true; // until something else is clicked
document.addEventListener("pointerdown", (e) => {
  keyMove.end();
  nodeCanvasFocused = isNodeCanvasTarget(e.target);
}, true);

document.addEventListener("keydown", (e) => {
  if (!shouldHandleNodeShortcuts(e, {
    canvasFocused: nodeCanvasFocused || scene.isOpen,
    activeElement: document.activeElement,
    hasTextSelection: Boolean(window.getSelection?.()?.toString())
  })) return;
  if (isWindowOpen()) return;
  const mod = e.ctrlKey || e.metaKey;
  const key = getShortcutKey(e);
  if (scene.isOpen && !(mod && (key === "z" || key === "y"))) { // nobody sees what the others would do
    if (mod && key === "a") e.preventDefault(); // the browser would select the text of the page
    return;
  }
  if (keyMove.press(e, document.activeElement)) {
    e.preventDefault();
    return;
  }

  if (mod && key === "a") {
    e.preventDefault();
    edits.selectAll();
    return;
  }

  const hasSelection = view.selectedIds.size > 0;
  if (mod && key === "c" && hasSelection) {
    e.preventDefault();
    edits.copy();
    return;
  }

  if (mod && key === "v" && clipboard) {
    e.preventDefault();
    if (!e.repeat) edits.paste();
    return;
  }

  if (mod && key === "d" && hasSelection) {
    e.preventDefault();
    if (!e.repeat) edits.duplicate();
    return;
  }

  if (mod && (key === "z" || key === "y")) {
    e.preventDefault();
    if (e.repeat) return;
    if (key === "y" || e.shiftKey) edits.redo();
    else edits.undo();
    return;
  }

  if (e.key === "Delete") {
    if (e.shiftKey) edits.removeWithContent();
    else edits.remove();
  }
});

/** @returns {{ id: string, title: string }[]} */
function listComponents() {
  const components = [...nodeClasses].filter(([, { spawnable }]) => spawnable !== false)
    .map(([id, { title }]) => ({ id, title: title || id }));
  const addAfter = (other, component) => components.splice(components.findIndex(({ id }) => id === other) + 1, 0, component);
  // They are no classes of their own
  addAfter("gmod_wire_plug", { id: "cable", title: "Cable" });
  addAfter("gmod_wire_socket", { id: "cord", title: "Socket with Cord" });
  return [...components, { id: "board", title: "Board" }];
}

/** Adds a component or a part of the library and selects it. @param {{ x: number, y: number }} [place] on the canvas, or else in the middle */
async function addComponent(id, place) {
  if (id.startsWith(SITE_PART_PREFIX)) {
    await blueprints.insertSitePart(id.slice(SITE_PART_PREFIX.length), place);
    return;
  }
  if (id.startsWith(PART_PREFIX)) {
    await blueprints.insertPart(id.slice(PART_PREFIX.length), place);
    return;
  }
  const options = { node: { position: place ?? viewportSpawnPos() } };
  const creators = {
    // Classes that are set up in a window before they appear
    ...Object.fromEntries(cdWindows.creators),
    gmod_wire_gate: createGate,
    motd: createMotd,
    // What is not one entity
    cable: () => world.cables.create(options.node.position),
    cord: () => world.cables.createCord(options.node.position),
    board: () => createBoard(place)
  };
  const created = await (creators[id] ? creators[id](options) : world.spawnEntity(id, options));
  if (!created) return;
  const added = [created].flat();
  history.addCreated(added);
  await view.waitForCards();
  view.select(added);
  warnOfStarfall(added);
}

let hasStarfall = false;
const components = listComponents();
const listNewComponents = () => components.filter(({ id }) => hasStarfall || !(nodeClasses.get(id)?.prototype instanceof LuaEntity));
starfallScripts.isThere().then((isThere) => {
  hasStarfall = isThere;
  pageFrame?.updateComponents();
});
wiremodFiles.isThere().then((isThere) => e2Mode.setThere(isThere));
pageFrame = createPageFrame({
  e2Mode, view, viewport, clock, chat: chatWindow, edits, history, scene, isWindowOpen, blueprints,
  getComponents: () => [...listNewComponents(), ...blueprints.library.get("parts").map(describePart), ...siteParts.getComponents().map(describeSitePart)]
});

/** The address can name a circuit of the site: nodes.html#blueprint=alx_pc/full_pc. It stays there, so that a reload opens it again. */
function openLinkedBlueprint() {
  const link = readBlueprintLink(location.hash);
  if (link) blueprints.openLink(link);
}
window.addEventListener("hashchange", openLinkedBlueprint);
openLinkedBlueprint();
