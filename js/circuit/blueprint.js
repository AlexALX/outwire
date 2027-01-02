// Blueprint (dupe) save/load for the circuit world, modelled on GMod's
// duplicator: this module only stores what every entity has (id, class)
// plus the world-level wires, constraints, boards and camera. What is saved of a node ("node"
// in a record: position, name, ...) is decided by CircuitNode, and everything
// else by the entity class itself through the BaseEntity dupe hooks
// (getDupeSpawnData / dupeSpawnOptions / buildDupeInfo / applyDupeInfo /
// finishDupePaste / onDupeFinished), the same way Wiremod entities override
// BuildDupeInfo and ApplyDupeInfo.

import { normalizeBlueprintInfo } from "./blueprint_file.js";
import { packDupeFile, unpackDupeFile } from "./dupe/dupe_file.js";
import { exportMarks, MARK_LISTS } from "./scene_marks.js";
import { getColor, setColor } from "../world/entity_methods.js";
import { parseHexColor } from "../libs/hex_color.js";

const getList = (list) => (Array.isArray(list) ? list : []);
const getRecords = (list) => getList(list).filter((item) => item && typeof item === "object");

/** How far the user can zoom the canvas: a whole computer has to fit, and values have to stay readable. */
const ZOOM_LIMITS = Object.freeze({ min: 0.05, max: 4 });

export const clampZoom = (zoom) => Math.max(ZOOM_LIMITS.min, Math.min(ZOOM_LIMITS.max, zoom));

/** @returns {{ x: number, y: number, width: number, height: number }|null} */
function normalizeSeen(seen) {
  const [x, y, width, height] = ["x", "y", "width", "height"].map((key) => Number(seen?.[key] ?? NaN));
  return [x, y, width, height].every(Number.isFinite) && width > 0 && height > 0 ? { x, y, width, height } : null;
}

/**
 * Cards that were open in windows of their own. All in pixels, width, height: of the page then. items: from the lowest to the highest, size:
 * how wide it was, big: it filled the page.
 * @typedef {{ width: number, height: number, items: { id: string, x: number, y: number, size: number, big?: true }[] }} ShownWindows
 */

/** @returns {ShownWindows|null} */
function normalizeWindows(raw) {
  const read = (source, keys) => {
    const values = keys.map((key) => Number(source?.[key] ?? NaN));
    return values.every(Number.isFinite) ? Object.fromEntries(keys.map((key, i) => [key, Math.round(values[i])])) : null;
  };
  const page = read(raw, ["width", "height"]);
  if (!page || page.width <= 0 || page.height <= 0 || !Array.isArray(raw.items)) return null;
  const items = raw.items.flatMap((item) => {
    const box = read(item, ["x", "y", "size"]);
    return box && box.size > 0 && typeof item.id === "string" ? [{ id: item.id, ...box, ...(item.big === true ? { big: true } : {}) }] : [];
  });
  return items.length ? { ...page, items } : null;
}

/**
 * Where the canvas was, x, y and k: its transform, seen: which part of the circuit could be seen there. The transform alone only says
 * something on a page of the same size. scene: it was the scene that could be seen, and not the canvas.
 * windows: ShownWindows.
 */
function normalizeCamera(src) {
  if (!src || typeof src !== "object") return null;

  const x = Number(src.x);
  const y = Number(src.y);
  const k = Number(src.k);

  if (!Number.isFinite(x) && !Number.isFinite(y) && !Number.isFinite(k)) {
    return null;
  }

  const seen = normalizeSeen(src.seen), windows = normalizeWindows(src.windows);
  return {
    x: Number.isFinite(x) ? x : 0,
    y: Number.isFinite(y) ? y : 0,
    k: Number.isFinite(k) && k > 0 ? clampZoom(k) : 1,
    ...(seen ? { seen } : {}),
    ...(src.scene === true ? { scene: true } : {}),
    ...(windows ? { windows } : {})
  };
}

export function exportBlueprintCamera(view) {
  const t = view?.area?.area?.transform;
  const k = Number(t?.k);
  const seen = normalizeSeen(view?.getViewportWorldRect?.()), windows = normalizeWindows(view?.getShownWindows?.());
  return {
    x: Number.isFinite(Number(t?.x)) ? Number(t.x) : 0,
    y: Number.isFinite(Number(t?.y)) ? Number(t.y) : 0,
    k: Number.isFinite(k) && k > 0 ? k : 1,
    ...(seen ? { seen: Object.fromEntries(Object.entries(seen).map(([key, value]) => [key, Math.round(value)])) } : {}),
    ...(view?.isSceneShown ? { scene: true } : {}),
    ...(windows ? { windows } : {})
  };
}

