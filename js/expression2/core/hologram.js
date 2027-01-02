// js/expression2/core/hologram.js
// Port of hologram.lua. Holograms are in the world with their place, their parent and their limits, but nobody sees them. So functions for what is only
// seen (clips, shading, who sees it) only check their hologram. Models have neither bones nor animations here.

import { registerFunction } from "./init.js";
import { removeEntity } from "./entity.js";
import { getChipOwner } from "./selfaware.js";
import { clampToMap, isValidEntity } from "../../world/entities.js";
import { getColor, getSize, setAngles, setColor, setLocalAngles, setLocalPos, setPos } from "../../world/entity_methods.js";
import { HOLOGRAM_CLASS, isModel, setModel, spawnEntity } from "../../world/spawned.js";
import { toTriple } from "../../libs/transform.js";
import { toE2Array } from "../../wire/wirelib.js";

// Names of models in the folder models/holograms/ of Wiremod
const MODELS = (
  "cone cplane cube cylinder hq_cone hq_cylinder hq_dome hq_hdome hq_hdome_thick hq_hdome_thin hq_icosphere hq_sphere hq_torus hq_torus_thick "
  + "hq_torus_thin hq_torus_oldsize hq_tube hq_tube_thick hq_tube_thin hq_stube hq_stube_thick hq_stube_thin icosphere icosphere2 icosphere3 plane prism "
  + "pyramid sphere sphere2 sphere3 tetra torus torus2 torus3 rcube rcube_thick rcube_thin hq_rcube hq_rcube_thick hq_rcube_thin rcylinder "
  + "rcylinder_thick rcylinder_thin hq_rcylinder hq_rcylinder_thick hq_rcylinder_thin hq_cubinder hexagon octagon right_prism"
).split(" ");
// Old and short names
const OTHER_NAMES = {
  dome: "hq_dome", dome2: "hq_hdome", hqcone: "hq_cone", hqcylinder: "hq_cylinder", hqcylinder2: "hq_cylinder", hqicosphere: "hq_icosphere",
  hqicosphere2: "hq_icosphere", hqsphere: "hq_sphere", hqsphere2: "hq_sphere", hqtorus: "hq_torus_oldsize", hqtorus2: "hq_torus_oldsize",
  hqhdome: "hq_hdome", hqhdome2: "hq_hdome_thin", hqhdome3: "hq_hdome_thick", hqtorus3: "hq_torus_thick", hqtube: "hq_tube", hqtube2: "hq_tube_thin",
  hqtube3: "hq_tube_thick", hqstube: "hq_stube", hqstube2: "hq_stube_thin", hqstube3: "hq_stube_thick", hqrcube: "hq_rcube", hqrcube2: "hq_rcube_thick",
  hqrcube3: "hq_rcube_thin", hqrcylinder: "hq_rcylinder", hqrcylinder2: "hq_rcylinder_thin", hqrcylinder3: "hq_rcylinder_thick", hqcubinder: "hq_cubinder"
};
const MODEL_LIST = new Map([...MODELS.map((name) => [name, name]), ...Object.entries(OTHER_NAMES)].map(([name, file]) => [name, `models/holograms/${file}.mdl`]));
const MODEL_PATHS = new Set(MODEL_LIST.values());

const CONVARS = Object.freeze({
  wire_holograms_max: 250, wire_holograms_spawn_amount: 15, wire_holograms_burst_amount: 80, wire_holograms_burst_delay: 10, wire_holograms_max_clips: 5,
  wire_holograms_modelany: 0, wire_holograms_size_max: 50
});
const BONEMERGE_FLAGS = 1 | 128; // EF_BONEMERGE and EF_BONEMERGE_FASTCULL
const MAX_INDEX = 2 ** 31;
const NO_VECTOR = () => [0, 0, 0];
const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

