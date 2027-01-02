// js/circuit/dupe/dupe_export.js
// The way back of dupe_circuit.js: a circuit as a dupe of the game. It begins with the file that the circuit was made of, and only what the user
// has changed since then gets into it, so that everything that nobody knows here stays: welds, places, settings of foreign entities. What is new
// stands on plates beside the build, see dupe_plate.js. A circuit without such a file is all new.

import { listEntries, readDupeFile } from "../../libs/advdupe2.js";
import { normalizeDiscSettings, packSectors } from "../../libs/cd/disc.js";
import { createDiscDupe } from "../../libs/cd/disc_dupe.js";
import { setDhddData } from "../../libs/dhdd_dupe.js";
import { dropLostKeys, updateChip } from "../../libs/e2_dupe.js";
import { readStarfallChip, STARFALL_CHIP, writeStarfallChip } from "../../libs/starfall_dupe.js";
import { add, angleMatrix, length as getLength, localToWorld, matrixAngles, sub, toTriple } from "../../libs/transform.js";
import { normalizeIncludeKey } from "../../expression2/base/preprocessor.js";
import { getCablePlace, getLinkPlace } from "../../wire/plug_models.js";
import { toGameType } from "../../wire/types.js";
import { getConnectorColor, getWireColor } from "../../wire/wire_colors.js";
import { normalizePortName } from "../../wire/wire_entity.js";
import { SPECIAL_OUTPUTS, toGameName } from "../../wire/wirelib.js";
import { getPaint } from "../disc_files.js";
import { readDupeCircuit } from "./dupe_circuit.js";
import { DriveBuilder } from "./dupe_drive_builder.js";
import { getInfoPath, getWireInfo, listDupedWires, readGamePlace } from "./dupe_fields.js";
import { createLook, getModelBox, getNewLook } from "./dupe_models.js";
import { getGameEntity } from "./dupe_motd.js";
import { writeNotes } from "./dupe_notes.js";
import { layoutPlate, PLATE_LOOK, PLATE_TOP, toWallBox, WALL_ANGLES } from "./dupe_plate.js";
import { isLegacyValue, openTable, setFields, toTable, writeSettings } from "./dupe_writers.js";
import { MARK_LISTS } from "../scene_marks.js";

const CHIP = "gmod_wire_expression2", DHDD = "gmod_wire_dhdd", DISC = "gmod_wire_cd_disk", PLUG = "gmod_wire_plug", SOCKET = "gmod_wire_socket";
const FOREIGN = "foreign_entity", PLATE = "prop_physics", TRANSFERER = "gmod_wire_data_transferer", VALUE = "gmod_wire_value", HYDRAULIC = "gmod_wire_hydraulic", KEYBOARD = "gmod_wire_keyboard";
const INFO = "EntityMods.WireDupeInfo";
const STARFALL_LINK = Object.freeze({ info: "EntityMods", field: "SFLink.link", getId: ({ link }) => link?.id });
/** What an entity can be connected to without a wire: the name of the field, in "info" if that is not INFO, and what it is now. */
const LINKS = Object.freeze({
  starfall_screen: STARFALL_LINK,
  starfall_hud: STARFALL_LINK,
  [SOCKET]: { field: "Socket.Plug", none: -1, getId: ({ linkedPlugId }) => linkedPlugId },
  gmod_wire_data_satellitedish: { field: "Transmitter", getId: (entity) => entity.buildDupeInfo()?.Transmitter },
  gmod_wire_twoway_radio: { field: "Other", getId: (entity) => entity.buildDupeInfo()?.Other }
});
const OUTPUT_MODS = Object.freeze({ entity: "CreateEntityOutput", wirelink: "CreateWirelinkOutput" });
const OUTPUT_OPTIONS = Object.freeze({ entity: "entityOutput", wirelink: "wirelinkOutput" });

const PLATE_DISTANCE = 40; // units, from the build to the plate
const WALL_LIFT = 20; // units, the plate of the scene begins so far above everything on the other one
const UNPLUGGED_HEIGHT = 15; // units: a plug that stays near its socket would go into it again
const CARD = Object.freeze({ width: 240, height: 160 }); // pixels, if nobody knows how big a card is
const SCENE_SHAPE = 0.6; // height of something in the scene for its width, if nobody knows it
const ROPE_SLACK = 50; // units
const PLACE_FIELDS = Object.freeze(["pos", "angles", "lpos1", "lpos2"]); // of the parts of a CD drive
const PART_BOX = 8; // units around the middle of a part of a CD drive
/** The same as in js/ui/editor/expression2/include_files.js, which comes to other projects without anything else. */
const INCLUDE = /^[ \t]*#include\s+"([^"]+)"/gm;
const USUAL_WIRE = Object.freeze({ Material: "cable/cable2", Width: 1, Color: { r: 255, g: 255, b: 255, a: 255 } });

/** @typedef {{ title: string, note: string, kind?: string }} Change kind: of a new node, many of them have the same one */
/**
 * @typedef {object} DupeChanges
 * @property {boolean} isNew there is no file, everything is new
 * @property {Record<GroupId, Change[]>} groups
 * @property {number} drives new CD drives that get their real shape, everything else that is new lies flat on a plate
 * @property {number} scene how much of what is new is in the scene
 * @property {Change[]} skipped what does not get into the game, note: why
 * @property {(chosen: Set<GroupId>, options?: { withScene?: boolean, isWireHidden?: boolean }) => object} apply the dupe with these groups.
 *   withScene: what is new in the scene stands on a plate of its own, isWireHidden: no wire can be seen, only the ropes of cables. Only once: what
 *   it is made of changes
 */
/**
 * A plate in the dupe.
 * @typedef {{ index: string, pos: number[], matrix: number[][]|null, places: Map<string, number[]> }} Stand matrix: how it is turned, null:
 *   it lies, places: of what is on it, seen from the plate
 */