/** The ids of entities that are inside of a CD Drive and have no card of their own: its parts and its disc. @param {object[]} records */
export const getHostedIds = (records) => new Set(records.flatMap(({ dupeInfo }) => [...(dupeInfo?.parts ?? []), dupeInfo?.disc ?? []].flat()));

/**
 * What is known of a blueprint, nothing else.
 * @param {string|object} blueprint the object or its JSON
 * @returns {{ info: object, camera: object|null, entities: object[], wires: object[], constraints: object[], boards: object[], labels: object[], panels: object[], arrange?: true|string[], dupe?: object }}
 *   it fails if this is no blueprint. arrange: its cards, or those with these ids, have no good places yet, see dupe_circuit.js. dupe: see packDupeFile()
 */
export function readBlueprint(blueprint) {
  let data = blueprint;
  if (typeof blueprint === "string") {
    try {
      data = JSON.parse(blueprint);
    } catch (err) {
      throw new Error("This is not a blueprint", { cause: err });
    }
  }
  const entities = getRecords(data?.entities), boards = getRecords(data?.boards);
  const marks = MARK_LISTS.map((list) => [list, getRecords(data?.[list])]);
  if (!entities.length && !boards.length && !marks.some(([, records]) => records.length)) throw new Error("There is no circuit in it");
  return {
    info: normalizeBlueprintInfo(data.info),
    camera: normalizeCamera(data.camera),
    entities,
    wires: getList(data.wires),
    constraints: getList(data.constraints),
    boards,
    ...Object.fromEntries(marks),
    ...(data.arrange === true || Array.isArray(data.arrange) ? { arrange: data.arrange } : {}),
    ...(typeof data.dupe?.data === "string" ? { dupe: data.dupe } : {})
  };
}

/**
 * The color that E2 has given to an entity, as the game saves it with "colour". Null: it has the one of its node or the usual one, or
 * it makes its color by itself, as a chip with an error does.
 */
function getSavedColor({ entity, color }) {
  if (entity.constructor.hasOwnColor || entity.error) return null;
  const now = getColor(entity), others = [{ r: 255, g: 255, b: 255 }, ...(color ? [parseHexColor(color)] : [])];
  return now.a === 255 && others.some(({ r, g, b }) => r === now.r && g === now.g && b === now.b) ? null : { ...now };
}

/**
 * Record of a node and of the entity in it.
 * @param {import("./circuit_node.js").CircuitNode} node
 * @param {object} [options] dupe options passed to the entity hooks:
 *   saveE2Vars (default true) - E2 chips save their variables (Wiremod "_vars").
 */
export function exportBlueprintNode(node, options = {}) {
  const { entity } = node;
  const spawnData = entity.getDupeSpawnData?.(options) ?? { config: { ...(entity.config ?? {}) } };
  const dupeInfo = entity.buildDupeInfo?.(options) ?? null;
  const color = getSavedColor(node);
  return {
    id: entity.id,
    className: entity.className,
    node: node.getSavedProps(),
    ...spawnData,
    ...(color ? { color } : {}),
    ...(dupeInfo ? { dupeInfo } : {})
  };
}

/**
 * Ropes, as the duplicator of the game saves all constraints. The other ones are welds of a CD Drive or a CD Lock here,
 * which make them again by themselves.
 * @param {Set<string>|null} [ids] only those between these entities, null: all
 */
export function exportConstraints(world, ids = null) {
  return (world?.cables?.getAll() ?? [])
    .map(({ type, ents, color, length }) => ({ type, entities: ents.map(({ id }) => id), color, length }))
    .filter(({ entities }) => !ids || entities.every((id) => ids.has(id)));
}

/** Records of boards, see boards.js. What lies on them is not in it. */
export const exportBoards = (boards) => boards.map((board) => ({ id: board.id, ...board.getProps() }));

/**
 * Whole world as a blueprint object (JSON-serializable).
 * @param {object} [options]
 *   info: { name, author, version } (all optional), stored as "info".
 *   withDupe: false: without the AdvDupe2 file that it was made of.
 *   saveE2Vars, ...: dupe options for the entities (see exportBlueprintNode).
 */