export function registerHologramLib(registry) {
  const e2 = registry.__e2, { world } = registry, { clock, constraints: graph, convars, entities } = world;
  for (const [name, value] of Object.entries(CONVARS)) convars.define(name, value, { type: "number" });
  const getLimit = (name) => Math.trunc(convars.getNumber(`wire_holograms_${name}`));
  // Those with an index below zero belong to all chips of a player: id of the player -> { count: of all of them, shared: index -> hologram }
  const owners = new Map();
  const getOwner = ({ entity }) => {
    const id = entity?.ownerId ?? "local";
    if (!owners.has(id)) owners.set(id, { count: 0, shared: new Map() });
    return owners.get(id);
  };

  e2.registerCallback("construct", ({ data }) => {
    const now = clock.nowSec();
    data.holos = { own: new Map(), nextSpawn: now + 1, nextBurst: now + getLimit("burst_delay"), left: getLimit("burst_amount") };
  });
  e2.registerCallback("destruct", (state) => {
    if (state.data.holos) deleteAll(state);
  });

  /** Where a hologram with this index is kept: chip or player. */
  const getList = (state, index) => (index < 0 ? getOwner(state).shared : state.data.holos.own);
  const readIndex = (index) => clamp(Math.floor(index), -MAX_INDEX, MAX_INDEX);
  const findHolo = (state, index) => {
    const holo = getList(state, index).get(readIndex(index));
    return isValidEntity(holo?.ent) ? holo : null;
  };
  /** CheckIndex() */
  const getHolo = (state, index) => {
    if (Number.isNaN(index)) return state.throw("holo index is NaN!", null);
    return findHolo(state, index) ?? state.throw(`Holo at index ${readIndex(index)} does not exist!`, null);
  };
  const remove = ({ ent }) => {
    if (isValidEntity(ent)) removeEntity(world, ent);
  };
  const deleteAll = (state) => {
    state.data.holos.own.forEach(remove);
    for (const holo of getOwner(state).shared.values()) if (holo.state === state) remove(holo);
  };

  /** Path of a model, null: holograms cannot have it. */
  const findModel = (name) => {
    const path = MODEL_LIST.get(name);
    if (path) return path;
    return MODEL_PATHS.has(name) || (getLimit("modelany") !== 0 && isModel(name)) ? name : null;
  };
  const setScale = (holo, scale) => {
    const max = getLimit("size_max");
    holo.ent.scale = toTriple(scale).map((value) => clamp(value, -max, max));
  };

  /** CheckSpawnTimer() */
  const canSpawn = ({ data: { holos } }, isReading = false) => {
    const now = clock.nowSec();
    if (now >= holos.nextSpawn) {
      holos.nextSpawn = now + 1;
      holos.left = now >= holos.nextBurst ? getLimit("burst_amount") : Math.max(holos.left, getLimit("spawn_amount"));
    }
    if (now >= holos.nextBurst) holos.nextBurst = now + getLimit("burst_delay");
    if (holos.left <= 0) return false;
    if (!isReading) holos.left -= 1;
    return true;
  };

  const create = (state, [index, pos = state.entity.pos, scale = [1, 1, 1], angles = state.entity.angles, color = null, model = "cube"], isSilent) => {
    if (!getChipOwner(registry, state) || !canSpawn(state)) return null;
    if (Number.isNaN(index)) return state.throw("holo index is NaN!", null);
    const owner = getOwner(state), old = findHolo(state, index), path = findModel(model) ?? MODEL_LIST.get("cube");
    if (!old && owner.count >= getLimit("max")) return isSilent ? null : state.throw("You've hit the maximum amount of holograms!", null);

    const holo = old ?? { state };
    if (old) {
      setPos(world, holo.ent, pos);
      setAngles(world, holo.ent, angles);
      setModel(holo.ent, path);
    } else {
      const list = getList(state, index), key = readIndex(index);
      holo.ent = spawnEntity(world, { className: HOLOGRAM_CLASS, model: path, pos: clampToMap(toTriple(pos)), angles, ownerId: state.entity.ownerId });
      holo.ent.onRemove.add(() => {
        owner.count -= 1;
        if (list.get(key) === holo) list.delete(key);
      });
      owner.count += 1;
      list.set(key, holo);
    }
    if (color) setHoloColor(holo.ent, color, 255);
    setScale(holo, scale);
    return holo.ent;
  };
  /** A vector of two kinds: with its own alpha or without it. */
  const setHoloColor = (ent, color, alpha) => setColor(ent, color.x ?? color[0], color.y ?? color[1], color.z ?? color[2], color.w ?? color[3] ?? alpha);

  for (const params of ["n", "n,v", "n,v,v", "n,v,v,a", "n,v,v,a,v", "n,v,v,a,xv4", "n,v,v,a,v,s", "n,v,v,a,xv4,s"]) {
    registerFunction(registry, `holoCreate(${params})`, (state, args) => create(state, args, params === "n"), 30, "e");
  }

  /** A function for a hologram, which does nothing but an error if there is none. */
  const define = (sig, cost, action = () => {}) =>
    registerFunction(registry, sig, (state, [index, ...args]) => {
      const holo = getHolo(state, index);
      return holo ? action(holo, ...args, state) : undefined;
    }, cost);
  const defineGetter = (sig, cost, ret, getFallback, action) =>
    registerFunction(registry, sig, (state, [index, ...args]) => {
      const holo = getHolo(state, index);
      return holo ? action(holo, ...args, state) : getFallback();
    }, cost, ret);

  define("holoDelete(n)", 20, remove);
  registerFunction(registry, "holoDeleteAll()", deleteAll, 20);
  registerFunction(registry, "holoDeleteAll(n)", (state, [isAll]) => {
    if (!(isAll > 0)) return deleteAll(state);
    for (const ent of entities.getAll()) if (ent.className === HOLOGRAM_CLASS && ent.ownerId === state.entity.ownerId) removeEntity(world, ent);
    return undefined;
  }, 20);
  registerFunction(registry, "holoReset(n,s,v,v,s)", (state, [index, model, scale, color, material]) => {
    const path = findModel(model), holo = path && getHolo(state, index);
    if (!holo) return;
    setModel(holo.ent, path);
    setHoloColor(holo.ent, color, 255);
    holo.ent.material = material;
    setScale(holo, scale);
  }, 20);
  registerFunction(registry, "holoCanCreate()", (state) => (canSpawn(state, true) && getOwner(state).count < getLimit("max") ? 1 : 0), 2, "n");
  registerFunction(registry, "holoRemainingSpawns()", (state) => {
    canSpawn(state, true);
    return state.data.holos.left;
  }, 2, "n");
  registerFunction(registry, "holoAmount()", (state) => getOwner(state).count, 2, "n");
  registerFunction(registry, "holoMaxAmount()", () => getLimit("max"), 2, "n");

  // Size

  define("holoScale(n,v)", 30, setScale);
  defineGetter("holoScale(n)", 30, "v", NO_VECTOR, ({ ent }) => [...ent.scale]);
  define("holoScaleUnits(n,v)", 30, (holo, size) => {
    const own = getSize(holo.ent);
    setScale(holo, toTriple(size).map((value, i) => value / own[i]));
  });
  defineGetter("holoScaleUnits(n)", 30, "v", NO_VECTOR, ({ ent }) => getSize(ent).map((value, i) => value * ent.scale[i]));

  // Bones of models

  const throwBone = (state, index, bone, fallback) =>
    state.throw(`Holo at index ${index} does not have a bone ${typeof bone === "string" ? `['${bone}']` : bone}!`, fallback);
  for (const type of ["n", "s"]) {
    for (const [name, rest, ret] of [["holoBoneScale", ",v", null], ["holoBoneScale", "", "v"], ["holoBonePos", "", "v"], ["holoBoneAng", "", "a"]]) {
      registerFunction(registry, `${name}(n,${type}${rest})`, (state, [index, bone]) => {
        const fallback = ret ? NO_VECTOR() : undefined;
        return getHolo(state, index) ? throwBone(state, index, bone, fallback) : fallback;
      }, 30, ret);
    }
  }

  // Clips

  registerFunction(registry, "holoClipsAvailable()", () => getLimit("max_clips"), 1, "n");
  for (const params of ["n,n", "n,n,n", "n,v,v,n", "n,n,v,v,n"]) define(`${params.includes("v") ? "holoClip" : "holoClipEnabled"}(${params})`, 30);
  for (const params of ["n,v,v,e", "n,n,v,v,e"]) {
    registerFunction(registry, `holoClip(${params})`, (state, args) => {
      if (!isValidEntity(args.at(-1))) return state.throw("Invalid entity!");
      getHolo(state, args[0]);
      return undefined;
    }, 30);
  }

  // Place

  define("holoPos(n,v)", 15, ({ ent }, pos) => setPos(world, ent, pos));
  define("holoLocalPos(n,v)", 15, ({ ent }, pos) => setLocalPos(world, ent, pos));
  defineGetter("holoPos(n)", 15, "v", NO_VECTOR, ({ ent }) => [...ent.pos]);
  define("holoAng(n,a)", 15, ({ ent }, angles) => setAngles(world, ent, angles));
  define("holoLocalAng(n,a)", 15, ({ ent }, angles) => setLocalAngles(world, ent, angles));
  defineGetter("holoAng(n)", 15, "a", NO_VECTOR, ({ ent }) => [...ent.angles]);

  // Look

  define("holoColor(n,v)", 15, ({ ent }, color) => setHoloColor(ent, color, getColor(ent).a));
  define("holoColor(n,xv4)", 15, ({ ent }, color) => setHoloColor(ent, color));
  define("holoColor(n,v,n)", 15, ({ ent }, color, alpha) => setHoloColor(ent, color, alpha));
  define("holoAlpha(n,n)", 15, ({ ent }, alpha) => {
    const { r, g, b } = getColor(ent);
    setColor(ent, r, g, b, alpha);
  });
  for (const sig of ["holoShadow(n,n)", "holoDisableShading(n,n)", "holoInvertModel(n,n)", "holoPlayerColor(n,v)", "holoVisible(n,e,n)", "holoVisible(n,r,n)"]) {
    define(sig, 10);
  }
  registerFunction(registry, "holoModelList()", () => toE2Array([...MODEL_LIST.keys()]), 10, "r");
  registerFunction(registry, "holoModelAny()", () => getLimit("modelany"), 1, "n");
  const changeModel = ({ ent }, name, skin = ent.skin) => {
    const path = findModel(name);
    if (!path) return;
    setModel(ent, path);
    ent.skin = Math.floor(skin);
  };
  define("holoModel(n,s)", 10, (holo, name) => changeModel(holo, name));
  define("holoModel(n,s,n)", 10, (holo, name, skin) => changeModel(holo, name, skin));
  define("holoSkin(n,n)", 10, ({ ent }, skin) => {
    ent.skin = Math.floor(skin);
  });
  define("holoMaterial(n,s)", 10, ({ ent }, material) => {
    ent.material = material;
  });
  define("holoRenderFX(n,n)", 10, (_holo, fx, state) => {
    const number = Math.floor(fx);
    return (number < 0 || number > 16) && number !== 24 ? state.throw("Cannot use that RenderFX!") : undefined;
  });
  define("holoBodygroup(n,n,n)", 10, ({ ent }, group, value) => {
    ent.bodygroups[group] = value;
  });
  defineGetter("holoBodygroups(n,n)", 10, "n", () => 0, () => 1);

  // Parents

  const setParent = ({ ent }, parent) => graph.setParent(ent, parent);
  for (const [name, rest] of [["holoParent", ""], ["holoParentAttachment", ",s"], ["holoParentBone", ",n"]]) {
    registerFunction(registry, `${name}(n,n${rest})`, (state, [index, otherIndex]) => {
      const holo = getHolo(state, index), other = holo && getHolo(state, otherIndex);
      if (other) setParent(holo, other.ent);
    }, 40);
    registerFunction(registry, `${name}(n,e${rest})`, (state, [index, ent]) => {
      const holo = isValidEntity(ent) && getHolo(state, index);
      if (holo) setParent(holo, ent);
    }, 40);
  }
  define("holoUnparent(n)", 40, ({ ent }) => {
    ent.effects &= ~BONEMERGE_FLAGS;
    graph.removeParent(ent);
  });
  define("holoBonemerge(n,n)", 10, ({ ent }, isOn) => {
    if (graph.getParent(ent, entities)) ent.effects = isOn !== 0 ? ent.effects | BONEMERGE_FLAGS : ent.effects & ~BONEMERGE_FLAGS;
  });

  registerFunction(registry, "holoEntity(n)", (state, [index]) => getHolo(state, index)?.ent ?? null, 2, "e");
  registerFunction(registry, "holoIndex(e)", (state, [ent]) => {
    if (!isValidEntity(ent) || ent.className !== HOLOGRAM_CLASS) return 0;
    const lists = [...state.data.holos.own, ...getOwner(state).shared];
    return lists.find(([, holo]) => holo.ent === ent)?.[0] ?? 0;
  }, 30, "n");

  // Animations: no model has one

  const throwAnimation = (state, name) => state.throw(`'${name}' does not exist on this model!`, 0);
  for (const rest of ["", ",n", ",n,n"]) {
    registerFunction(registry, `holoAnim(n,s${rest})`, (state, [index, name]) => {
      if (getHolo(state, index)) throwAnimation(state, name);
    }, 15);
  }
  const setFrame = (holo, frame) => {
    holo.frame = clamp(frame, 0, 1);
  };
  define("holoAnim(n,n)", 15, (holo) => setFrame(holo, 0));
  define("holoAnim(n,n,n)", 15, (holo, _animation, frame) => setFrame(holo, frame));
  define("holoAnim(n,n,n,n)", 15, (holo, _animation, frame) => setFrame(holo, frame));
  define("holoSetAnimFrame(n,n)", 15, setFrame);
  define("holoSetAnimSpeed(n,n)", 15);
  defineGetter("holoGetAnimFrame(n)", 15, "n", () => 0, ({ frame = 0 }) => frame);
  defineGetter("holoGetAnims(n)", 15, "r", () => [], () => []);
  defineGetter("holoAnimLength(n)", 15, "n", () => 0, () => 0);
  defineGetter("holoAnimNum(n,s)", 15, "n", () => 0, () => -1);
  defineGetter("holoGetAnimGroundSpeed(n,n)", 15, "n", () => 0, () => 0);
  defineGetter("holoGetAnimGroundSpeed(n,s)", 15, "n", () => 0, (_holo, name, state) => throwAnimation(state, name));
  define("holoSetPose(n,s,n)", 15);
  define("holoClearPoses(n)", 15);
  defineGetter("holoGetPose(n,s)", 15, "n", () => 0, (_holo, name, state) => state.throw(`'${name}' pose parameter does not exist on this model!`, 0));
  defineGetter("holoGetPoses(n)", 15, "r", () => [], () => []);
  defineGetter("holoGetPoseRange(n,s)", 15, "xv2", () => [0, 0], (_holo, name, state) =>
    state.throw(`'${name}' pose parameter doesn't exist on this model!`, [0, 0]));
}