/** @typedef {"codes"|"settings"|"wires"|"added"|"removed"|"memory"} GroupId */

const isSame = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const round = (value) => Math.round(value * 1000) / 1000 || 0;
const formatPos = (values) => `[${values.map(round).join(" ")}]`;
const formatAngles = (values) => `{${values.map(round).join(" ")}}`;
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
/** An entity that nobody knows here says the class that it has in the game. */
const classOf = (entity) => entity.constructor.className;
const toRgb = (color) => { const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16)); return { r, g, b, a: 255 }; };
/** The color of a cable on the canvas. */
const getRopeColor = ({ color, ents }) => toRgb(color || getConnectorColor(ents[0].config.connector ?? ""));
const isDefined = ([, value]) => value !== undefined;

/** The files that a code includes, by the paths in its code: that is how the game looks for them. @param {Map<string, string>} files */
function listIncludes(code, files) {
  const found = new Map();
  const read = (text) => {
    for (const path of [...text.matchAll(INCLUDE)].map(([, name]) => name.trim())) {
      const file = files.get(normalizeIncludeKey(path));
      if (found.has(path) || file === undefined) continue;
      found.set(path, file);
      read(file);
    }
  };
  read(code);
  return found;
}

/** An entity as the dupe has it, and as it would be here if nobody had changed anything. */
class KnownEntity {
  constructor(index, record, entityClasses, source) {
    Object.assign(this, { index, record, source });
    const Cls = entityClasses.get(record.className);
    const entity = new Cls({ id: record.id, ...Cls.dupeSpawnOptions(record) });
    this.sample = getGameEntity(entity, entityClasses);
    this.wireName = this.sample === entity ? record.wireName : this.sample.wireName;
    this.config = this.sample.getDupeSpawnData({ saveE2Vars: false }).config;
  }

  get name() {
    const { record, sample, wireName } = this;
    return wireName || (record.className === CHIP ? sample.getName() : record.className === FOREIGN ? record.config.gameClass : sample.constructor.title);
  }

  /** Did it have this one of SPECIAL_OUTPUTS when it came into the circuit? The sample is in no world, and has only those of its class. */
  hasSpecialOutput({ name, gameName }) {
    const { record: { config }, sample } = this;
    if (sample.outputs.has(name)) return sample.hasSpecialOutput(name); // or it is an own one with the same name
    return Boolean(config[OUTPUT_OPTIONS[gameName]] ?? (gameName === "entity" && sample.constructor.defaultEntityOutput));
  }
}

class CircuitExport {
  /** What stands in the circuit now. index: in the dupe, new ones get theirs from here. @type {Map<string, { index: string, entity: object, node: object }>} */
  cards = new Map();
  /** @type {Map<string, KnownEntity>} by the ids of readDupeCircuit() */
  known = new Map();
  groups = { codes: [], settings: [], wires: [], added: [], removed: [], memory: [] };
  skipped = [];
  /** New CD drives that can be built in the game, by the ids of their nodes. @type {Map<string, DriveBuilder>} */
  drives = new Map();
  #work = { codes: [], settings: [], wires: [], added: [], removed: [], memory: [] };

  constructor(world, file, { getBox, getSceneBox }) {
    Object.assign(this, { world, file, getBox, getSceneBox });
    this.dupe = file ? readDupeFile(file.bytes) : { Description: "" };
    this.dupe.Entities = this.entities = toTable(this.dupe.Entities);
    this.dupe.Constraints = this.constraints = listEntries(this.dupe.Constraints).map(([, constraint]) => constraint);
    dropLostKeys(this.dupe);
    this.wires = [];
    this.cables = []; // of the file, ids of their plugs as in "known"
    if (file) this.#readFile();
    this.#readCards();
  }