export function exportBlueprint(world, { view = null, info = null, withDupe = true, ...dupeOptions } = {}) {
  const cleanInfo = normalizeBlueprintInfo(info);
  const constraints = exportConstraints(world);
  const boards = exportBoards(world?.boards?.getAll() ?? []);
  return {
    ...(Object.keys(cleanInfo).length > 0 ? { info: cleanInfo } : {}),
    camera: exportBlueprintCamera(view),
    entities: Array.from(world?.nodes?.values?.() ?? []).map((node) =>
      exportBlueprintNode(node, dupeOptions)
    ),
    wires: Array.from(world?.wires?.values?.() ?? []),
    ...(constraints.length ? { constraints } : {}),
    ...(boards.length ? { boards } : {}),
    ...exportMarks(world),
    ...(withDupe && world?.dupeFile ? { dupe: packDupeFile(world.dupeFile) } : {})
  };
}

async function applyCamera(view, camera) {
  if (!view || !camera) return;

  const areaInst = view.area?.area;
  const transform = areaInst?.transform;

  if (areaInst && transform) {
    transform.x = camera.x;
    transform.y = camera.y;
    transform.k = camera.k;
    if (typeof areaInst.update === "function") {
      areaInst.update();
    }
    if (typeof view.area?.emit === "function") {
      await view.area.emit({ type: "zoomed", data: { zoom: camera.k } });
      await view.area.emit({ type: "translated", data: { position: { x: camera.x, y: camera.y } } });
    }
  } else if (typeof view.area?.translate === "function" && typeof view.area?.zoom === "function") {
    await view.area.translate(camera.x, camera.y);
    await view.area.zoom(camera.k, 0, 0);
  }

  if (typeof view._scheduleRedrawWires === "function") {
    view._scheduleRedrawWires();
  } else {
    view.redrawWires?.();
  }
}

/**
 * @param {object} [options]
 *   clearExisting: false: it is pasted into the circuit that is there.
 *   keepNumbers: the entities were removed and come back, with the numbers in "entIndex" of their records. Their
 *     wires and plugs ("plugLinks", only here) may also lead to entities that are still there.
 *   onCleared: is called and waited for when nothing old is left and before anything is spawned.
 *   onProgress: (done, total) => Promise, the same after each step. A big circuit takes seconds, the page can be drawn meanwhile.
 * @returns {Promise<object>} idMap: ids of the new entities by those in the blueprint, boards, marks: the same for the new boards
 *   and for the labels and panels of the scene
 */
