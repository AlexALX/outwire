// js/glua/game/entity_api.js
// Entities and players of the world for lua/entities.js, which only knows their numbers.

import { toTriple } from "../../libs/transform.js";
import {
  canChangeEntity, getAngleVelocity, getColor, getInertia, getMoveType, getOwner, hasPhysics, isAlive, isOnGround, placeEntity, setAngleVelocity, setColor, setFrozen, setMass
} from "../../world/entity_methods.js";
import { findByClass, findByModel, findByName, findInBox, findInSphere } from "../../world/find_entities.js";
import { TEAM_NAMES } from "../../world/players.js";
import { isModel, PROP_CLASS, SEAT_TYPES, setModel, spawnEntity } from "../../world/spawned.js";
import { luaEntityToString } from "../../world/tostring.js";
import { traceEntities } from "../../world/util_trace.js";
import { LuaResults } from "../lua_state.js";
import { BIND_FLAGS } from "./constants.js";

// What lua/entities.js and lua/wire.js read and change by a name. Everything else of an entity belongs to JavaScript: Lua gets no objects of it
const CHANGED = ("armor collisionGroup effects gravity health isLocked material maxHealth moveType noDraw onFire skin solid wireName").split(" ");
const READ = ("accountId admin bot className createdAt creationId crouching deaths flashlight frags frozen godMode inVehicle mass model name ping "
  + "skinCount speaking steamId steamId64 superAdmin team typing userGroup userId").split(" ");
const WRITABLE_FIELDS = new Set(CHANGED), FIELDS = new Set([...CHANGED, ...READ]);
const SLOTS = new Set(["subMaterials", "bodygroups", "keyValues"]);
const TRIPLES = new Set(["pos", "angles", "vel", "angVel", "boundsMin", "boundsMax", "eyePos", "eyeAngles"]);

function getKind(ent) {
  if (ent.isPlayer) return "Player";
  if (ent.isVehicle) return "Vehicle";
  if (ent.className.startsWith("npc_")) return "NPC";
  return ent.className.startsWith("weapon_") ? "Weapon" : "Entity";
}

/** @param {Set<string>} names @returns {string} the name, if it is one of them */
function checkName(names, name) {
  if (!names.has(name)) throw new Error(`There is no field "${name}"`);
  return name;
}