  #readFile() {
    const { entityClasses } = this.world, { blueprint, wires, cables } = readDupeCircuit(this.dupe, entityClasses, { withProps: this.file.withProps });
    Object.assign(this, { wires, cables });
    for (const record of blueprint.entities) {
      const index = record.id.replace(/^dupe_/, "");
      if (!this.entities[index]) continue; // a CD Drive, the socket of a cord, or what only the page has
      this.known.set(record.id, new KnownEntity(index, record, entityClasses, this.entities[index]));
    }
  }

  #readCards() {
    let last = Math.max(0, ...Object.keys(this.entities).map(Number).filter(Number.isFinite));
    const takeIndex = this.takeIndex = () => String(last += 1);
    this.newOnes = [];
    const present = new Set();
    for (const [id, node] of this.world.nodes) {
      if (!node.entity || node.entity.constructor.isContraption) continue;
      const entity = getGameEntity(node.entity, this.world.entityClasses), className = classOf(node.entity);
      const { gamePlace } = node, isOwn = gamePlace && this.file && gamePlace.file === this.file.id;
      const known = isOwn ? this.known.get(gamePlace.id) : null;
      if (known && !present.has(known.record.id) && known.record.className === className) {
        present.add(known.record.id);
        this.cards.set(id, { index: known.index, entity, node, known });
        this.#checkPart(entity, node, known);
        continue;
      }
      // Of an entity that nobody knows here only the file has what the game needs
      const template = known?.record.className === className ? known.source : null;
      if (classOf(entity) === FOREIGN && !template) {
        this.skipped.push({ title: node.displayName, note: "Only the AdvDupe2 file that it comes from has what the game needs" });
        continue;
      }
      if (entity.config.collider) {
        this.skipped.push({ title: node.displayName, note: "Not saved at all: the game has no props of a custom size, only the standard ones" });
        continue;
      }
      // A cord hangs on the thing itself in the game, there is no socket for it
      if (this.world.cables.getCordPlug(id)) continue;
      const card = { index: takeIndex(), entity, node, template, original: template ? known.index : undefined };
      this.cards.set(id, card);
      this.newOnes.push(card);
    }
    for (const [id, { entity: drive }] of this.world.nodes) {
      const cards = drive?.layout?.parts.flatMap((part) => this.cards.get(part.id) ?? []) ?? [];
      if (cards.length && cards.every(({ known }) => !known)) this.drives.set(id, new DriveBuilder(drive, (part) => this.cards.get(part)?.index, takeIndex));
    }
    this.gone = [...this.known.values()].filter(({ record }) => !present.has(record.id));
  }

  /** What a drive of the file cannot take along: there the parts are welded together where they are. */
  #checkPart({ hostNodeId, config }, { displayName: title }, { record }) {
    if (!hostNodeId) return;
    if (config.collider) this.skipped.push({ title, note: "Its custom size: the game only has props of standard sizes, there it stays as it was" });
    else if (PLACE_FIELDS.some((field) => record.config[field] && !isSame(record.config[field], config[field]))) {
      this.skipped.push({ title, note: "Its new place in the drive, in the game it stays where it was" });
    }
  }

  #add(group, title, note, work) {
    this.groups[group].push({ title, note });
    if (work) this.#work[group].push(work);
  }

  /** @returns {DupeChanges} */
  list() {
    for (const card of this.cards.values()) {
      if (!card.known) continue;
      if (classOf(card.entity) === CHIP) this.#listCode(card);
      else if (classOf(card.entity) === STARFALL_CHIP) this.#listStarfall(card);
      else this.#listSettings(card);
      this.#listMemory(card);
    }
    this.#listGone();
    this.#listNew();
    this.#listWires();
    this.#listLinks();
    const { groups, drives, skipped, newOnes, world: { nodes } } = this;
    const scene = [...newOnes.map(({ node }) => node), ...[...drives.keys()].map((id) => nodes.get(id))].filter((node) => this.#isInScene(node)).length;
    const marks = scene ? MARK_LISTS.flatMap((list) => this.world[list].getAll().map(({ text }) => text || "Panel")) : [];
    skipped.push(...marks.map((title) => ({ title, note: "Labels and panels of the scene: the game has nothing like them, you only see them here" })));
    return { isNew: !this.file, groups, drives: drives.size, scene, skipped, apply: (chosen, options) => this.#apply(chosen, options) };
  }

  /** @param {Set<GroupId>} chosen */
  #apply(chosen, { withScene = false, isWireHidden = false } = {}) {
    this.withScene = withScene;
    // Wires come last, as they need both of their ends
    const works = ["codes", "settings", "memory", "removed", "added", "wires"].flatMap((group) => (chosen.has(group) ? this.#work[group] : []));
    for (const work of works) work();
    // Without a change the file stays as it is
    if (works.length) writeNotes(this.world, [...this.cards.values()].flatMap(({ index, node }) => (this.entities[index] ? [{ target: this.entities[index], node }] : [])));
    if (isWireHidden) for (const entity of Object.values(this.entities)) for (const [, wire] of listDupedWires(entity)) wire.Width = 0;
    if (!Object.keys(this.entities).length) throw new Error("There would be nothing in the file");
    return this.dupe;
  }

  // --- What the file has too ------------------------------------------------------------

  #listCode({ entity, known, node }) {
    const { code, includeFiles = {} } = known.record;
    const old = new Map(Object.entries(includeFiles).map(([path, text]) => [normalizeIncludeKey(path), text]));
    const changed = [...entity.includeFiles].filter(([path, text]) => old.has(path) && old.get(path) !== text).map(([path]) => path);
    if (entity.code === code && !changed.length) return;
    const notes = [entity.code === code ? `Included: ${changed.join(", ")}` : "", entity.lastError && "It has errors here"];
    this.#add("codes", node.displayName, notes.filter(Boolean).join(". "), () => this.#writeCode(known.source, entity));
  }

  #writeCode(target, entity) {
    const describe = (kind) => [...entity[kind]].filter(([name]) => kind === "inputs" || !entity.hasSpecialOutput(name))
      .map(([name, { type }]) => ({ name, type: toGameType(type) }));
    const { code, config: { codeFile } } = entity;
    updateChip(target, {
      code, includes: listIncludes(code, entity.includeFiles), name: entity.getName(), inputs: describe("inputs"), outputs: describe("outputs"), keepVars: false
    });
    if (codeFile?.path) target.filepath = `expression2/${codeFile.path}`;
    else target.filepath ??= "";
  }

  #listStarfall({ entity, known, node }) {
    const { config: { files, mainFile }, dupeInfo } = known.record, { source } = known, userdata = entity.userdata ?? "";
    const paths = [...new Set([...Object.keys(files), ...Object.keys(entity.files)])].filter((path) => files[path] !== entity.files[path]);
    if (paths.length || mainFile !== entity.mainFile) this.#add("codes", node.displayName, [paths.join(", "), entity.lastError && "It has errors here"].filter(Boolean).join(". "), () => this.#writeStarfallCode(source, entity));
    if ((dupeInfo?.userdata ?? "") !== userdata) this.#add("memory", node.displayName, "What it has saved with setUserdata()", () => this.#writeStarfall(source, { userdata }));
  }

  /** @param {Partial<import("../../libs/starfall_dupe.js").DupedStarfallChip>} changes what is not in there stays */
  #writeStarfall(target, changes) {
    openTable(target, getInfoPath(target)).starfall = writeStarfallChip({ userdata: "", ...readStarfallChip(target), ...changes });
  }

  #writeStarfallCode(target, entity) {
    const { files, mainFile } = entity;
    this.#writeStarfall(target, { files, mainFile });
    for (const kind of ["inputs", "outputs"]) {
      const ports = [...entity[kind]].filter(([name]) => kind === "inputs" || !entity.hasSpecialOutput(name));
      target[`_${kind}`] = [ports.map(([name]) => name), ports.map(([, { type }]) => toGameType(type))];
    }
  }

  #listSettings({ entity, known, node }) {
    const className = classOf(entity), { source } = known, fields = {}, names = [];
    const isWired = (input) => Boolean(input && this.world.getInputWire(entity.id, input));
    const [old, now] = [known.config, entity.getDupeSpawnData({ saveE2Vars: false }).config].map((config) => writeSettings({ className, config }, { isWired, isLegacy: isLegacyValue(source) }));
    for (const [name, value] of Object.entries(now)) {
      if (isSame(old[name], value)) continue;
      fields[name] = value;
      if (!name.startsWith("DT.") || !Object.hasOwn(now, name.slice(3))) names.push(name.split(".").pop());
    }
    if ((known.wireName ?? "") !== (entity.wireName ?? "")) names.push(entity.wireName ? `name "${entity.wireName}"` : "no name");
    const outputs = SPECIAL_OUTPUTS.filter((output) => entity.hasSpecialOutput(output.name) !== known.hasSpecialOutput(output));
    names.push(...outputs.map(({ name }) => `output ${name}`));
    if (!names.length) return;
    this.#add("settings", node.displayName, names.join(", "), () => {
      setFields(source, fields);
      this.#writeName(source, entity);
      for (const { name, gameName } of outputs) this.#writeOutput(source, gameName, entity.hasSpecialOutput(name));
    });
  }

  #writeName(target, { wireName }) {
    if (wireName) setFields(target, { "EntityMods.WireName": { name: wireName } });
    else if (target.EntityMods?.WireName) delete openTable(target, "EntityMods").WireName;
  }

  #writeOutput(target, gameName, isWanted) {
    const mods = openTable(target, "EntityMods"), mod = OUTPUT_MODS[gameName];
    if (isWanted) mods[mod] ??= [true];
    else delete mods[mod];
  }

  #listMemory({ entity, known, node }) {
    const className = classOf(entity), { dupeInfo } = known.record;
    if (className === DHDD) {
      const old = new Map(Object.entries(dupeInfo.DHDD.Memory).map(([cell, value]) => [Number(cell), value]).filter(([, value]) => value));
      const cells = new Set([...old.keys(), ...entity.memory.keys()]);
      const count = [...cells].filter((cell) => (old.get(cell) ?? 0) !== (entity.memory.get(cell) ?? 0)).length;
      if (count) this.#add("memory", node.displayName, `${plural(count, "cell")} changed`, () => this.#writeMemory(known.source, entity));
    } else if (className === DISC) {
      const [old, now] = [known.config, entity.config].map(normalizeDiscSettings);
      const isSameData = isSame(dupeInfo.sectors, packSectors(entity.memory));
      if (isSameData && isSame(old, now)) return;
      this.#add("memory", node.displayName, isSameData ? "Another kind of disc" : "Its data has changed", () => {
        this.#writeDisc(known.source, entity, old.color === now.color ? undefined : getPaint(now));
      });
    }
  }

  #writeMemory(target, { memory, allowWrite, rom }) {
    const cells = new Float64Array(Math.max(0, ...[...memory.keys()].map((cell) => cell + 1)));
    for (const [cell, value] of memory) cells[cell] = value;
    openTable(target, INFO);
    setDhddData(target, { cells, allowWrite, rom });
  }

  /** @param {string|null|undefined} color undefined: it stays, null: none */
  #writeDisc(target, { config, memory }, color) {
    const { Entities: { 1: disc } } = createDiscDupe({ name: "", settings: normalizeDiscSettings(config), color: color ?? null, memory });
    const { Model, Precision, IRadius, Skin } = disc, info = openTable(target, INFO);
    for (const key of Object.keys(info)) if (/^Disk(?:Data\d+|Memory)$/.test(key)) delete info[key];
    Object.assign(info, disc.EntityMods.WireDupeInfo);
    Object.assign(target, { Model, Precision, IRadius, Skin });
    if (color) target.EntityMods.colour = disc.EntityMods.colour;
    else if (color === null) delete target.EntityMods.colour;
  }

  #listGone() {
    for (const { index, name } of this.gone) this.#add("removed", name, "", () => this.#remove(index));
  }

  #remove(index) {
    const isIt = (other) => String(other) === index;
    delete this.entities[index];
    for (let i = this.constraints.length - 1; i >= 0; i--) {
      if (listEntries(this.constraints[i]?.Entity).some(([, end]) => isIt(end?.Index) && !end.World)) this.constraints.splice(i, 1);
    }
    for (const entity of Object.values(this.entities)) {
      if (isIt(entity.BuildDupeInfo?.DupeParentID)) delete entity.BuildDupeInfo.DupeParentID;
      if (isIt(entity.EntityMods?.SFLink?.link)) delete entity.EntityMods.SFLink.link;
      const info = getWireInfo(entity);
      if (!info) continue;
      if (listDupedWires(entity).some(([, wire]) => isIt(wire?.Src))) {
        openTable(entity, getInfoPath(entity)).Wires = Object.fromEntries(listDupedWires(entity).filter(([, wire]) => !isIt(wire?.Src)));
      }
      if (isIt(info.Socket?.Plug)) info.Socket.Plug = -1;
      for (const field of ["Transmitter", "Other"]) if (isIt(info[field])) delete info[field];
    }
    const head = this.dupe.HeadEnt, [first] = Object.keys(this.entities);
    if (head && isIt(head.Index) && first) head.Index = Number(first);
  }

  // --- What is new ----------------------------------------------------------------------

  #listNew() {
    if (!this.newOnes.length) return;
    for (const { entity, node, template } of this.newOnes) {
      this.groups.added.push({ title: node.displayName, note: template ? "A copy" : entity === node.entity ? "" : "A Constant Value with its text, output 1 is always 1 (Closed)", kind: entity.constructor.title });
    }
    this.#work.added.push(() => this.#addNew());
    const loose = new Set(this.newOnes.filter(({ entity }) => classOf(entity) !== DISC && !this.drives.has(entity.hostNodeId)).map(({ entity }) => entity.hostNodeId));
    for (const id of loose) {
      if (id) this.skipped.push({ title: this.world.nodes.get(id).displayName, note: "Welds of its new parts: the drive comes from the file, so you have to put them into it in the game" });
    }
  }

  #addNew() {
    // Plugs come last: what fits into a socket, and where it is then, depends on its model
    const order = [...this.newOnes].sort((a, b) => (classOf(a.entity) === PLUG) - (classOf(b.entity) === PLUG));
    for (const card of order) this.entities[card.index] = this.#createEntity(card);
    this.#place(order);
  }

  /** The card at the other end of a plug or of a socket. */
  #getPartner({ entity }) {
    return this.cards.get(entity.linkedPlugId ?? entity.linkedSocketId);
  }

  #createEntity(card) {
    const { entity, template } = card, className = classOf(entity), { config } = entity.getDupeSpawnData({ saveE2Vars: false });
    const target = template ? structuredClone(template) : { CollisionGroup: 0 };
    if (!template) {
      const { model, ...look } = getNewLook({ className, config }, this.entities[this.#getPartner(card)?.index]?.Model);
      target.Class = className;
      setFields(target, writeSettings({ className, config }, { isNew: true }));
      target.Model = model;
      Object.assign(openTable(target, "EntityMods"), createLook(look));
    } else setFields(target, writeSettings({ className, config }, { isLegacy: isLegacyValue(template) }));
    target.BuildDupeInfo = { IsNPC: false, IsVehicle: false };
    const info = openTable(target, getInfoPath(target));
    info.Wires = {};
    if (target.EntityMods.SFLink) delete target.EntityMods.SFLink;
    for (const field of ["Transmitter", "Other"]) delete info[field];
    if (info.Socket) info.Socket.Plug = -1;
    if (className === CHIP) this.#writeCode(target, entity);
    if (className === STARFALL_CHIP) {
      this.#writeStarfallCode(target, entity);
      this.#writeStarfall(target, { userdata: entity.userdata ?? "" });
    }
    if (className === DHDD) this.#writeMemory(target, entity);
    if (className === HYDRAULIC) target.MyId = Number(card.index); // without it the game cannot find what it pulls
    if (className === DISC) this.#writeDisc(target, entity, getPaint(normalizeDiscSettings(entity.config)));
    if (className !== CHIP) this.#writeName(target, entity);
    for (const { name, gameName } of SPECIAL_OUTPUTS) this.#writeOutput(target, gameName, entity.hasSpecialOutput(name));
    return target;
  }

  /**
   * @param {object} target @param {number[]} pos @param {number[]} [angles]
   * @param {boolean} [isLoose] may it move after the paste, as every disc? In the file that is "Frozen", as the game has frozen it only for the file
   */
  #setPlace(target, pos, angles = [0, 0, 0], isLoose = target.Class === DISC || Boolean(listEntries(target.PhysicsObjects)[0]?.[1]?.Frozen)) {
    target.PhysicsObjects = { 0: { Pos: formatPos(pos), Angle: formatAngles(angles), ...(isLoose ? { Frozen: true } : {}) } };
  }

  /** Where the new plates begin: beside the build, about as high as its lowest entity. */
  #findPlatePlace() {
    const spots = Object.values(this.entities).flatMap((entity) => readGamePlace(entity)?.pos ?? []).reduce((all, value, i) => {
      all[i % 3].push(value);
      return all;
    }, [[], [], []]);
    if (!spots[0].length) return [0, 0, 0];
    const [min, max] = [Math.min, Math.max].map((find) => spots.map((values) => values.reduce((a, b) => find(a, b))));
    return [max[0] + PLATE_DISTANCE, (min[1] + max[1]) / 2, min[2]];
  }

  /** Parts of a drive are only there together with it. */
  #isInScene({ scene, entity }) {
    return Boolean(scene && !entity.hostNodeId);
  }

  /** A new plate. @param {object} layout from layoutPlate() @param {number[]} pos of its middle @param {number[]|null} [angles] @returns {Stand} */
  #addPlate(layout, pos, angles = null) {
    const index = this.takeIndex();
    this.entities[index] = { Class: PLATE, Model: layout.model, CollisionGroup: 0, BuildDupeInfo: { IsNPC: false, IsVehicle: false }, EntityMods: createLook(PLATE_LOOK) };
    this.#setPlace(this.entities[index], pos, angles ?? undefined);
    this.dupe.HeadEnt ??= { Index: Number(index), Pos: "[0 0 0]", Z: angles ? 0 : PLATE_TOP };
    return { index, pos, matrix: angles && angleMatrix(angles), places: layout.places };
  }

  /** The plate of the circuit lies beside the build. That of the scene stands at its far edge, so that it hides nothing. @returns {Map<string, Stand>} by the ids of the items */
  #addPlates(items, sceneItems) {
    const stands = [], ground = this.#findPlatePlace();
    if (items.length) {
      const layout = layoutPlate(items);
      ground[0] += layout.height / 2;
      stands.push(this.#addPlate(layout, [...ground]));
      ground[0] -= layout.height / 2;
      ground[2] += layout.top + WALL_LIFT;
    }
    if (sceneItems.length) {
      const layout = layoutPlate(sceneItems, { isWall: true });
      stands.push(this.#addPlate(layout, add(ground, [0, 0, layout.height / 2]), WALL_ANGLES));
    }
    return new Map(stands.flatMap((stand) => [...stand.places.keys()].map((id) => [id, stand])));
  }

  #place(cards) {
    const items = [], sceneItems = [], groups = new Map(), own = new Set(cards);
    /** @param {boolean} [isUpright] it stands in the same way on both plates */
    const addItem = (id, node, box, isUpright = false) => {
      if (this.withScene && this.#isInScene(node)) {
        const { x, y, width } = node.scene;
        sceneItems.push({ x, y, width, height: width * SCENE_SHAPE, ...this.getSceneBox?.(node.id), id, box: isUpright ? toWallBox(box) : box });
      } else items.push({ ...CARD, ...node.position, ...this.getBox?.(node.id), id, box });
    };
    for (const card of cards) {
      const { entity, node, index } = card, hostId = entity.hostNodeId, partner = classOf(entity) === PLUG ? this.#getPartner(card) : null;
      if (partner) continue; // it goes into its socket
      if (this.drives.has(hostId)) continue;
      const host = hostId && this.world.nodes.get(hostId);
      if (host) {
        groups.set(hostId, [...(groups.get(hostId) ?? []), { card, pos: sub(entity.pos, host.entity.worldOrigin), angles: toTriple(entity.angles) }]);
        continue;
      }
      addItem(index, node, this.#getBoxOf(card, own));
    }
    for (const [hostId, parts] of groups) {
      const edges = [0, 1, 2].map((axis) => parts.map(({ pos }) => pos[axis]));
      const box = [...edges.map((values) => Math.min(...values) - PART_BOX), ...edges.map((values) => Math.max(...values) + PART_BOX)];
      addItem(hostId, this.world.nodes.get(hostId), box, true);
    }
    for (const [id, drive] of this.drives) {
      drive.addEntities(this.entities);
      addItem(id, this.world.nodes.get(id), drive.getBounds(), true);
    }

    const stands = this.#addPlates(items, sceneItems);
    const getPlace = (id) => {
      const { pos, matrix, places } = stands.get(id), place = places.get(id);
      return matrix ? localToWorld(pos, matrix, place) : add(pos, place);
    };
    for (const { index, entity } of cards) {
      const stand = stands.get(index), className = classOf(entity);
      if (!stand) continue;
      // In the circuit its beam goes to the right at 0 degrees, and that is to the left on the plate
      const angles = className === TRANSFERER ? [90, entity.config.direction + 90, 0] : [0, 0, 0], { matrix } = stand;
      // A disc would fall down from a plate that stands
      if (matrix) this.#setPlace(this.entities[index], getPlace(index), matrixAngles(angleMatrix(angles).map((axis) => localToWorld([0, 0, 0], matrix, axis))), false);
      else this.#setPlace(this.entities[index], getPlace(index), angles);
      // A disc has to come off, a plug goes into sockets, and a player wants to put screens and keyboards somewhere else. They stay frozen
      if (![DISC, PLUG, KEYBOARD].includes(className) && !entity.constructor.isScreen) this.#weld(index, stand.index);
    }
    for (const [hostId, parts] of groups) for (const { card, pos, angles } of parts) this.#setPlace(this.entities[card.index], add(getPlace(hostId), pos), angles);
    for (const [id, drive] of this.drives) this.#placeDrive(drive, getPlace(id), stands.get(id).index);
    for (const card of cards) {
      const { entity } = card, partner = this.#getPartner(card);
      if (classOf(entity) === PLUG && partner) this.#plugIn(card, partner);
      else if (classOf(entity) === SOCKET && partner && !own.has(partner)) this.#plugIn(partner, card);
    }
    for (const rope of this.world.cables.getAll()) this.#addRope(rope.ents.map(({ id }) => this.cards.get(id)), getRopeColor(rope));
  }

  /** The box of a new entity, of a socket together with the new plug in it. */
  #getBoxOf(card, own) {
    const { Model } = this.entities[card.index], box = getModelBox(Model), partner = classOf(card.entity) === SOCKET ? this.#getPartner(card) : null;
    if (!partner || !own.has(partner)) return box;
    const place = getLinkPlace(Model), plug = getModelBox(this.entities[partner.index].Model);
    return box.map((edge, i) => (i < 3 ? Math.min : Math.max)(edge, plug[i] + place[i % 3]));
  }

  /** @param {DriveBuilder} drive @param {number[]} origin of the drive in the game @param {string} plateIndex */
  #placeDrive(drive, origin, plateIndex) {
    const old = new Set([...this.known.values()].map(({ index }) => index));
    for (const [index, { pos, angles, isLoose = false }] of drive.getPlaces()) {
      if (!old.has(index)) this.#setPlace(this.entities[index], add(origin, pos), angles, isLoose);
    }
    this.constraints.push(...drive.getConstraints());
    if (drive.baseIndex) this.#weld(drive.baseIndex, plateIndex);
  }

  /** The rope of a cable is only there to look at: its plugs get wires, as in the game. */
  #addRope(ends, color) {
    if (!ends.every(Boolean) || ends.every(({ known }) => known)) return;
    const points = ends.map(({ index }) => getCablePlace(this.entities[index].Model)), [LPos1, LPos2] = points.map(formatPos);
    const [first, second] = ends.map(({ index }, i) => {
      const { pos, angles } = readGamePlace(this.entities[index]);
      return localToWorld(pos, angleMatrix(angles), points[i]);
    });
    this.constraints.push({
      Type: "Rope", Entity: ends.map(({ index }, i) => ({ Index: Number(index), Bone: 0, LPos: [LPos1, LPos2][i] })), LPos1, LPos2,
      length: getLength(sub(first, second)), addlength: ROPE_SLACK, forcelimit: 0, width: 1, material: "cable/cable2", rigid: false, color
    });
  }

  #weld(first, second) {
    this.constraints.push({
      Type: "Weld", Entity: [first, second].map((index) => ({ Index: Number(index), Bone: 0 })), forcelimit: 0, nocollide: true, deleteonbreak: false
    });
  }

  // --- Connections ----------------------------------------------------------------------

  /** Is only a rope at this entity, or nothing at all? Otherwise moving it alone would tear it out of the build. */
  #isFree(index) {
    return !this.constraints.some(({ Type, Entity }) => Type !== "Rope" && listEntries(Entity).some(([, end]) => String(end?.Index) === index))
      && !Object.hasOwn(this.entities[index].BuildDupeInfo ?? {}, "DupeParentID");
  }

  #plugIn(plug, socket) {
    const [plugEntity, socketEntity] = [this.entities[plug.index], this.entities[socket.index]];
    openTable(socketEntity, `${INFO}.Socket`).Plug = Number(plug.index);
    const place = readGamePlace(socketEntity);
    if (!place || (plugEntity.PhysicsObjects && !this.#isFree(plug.index))) return;
    this.#setPlace(plugEntity, localToWorld(place.pos, angleMatrix(place.angles), getLinkPlace(socketEntity.Model)), place.angles);
  }

  #unplug(socketIndex, plugIndex) {
    openTable(this.entities[socketIndex], `${INFO}.Socket`).Plug = -1;
    const isWeld = ({ Type, Entity }) => Type === "Weld" && [socketIndex, plugIndex].every((index) => listEntries(Entity).some(([, end]) => String(end?.Index) === index));
    for (let i = this.constraints.length - 1; i >= 0; i--) if (isWeld(this.constraints[i])) this.constraints.splice(i, 1);
    const plug = this.entities[plugIndex], place = plug && readGamePlace(plug);
    if (place && this.#isFree(plugIndex)) this.#setPlace(plug, add(place.pos, [0, 0, UNPLUGGED_HEIGHT]), place.angles);
  }

  #listLinks() {
    for (const card of this.cards.values()) {
      const { entity, known, node } = card, link = LINKS[classOf(entity)];
      if (!link) continue;
      const { info = INFO, field, none, getId } = link, other = this.cards.get(getId(entity)), isPlug = classOf(entity) === SOCKET;
      const oldId = field.split(".").reduce((table, key) => table?.[key], known?.record.dupeInfo), old = this.known.get(oldId);
      if ((other?.known?.record.id ?? other?.index) === oldId) continue;
      // What goes away or is new takes its connections along
      if (!other && this.gone.includes(old)) continue;
      const write = () => {
        if (isPlug) {
          if (old && this.entities[old.index]) this.#unplug(card.index, old.index);
          if (other) this.#plugIn(other, card);
          return;
        }
        const at = field.lastIndexOf("."), table = openTable(this.entities[card.index], at < 0 ? info : `${info}.${field.slice(0, at)}`);
        if (other) table[field.slice(at + 1)] = Number(other.index);
        else if (none === undefined) delete table[field.slice(at + 1)];
      };
      if (!known || (other && !other.known)) {
        // #place() has put new plugs into their sockets
        if (!isPlug || (known && old)) this.#work.added.push(write);
        continue;
      }
      const from = old && this.cards.get([...this.cards].find(([, one]) => one.known === old)?.[0])?.node.displayName;
      this.#add("wires", other ? `${other.node.displayName} → ${node.displayName}` : `${from} → ${node.displayName}`,
        isPlug ? (other ? "Plugged in" : "Unplugged") : other ? "Connected" : "Not connected any more", write);
    }
  }

  /** How the wires of this dupe look, as most of them do. */
  #getWireLook() {
    const wires = Object.values(this.entities).flatMap((entity) => listDupedWires(entity).map(([, wire]) => wire));
    const looks = Map.groupBy(wires.filter((wire) => typeof wire?.Material === "string"), ({ Width, Material }) => `${Width} ${Material}`);
    const [usual] = [...looks.values()].sort((a, b) => b.length - a.length)[0] ?? [USUAL_WIRE];
    return Object.fromEntries(Object.entries({ ...USUAL_WIRE, Material: usual.Material, Width: usual.Width }).filter(isDefined));
  }

  /** @returns {(first: object, second: object) => boolean} do these cards have a cable in the file? */
  #createCableFinder() {
    const others = new Map(this.cables.flatMap(([first, second]) => [[first, second], [second, first]]));
    return (first, second) => Boolean(first?.known && second?.known) && others.get(first.known.record.id) === second.known.record.id;
  }

  /** Cables of the file that the user has taken away, while both plugs are still there: their ropes go too. */
  #listGoneCables(isOwnCable) {
    const cards = [...this.cards.values()], ropes = this.world.cables;
    for (const [i, first] of cards.entries()) {
      const second = first.known && cards.slice(i + 1).find((card) => isOwnCable(first, card));
      if (!second || ropes.getOther(first.entity.id) === second.entity) continue;
      this.#add("wires", `${first.node.displayName} – ${second.node.displayName}`, "Cable removed", () => {
        const ends = [first.index, second.index].sort().join();
        const isIt = ({ Type, Entity }) => Type === "Rope" && listEntries(Entity).map(([, end]) => String(end?.Index)).sort().join() === ends;
        for (let k = this.constraints.length - 1; k >= 0; k--) if (isIt(this.constraints[k])) this.constraints.splice(k, 1);
      });
    }
  }

  #listWires() {
    const cards = this.cards, look = this.#getWireLook(), byKnownId = new Map([...cards.values()].filter(({ known }) => known).map((card) => [card.known.record.id, card]));
    // A new card stands for its cord too
    const findEnd = (id) => cards.get(id) ?? cards.get(this.world.cables.getCordPlug(id)?.id);
    // Names of ports as the game has them, they can begin with a small letter there
    const inputNames = new Map(), outputNames = new Map();
    for (const [index, entity] of Object.entries(this.entities)) {
      for (const [name, wire] of listDupedWires(entity)) {
        inputNames.set(`${index} ${normalizePortName(name)}`, name);
        if (wire?.SrcId !== undefined) outputNames.set(`${wire.Src} ${normalizePortName(wire.SrcId)}`, String(wire.SrcId));
      }
    }
    const isOwnCable = this.#createCableFinder();
    const old = new Map(this.wires.map((wire) => [`${wire.toId} ${wire.toPort}`, wire])), kept = new Set();
    const describe = (from, output, to, input) => `${from.node.displayName}: ${output} → ${to.node.displayName}: ${input}`;
    const getOutputName = ({ entity, index, original = index, known, template }, port) => {
      if (classOf(entity) !== VALUE) return outputNames.get(`${original} ${port}`) ?? port;
      // The user gives names to the outputs of a constant value, the game only has numbers
      const number = entity.config.values.findIndex(({ name }) => normalizePortName(name) === port) + 1;
      return isLegacyValue(known?.source ?? template) ? `Value${number}` : String(number);
    };
    const isSameOutput = (from, port, before) => (classOf(from.entity) === VALUE && !from.entity.hasSpecialOutput(port) ? normalizePortName(getOutputName(from, port)) : port) === before.fromPort;
    // A copy has the names of its original
    const getName = (to, port) => inputNames.get(`${to.original ?? to.index} ${port}`) ?? port;

    /** Only wires that are new or go somewhere else get here, so they have the colors of the canvas. isRope: there is a rope to look at, the wire is hidden */
    const createWriter = (Src, SrcId, { entity, index: own }, port, name, Color, isRope) => {
      const { index, input } = this.drives.get(entity.hostNodeId)?.getInput(entity, port) ?? { index: own, input: name };
      return () => {
        const wires = openTable(this.entities[index], `${getInfoPath(this.entities[index])}.Wires`);
        wires[input] = { StartPos: "[0 0 0]", ...look, ...wires[input], Color, Src: Number(Src), SrcId, SrcPos: "[0 0 0]", Path: [], ...(isRope ? { Width: 0 } : {}) };
      };
    };
    const ropeColors = new Map(this.world.cables.getAll().flatMap((rope) => rope.ents.map(({ id }) => [id, getRopeColor(rope)])));
    // isRope: the wires of a cable, which are only in the game
    const wires = [...this.world.wires.values(), ...[...this.world.cables.getWires()].map((wire) => ({ ...wire, color: ropeColors.get(wire.fromId), isRope: true }))];
    for (const { fromId, fromPort, toId, toPort, color, isRope } of wires) {
      const [from, to] = [fromId, toId].map(findEnd), source = this.world.entities.get(fromId); // not from.entity if it has a cord
      const isCustom = source.constructor.isContraption || source.constructor.customPorts?.includes(fromPort);
      const drive = isCustom && to && (this.drives.get(fromId) ?? this.drives.get(source.hostNodeId));
      if (to && isCustom && !drive) {
        this.skipped.push({ title: `${this.world.nodes.get(fromId).displayName}: ${fromPort} → ${to.node.displayName}: ${toPort}`, note: "The game has no such output" });
        continue;
      }
      if (!to || !(from || drive)) continue;
      const key = to.known ? `${to.known.record.id} ${toPort}` : "", before = old.get(key);
      if (before) kept.add(key);
      else if (isRope && isOwnCable(from, to)) continue; // the player has not wired all of its ports
      if (before && from?.known?.record.id === before.fromId && isSameOutput(from, fromPort, before)) continue;
      const isSpecial = source.hasSpecialOutput(fromPort);
      const { index, output } = drive ? drive.getConstant(source, fromPort)
        : { index: from.index, output: isSpecial ? toGameName(source, fromPort) : getOutputName(from, fromPort) };
      const writeWire = createWriter(index, output, to, toPort, getName(to, toPort), color ?? toRgb(getWireColor(source.outputs.get(fromPort)?.type)), Boolean(color));
      const write = () => {
        if (isSpecial) this.#writeOutput(this.entities[index], output, true);
        writeWire();
      };
      if (!from?.known || !to.known) this.#work.added.push(write);
      else {
        const last = before && byKnownId.get(before.fromId);
        this.#add("wires", describe(from, fromPort, to, toPort), last ? `Was ${last.node.displayName}: ${before.fromPort}` : "New", write);
      }
    }

    this.#listGoneCables(isOwnCable);
    for (const [key, { fromId, fromPort, toId, toPort }] of old) {
      const [from, to] = [fromId, toId].map((id) => byKnownId.get(id));
      // Without both of its ports it could not be here from the start: a chip that does not compile has no ports
      if (kept.has(key) || !from || !to || (classOf(from.entity) !== VALUE && !from.entity.outputs.has(fromPort)) || !to.entity.inputs.has(toPort)) continue;
      this.#add("wires", describe(from, fromPort, to, toPort), "Removed", () => {
        delete openTable(this.entities[to.index], `${getInfoPath(this.entities[to.index])}.Wires`)[getName(to, toPort)];
      });
    }
  }
}

/**
 * What the user has changed in a circuit since it was a dupe.
 * @param {import("../circuit_world.js").CircuitWorld} world
 * @param {import("./dupe_file.js").DupeFile|null} file null: the whole circuit is new
 * @param {object} [boxes] where things are, in pixels of the canvas or of the scene
 * @param {(id: string) => { x: number, y: number, width: number, height: number }} [boxes.getBox] of a card on the canvas
 * @param {(id: string) => { x: number, y: number, width: number, height: number }} [boxes.getSceneBox] of a node in the scene
 * @returns {DupeChanges}
 */
export const listDupeChanges = (world, file, boxes = {}) => new CircuitExport(world, file, boxes).list();