export async function importBlueprint(
  world,
  blueprint,
  { clearExisting = true, view = null, keepNumbers = false, onCleared = null, onProgress = null } = {}
) {
  const data = typeof blueprint === "string" ? JSON.parse(blueprint) : blueprint;
  if (!data || typeof data !== "object") {
    throw new Error("Invalid blueprint JSON");
  }

  const records = getRecords(data.entities);
  const camera = normalizeCamera(data.camera);

  // Remove the current world before spawning the blueprint.
  if (clearExisting) {
    for (const wireId of Array.from(world.wires.keys())) {
      world.disconnect?.(wireId);
    }
    const removals = Array.from(world.entities.keys()).map((entityId) =>
      Promise.resolve(world.removeEntity(entityId))
    );
    await Promise.allSettled(removals);
    for (const { id } of world.boards.getAll()) world.boards.remove(id);
    for (const list of MARK_LISTS) for (const { id } of world[list].getAll()) world[list].remove(id);
    await view?.syncConnectionsFromWorld?.();
  }

  // A circuit has one AdvDupe2 file at most: the way back into the game starts with it
  if (clearExisting || !world.dupeFile) world.setDupeFile(unpackDupeFile(data.dupe));

  // Restore the camera (pan + zoom) before anything is spawned, so nodes,
  // wires and chip UIs are created and laid out in the final viewport.
  await applyCamera(view, camera);
  await onCleared?.();

  const boardRecords = getList(data.boards);
  const boards = new Map(boardRecords.map((record) => [record?.id, world.boards.add(record ?? {})]));
  // What was copied without its board stands on whatever is there now
  for (const { id, board } of boards.values()) {
    if (typeof board === "string") world.boards.change(id, { board: boards.get(board)?.id });
  }
  const marks = new Map(MARK_LISTS.flatMap((list) => (
    getList(data[list]).map((record) => [record?.id, world[list].add(record)])
  )));
  const getNodeProps = ({ node }) => (keepNumbers ? node : { ...node, board: boards.get(node?.board)?.id });

  const idMap = new Map();
  const errors = [];
  // Entities created by this paste, in blueprint order, with their records.
  const pasted = [];

  let done = 0;
  const finishStep = () => onProgress?.(done += 1, 2 * records.length); // each entity is spawned and finished

  // Phase 1: spawn every entity from its record (Wiremod: MakeWireEnt + Setup).
  for (const item of records) {
    const { className } = item;
    if (!className) continue;

    const Cls = world.entityClasses?.get?.(className);
    const spawnOptions = Cls?.dupeSpawnOptions
      ? Cls.dupeSpawnOptions(item)
      : { config: { ...(item.config ?? {}) } };

    if (world.getSingle(className)) {
      errors.push({ className, error: `There can be only one: ${Cls.title}` });
      await finishStep();
      await finishStep(); // nothing is left to do for it
      continue;
    }

    try {
      const entity = await world.spawnEntity(className, {
        ...spawnOptions,
        ...(keepNumbers ? { oldIndex: item.entIndex } : {}),
        node: getNodeProps(item)
      });

      if (item.color) setColor(entity, item.color.r, item.color.g, item.color.b, item.color.a);

      if (item.id != null) {
        idMap.set(String(item.id), entity.id);
      }
      pasted.push({ entity, record: item });
    } catch (err) {
      errors.push({ className, error: err?.message || String(err) });
    }
    await finishStep();
  }

  // Only entities created by this paste resolve: another circuit has the same ids. Those that come
  // back also find the ones that were not removed.
  const getNewId = (rawId) => idMap.get(String(rawId)) ?? (keepNumbers ? rawId : null);
  // Like GetEntByID in Wiremod
  const getEntByID = (rawId) => (rawId == null ? null : world.entities.get(getNewId(rawId)) ?? null);

  // Constraints come before the state of the entities, as in Advanced Duplicator 2
  for (const { type, entities, ...fields } of data.constraints ?? []) {
    const [ent1, ent2] = entities.map(getEntByID);
    if (type === "Rope" && ent1 && ent2) world.cables.connect(ent1.id, ent2.id, fields);
  }

  // Phase 2: per-entity state and links to other pasted entities
  // (Wiremod: ENT:ApplyDupeInfo from PostEntityPaste).
  for (const { entity, record } of pasted) {
    try {
      entity.applyDupeInfo?.(record.dupeInfo ?? null, { world, record, getEntByID });
    } catch (err) {
      errors.push({ entityId: entity.id, error: err?.message || String(err) });
    }
  }

  // Phase 3: wires (world-level, the same for every entity class).
  for (const { fromId: rawFrom, fromPort, toId: rawTo, toPort } of getRecords(data.wires)) {
    const fromId = getNewId(rawFrom);
    const toId = getNewId(rawTo);

    if (!fromId || !toId || !fromPort || !toPort) continue;
    if (!world.entities.has(fromId) || !world.entities.has(toId)) continue;

    world.connect?.(fromId, fromPort, toId, toPort);
  }

  // Undo also puts back plugs whose sockets were there all the time. In a file the sockets have them in their dupeInfo.
  for (const { socketId, plugId } of keepNumbers ? getList(data.plugLinks) : []) {
    const [socket, plug] = [socketId, plugId].map(getEntByID);
    if (socket && plug) world.linkPlug?.(socket.id, plug.id);
  }

  // Phase 4: work that needs the whole circuit, e.g. chips run their duped()
  // pass only now, so they see wired inputs (wirelinks, plug values) instead
  // of defaults. Wires are propagated after each entity so outputs set by one
  // chip reach the chips after it.
  world.propagateWires?.();
  const rebuildNodes = [];
  for (const { entity, record } of pasted) {
    let result = null;
    try {
      result = await entity.finishDupePaste?.({ world, record });
    } catch (err) {
      result = { error: err?.message || String(err) };
    }
    if (result?.error) {
      errors.push({ entityId: entity.id, error: result.error });
    }
    if (result?.rebuildNode) {
      rebuildNodes.push(entity);
    }
    world.propagateWires?.();
    await finishStep();
  }

  // Phase 5: the paste is complete (Wiremod: AdvDupe_FinishPasting), e.g.
  // chips run once more with dupefinished() = 1.
  for (const { entity, record } of pasted) {
    let result = null;
    try {
      result = entity.onDupeFinished?.({ world, record, entities: pasted.map((item) => item.entity) });
    } catch (err) {
      result = { error: err?.message || String(err) };
    }
    if (result?.error) {
      errors.push({ entityId: entity.id, error: result.error });
    }
    world.propagateWires?.();
  }

  for (const entity of rebuildNodes) {
    await view?.rebuildEntityNode?.(entity);
  }

  world.propagateWires?.();
  await view?.syncConnectionsFromWorld?.();
  view?.refreshReadouts?.();
  if (typeof view?._scheduleRedrawWires === "function") {
    view._scheduleRedrawWires();
  } else {
    view?.redrawWires?.();
  }

  return { importedCount: idMap.size, errors, camera, idMap, boards, marks, info: normalizeBlueprintInfo(data.info) };
}