/** @param {import("./realm.js").Realm} realm @returns {Record<string, Function>} functions of `host` in Lua */
export function createEntityApi(realm) {
  const { world, isServer } = realm;
  const { entities, players, constraints } = world;
  const locals = new Map(); // number -> entity that only this side knows
  const find = (index) => locals.get(index) ?? entities.getById(index);
  // What lists of entities have
  const seen = { entities: { getAll: () => [...entities.getAll(), ...locals.values()] } };
  const get = (index) => {
    // An entity that is just being removed is still there for its last events
    const ent = find(index);
    if (!ent) throw new Error("Tried to use a NULL entity!");
    return ent;
  };
  const getSlots = (index, field) => get(index)[checkName(SLOTS, field)]; // they have no prototype, so a script can use any name
  const indexOf = (ent) => ent?.entIndex;
  const readTriple = (ref) => [ref.get(1), ref.get(2), ref.get(3)];
  const getConstraints = (ent) => constraints.constraints.filter(({ ents }) => ents.includes(ent)); // the world has some too
  function removeLocal(ent) {
    if (!locals.has(ent.entIndex) || realm.isClosed) return;
    realm.callHost("entity_removed", ent.entIndex);
    forgetLocal(ent);
  }
  function forgetLocal(ent) {
    constraints.forget(ent, entities);
    entities.removeLocal(ent);
    locals.delete(ent.entIndex);
  }
  realm.onClose(() => {
    for (const ent of [...locals.values()]) forgetLocal(ent);
  });
  const toList = (ref) => ref.entries().map(([, value]) => value);

  return {
    is_model: isModel,
    seat_types: [...SEAT_TYPES],
    entity_kind: (index) => {
      const ent = find(index);
      return ent ? getKind(ent) : undefined;
    },
    entity_name: (index) => luaEntityToString(get(index)),
    get_field: (index, field) => get(index)[checkName(FIELDS, field)],
    set_field(index, field, value) {
      get(index)[checkName(WRITABLE_FIELDS, field)] = value;
    },
    get_triple: (index, field) => new LuaResults(...get(index)[checkName(TRIPLES, field)]),
    set_triple(index, field, ...values) {
      const ent = get(index);
      if (!TRIPLES.has(field) || !ent[field]) return;
      if (field === "pos" || field === "angles") placeEntity(world, ent, { [field]: values });
      else ent[field] = toTriple(values);
    },
    set_model: (index, model) => setModel(get(index), model),
    create_entity(className) {
      if (entities.circuit?.hasClass(className) && className !== PROP_CLASS) return undefined; // it needs a card
      return spawnEntity(world, { className }).entIndex;
    },
    create_local(className) {
      const ent = spawnEntity(world, { className }, true);
      locals.set(ent.entIndex, ent);
      return ent.entIndex;
    },
    set_owner(index, playerIndex) {
      get(index).ownerId = players.getById(playerIndex)?.steamId ?? "local";
    },
    get_slot: (index, field, slot) => getSlots(index, field)[slot],
    set_slot(index, field, slot, value) {
      if (value === undefined || value === "") delete getSlots(index, field)[slot];
      else getSlots(index, field)[slot] = value;
    },
    clear_slots(index, field) {
      get(index)[checkName(SLOTS, field)] = Object.create(null);
    },
    get_color(index) {
      const { r, g, b, a } = getColor(get(index));
      return new LuaResults(r, g, b, a);
    },
    set_color: (index, r, g, b, a) => setColor(get(index), r, g, b, a),
    move_type: (index) => getMoveType(get(index)),
    is_on_ground: (index) => isOnGround(get(index)),
    is_alive: (index) => isAlive(get(index)),
    remove_entity(index) {
      const ent = get(index);
      if (ent.isPlayer) throw new Error("A player cannot be removed.");
      // Scripts that run now still have it. One of the circuit has wires and a card too
      world.clock.createTimer(0, () => {
        if (index < 0) removeLocal(ent);
        else if (!entities.circuit?.remove(ent)) entities.remove(ent);
      });
    },
    use_entity: (index, playerIndex) => void players.useEntity(players.getById(playerIndex), get(index)),
    get_parent: (index) => indexOf(constraints.getParent(get(index), entities)),
    set_parent(index, parent) {
      if (parent) constraints.setParent(get(index), get(parent));
      else constraints.removeParent(get(index));
    },
    get_children: (index) => constraints.getChildren(get(index), entities, !isServer).filter(({ entIndex }) => find(entIndex)).map(indexOf),
    list_constraints: (index) => getConstraints(get(index)).map(({ id, type, ent1, ent2 }) => [type, indexOf(ent1) ?? false, indexOf(ent2) ?? false, id]),
    // Without a second entity it only holds the first one
    add_constraint(type, first, second, length) {
      if (second === undefined) return hasPhysics(get(first)) ? constraints.addConstraint(type, get(first), null).id : undefined;
      const con = constraints.constrain(type, get(first), get(second), length === undefined ? {} : { length });
      return con?.id;
    },
    has_constraint: (id) => constraints.constraints.some((con) => con.id === id),
    remove_constraint(id) {
      const con = constraints.constraints.find((item) => item.id === id);
      if (con) constraints.removeConstraint(con);
    },
    remove_constraints(index) {
      const hadSome = constraints.hasConstraints(get(index));
      constraints.removeAll(get(index));
      return hadSome;
    },

    has_physics: (index) => hasPhysics(get(index)),
    set_frozen: (index, isFrozen) => setFrozen(get(index), isFrozen),
    set_mass: (index, mass) => setMass(get(index), mass),
    get_inertia: (index) => new LuaResults(...getInertia(get(index))),
    set_inertia: (index, ...inertia) => { get(index).inertia = inertia; },
    get_angle_velocity: (index) => new LuaResults(...getAngleVelocity(get(index))),
    set_angle_velocity: (index, ...velocity) => setAngleVelocity(get(index), velocity),

    local_player_index: () => indexOf(world.localPlayer),
    list_players: (isHuman) => players.getAll().filter(({ bot }) => !isHuman || !bot).map(indexOf),
    list_entities: () => seen.entities.getAll().map(indexOf),
    find_by_class: (name) => findByClass(seen, name).map(indexOf),
    find_by_model: (name) => findByModel(seen, name).map(indexOf),
    find_by_name: (name) => findByName(seen, name).map(indexOf),
    find_in_sphere: (x, y, z, radius) => findInSphere(seen, [x, y, z], radius).map(indexOf),
    find_in_box: (x1, y1, z1, x2, y2, z2) => findInBox(seen, [x1, y1, z1], [x2, y2, z2]).map(indexOf),
    list_teams: () => [...TEAM_NAMES],
    set_team: (index, team) => void players.setTeam(get(index), team),
    time_connected: (index) => players.getTimeConnected(get(index)),
    get_vehicle: (index) => indexOf(get(index).vehicle),
    get_driver: (index) => indexOf(players.getAll().find(({ vehicle }) => vehicle && vehicle === get(index))),
    enter_vehicle: (index, seat) => players.enterVehicle(get(index), get(seat)),
    leave_vehicle: (index) => players.leaveVehicle(get(index)),
    held_keys: (index) =>
      [...BIND_FLAGS].reduce((keys, [bind, flag]) => keys + (players.isBindDown(get(index), bind) ? flag : 0), 0),
    kill_player: (index) => void players.killPlayer(get(index)),
    say: (index, text, isTeam) => void world.chat.say(get(index), text, isTeam),
    show_text(index, destination, text) {
      if (get(index) !== world.localPlayer) return;
      world.chat.emitOutput(destination === "chat" ? { destination, text, segments: [{ color: null, text }] } : { destination, text });
    },
    get_owner: (index) => indexOf(getOwner(world, get(index))),
    can_change(playerIndex, index) {
      const ply = players.getById(playerIndex), ent = entities.getById(index);
      return Boolean(ply && ent) && (getOwner(world, ent) === ply || (ply === world.localPlayer && canChangeEntity({ ownerId: "local" }, ent)));
    },

    trace(startRef, endRef, listRef, isWhitelist, isHit, minsRef, maxsRef) {
      const listed = toList(listRef).map((index) => entities.getById(index));
      // With a function as filter it decides for each entity
      const candidates = entities.getAll().filter((ent) => (isHit ? isHit.call(ent.entIndex)[0] : !isWhitelist || listed.includes(ent)));
      const hull = minsRef ? { min: readTriple(minsRef), max: readTriple(maxsRef) } : null;
      const result = traceEntities(candidates, readTriple(startRef), readTriple(endRef), isWhitelist ? [] : listed, hull);
      return result ? { ...result, Entity: indexOf(result.Entity) } : undefined;
    },
    entities_on_line(startRef, endRef, minsRef, maxsRef) {
      const hull = { min: readTriple(minsRef), max: readTriple(maxsRef) };
      return entities.getAll().filter((ent) => traceEntities([ent], readTriple(startRef), readTriple(endRef), [], hull)?.Hit).map(indexOf);
    }
  };
}
