// js/expression2/core/find.js
// Port of find.lua: which entities are near, or have a class, a model or an owner.

import { registerFunction } from "./init.js";
import { getEntityOwner } from "./entity.js";
import { luaPatternToRegExp } from "../../libs/lua/string.js";
import { dot, length, sub, toTriple } from "../../libs/transform.js";
import { isPatternTooComplex, toE2Array } from "../../wire/wirelib.js";
import { isValidEntity } from "../../world/entities.js";
import { filterList, findByClass, findByModel, findByName, findInBox, findInSphere } from "../../world/find_entities.js";
import { normalize } from "../../world/util_trace.js";

const RAD = Math.PI / 180;
const SAMPLE_LENGTH = 40; // patterns are checked against a text that is as long as this
const FORBIDDEN_CLASSES = new Set([
  "info_player_allies", "info_player_axis", "info_player_combine", "info_player_counterterrorist", "info_player_deathmatch", "info_player_logo",
  "info_player_rebel", "info_player_start", "info_player_terrorist", "info_player_blu", "info_player_red", "prop_dynamic", "physgun_beam",
  "player_manager", "predicted_viewmodel", "gmod_ghost"
]);

/** What a list of conditions has. An entity only has to fit to one of them. */
class Conditions {
  entity = new Set();
  owner = new Set();
  model = new Set();
  class = new Set();

  get isEmpty() {
    return [this.entity, this.owner, this.model, this.class].every((list) => list.size === 0);
  }

  /** @returns {(ent: object) => boolean} */
  createFilter(getOwner) {
    const [models, classes] = [this.model, this.class].map((list) => Array.from(list, createMatcher));
    return (ent) => this.entity.has(ent) || this.owner.has(getOwner(ent))
      || models.some((matches) => matches(ent.model.toLowerCase())) || classes.some((matches) => matches(ent.className.toLowerCase()));
  }
}

/** replace_match(): a pattern of Lua in which "-" is only a letter. */
function createMatcher(pattern) {
  let regExp;
  try {
    regExp = luaPatternToRegExp(pattern.replaceAll("-", "__"));
  } catch {
    throw new Error("malformed pattern");
  }
  return (text) => regExp.test(text.replaceAll("-", "__"));
}

export function registerFindLib(registry) {
  const e2 = registry.__e2, { world } = registry;
  const { clock, convars, entities, players } = world;
  convars.define("wire_expression2_find_rate", 0.05, { type: "number" });
  convars.define("wire_expression2_find_max", 10, { type: "number" });
  const getRate = () => convars.getNumber("wire_expression2_find_rate");
  const getMax = () => Math.trunc(convars.getNumber("wire_expression2_find_max"));

  const chips = new Set(); // find of their contexts
  e2.registerCallback("construct", (state) => {
    state.data.find = { black: new Conditions(), white: new Conditions(), isClassAllowed: (name) => !FORBIDDEN_CLASSES.has(name), filter: null, list: [], left: getMax() };
    chips.add(state.data.find);
  });
  e2.registerCallback("destruct", ({ data }) => {
    chips.delete(data.find);
  });
  entities.onRemove.add((ent) => {
    for (const { black, white, list } of chips) {
      for (const { entity, owner } of [black, white]) {
        entity.delete(ent);
        owner.delete(ent);
      }
      filterList(list, (item) => item !== ent);
    }
  });
  let nextCount = 0;
  clock.onThink(() => {
    if (nextCount > clock.nowSec()) return;
    nextCount = clock.nowSec() + getRate();
    for (const find of chips) if (find.left < getMax()) find.left += 1;
  });

  /** Uses up one of the searches that the chip has. */
  const canSearch = (state) => {
    const { find } = state.data;
    if (find.left > 0) {
      find.left -= 1;
      return true;
    }
    state.throw("You cannot send a new find request yet!");
    return false;
  };
  const getOwner = (state) => (ent) => getEntityOwner(registry, state, ent);
  const getFilter = (state) => {
    const { find } = state.data;
    if (!find.filter) {
      const { black, white, isClassAllowed } = find, isBlack = black.createFilter(getOwner(state));
      const isWhite = white.isEmpty ? () => true : white.createFilter(getOwner(state));
      find.filter = (ent) => isClassAllowed(ent.className) && ent !== state.entity && !isBlack(ent) && isWhite(ent);
    }
    return find.filter;
  };
  const keep = (state, found, fits = () => true) => {
    const isWanted = getFilter(state);
    state.data.find.list = filterList(found, (ent) => isWanted(ent) && fits(ent));
    return found.length;
  };
  const NO_DISCARD = { nodiscard: true };
  const define = (signature, cost, ret, action, options) => registerFunction(registry, signature, (state, args) => action(state, ...args), cost, ret, options);

  define("findUpdateRate()", 2, "n", getRate, NO_DISCARD);
  define("findMax()", 2, "n", getMax, NO_DISCARD);
  define("findCount()", 2, "n", ({ data }) => data.find.left, NO_DISCARD);
  define("findCanQuery()", 2, "n", ({ data }) => (data.find.left < 1 ? 0 : 1));

  // Searches
  /** @param {(...args: any[]) => object[]} search @param {(...args: any[]) => (ent: object) => boolean} [createFilter] what else they have to fulfil */
  const defineSearch = (signature, search, createFilter = () => undefined) =>
    define(signature, 30, "n", (state, ...args) => (canSearch(state) ? keep(state, search(...args), createFilter(...args)) : 0));
  defineSearch("findInSphere(vn)", (center, radius) => findInSphere(world, toTriple(center), radius));
  defineSearch("findInCone(vvnn)", (position, _direction, range) => findInSphere(world, toTriple(position), range), (position, direction, _range, degrees) => {
    const origin = toTriple(position), axis = normalize(toTriple(direction)), minCos = Math.cos(degrees * RAD);
    return (ent) => dot(axis, normalize(sub(ent.pos, origin))) > minCos;
  });
  defineSearch("findInBox(vv)", (min, max) => findInBox(world, toTriple(min), toTriple(max)));
  defineSearch("findByName(s)", (name) => findByName(world, name));
  defineSearch("findByModel(s)", (model) => findByModel(world, model));
  defineSearch("findByClass(s)", (className) => findByClass(world, className));

  const findPlayer = (name) => filterList(players.getAll(), (ply) => ply.name.toLowerCase().includes(name.toLowerCase()))[0] ?? null;
  const definePlayerSearch = (name, search) => define(`${name}(s)`, 30, "e", (state, text) => (canSearch(state) ? search(text) : null), NO_DISCARD);
  definePlayerSearch("findPlayerByName", findPlayer);
  definePlayerSearch("findPlayerBySteamID", (id) => players.getAll().find((ply) => ply.steamId === id) ?? null);
  definePlayerSearch("findPlayerBySteamID64", (id) => players.getAll().find((ply) => ply.steamId64 === id) ?? null);

  // What later searches leave out (black), and the only things that they find (white)
  const checkPattern = (state, pattern) => {
    if (!isPatternTooComplex(SAMPLE_LENGTH, pattern)) return true;
    state.throw("Search string too complex!");
    return false;
  };
  for (const [verb, color, method] of [["Exclude", "black", "add"], ["Allow", "black", "delete"], ["Include", "white", "add"], ["Disallow", "white", "delete"]]) {
    const change = ({ data: { find } }, kind, value) => {
      find[color][kind][method](value);
      find.filter = null;
    };
    define(`find${verb}Entities(r)`, 10, null, (state, list) => {
      const { find } = state.data;
      for (let i = 1; list[i] !== undefined && list[i] !== null; i += 1) {
        if (!isValidEntity(list[i])) return; // the filters stay as they are then, as in the original
        find[color].entity[method](list[i]);
      }
      find.filter = null;
    });
    for (const name of ["Entity", "Player"]) {
      define(`find${verb}${name}(e)`, 10, null, (state, ent) => {
        if (isValidEntity(ent)) change(state, "entity", ent);
      });
    }
    define(`find${verb}Player(s)`, 10, null, (state, name) => {
      const ply = findPlayer(name);
      if (ply) change(state, "entity", ply);
    });
    define(`find${verb}PlayerProps(e)`, 10, null, (state, ply) => {
      if (isValidEntity(ply)) change(state, "owner", ply);
    });
    // The original calls the function above in a way that is out of date, so that it gets no player
    define(`find${verb}PlayerProps(s)`, 10, null, () => {});
    for (const kind of ["Model", "Class"]) {
      define(`find${verb}${kind}(s)`, 10, null, (state, pattern) => {
        if (checkPattern(state, pattern)) change(state, kind.toLowerCase(), pattern.toLowerCase());
      });
    }
  }
  for (const [name, color] of [["Black", "black"], ["White", "white"]]) {
    const defineClear = (list, kinds) => define(`findClear${name}${list}List()`, 10, null, ({ data: { find } }) => {
      for (const kind of kinds) find[color][kind].clear();
      find.filter = null;
    });
    defineClear("", ["entity", "owner", "model", "class"]);
    defineClear("Entity", ["entity"]);
    defineClear("PlayerProp", ["owner"]);
    defineClear("Model", ["model"]);
    defineClear("Class", ["class"]);
  }
  define("findAllowBlockedClasses(n)", 2, null, ({ data: { find } }, isAllowed) => {
    find.isClassAllowed = isAllowed !== 0 ? () => true : (name) => !FORBIDDEN_CLASSES.has(name); // from the next change of the lists on
  });

  // What was found
  const getResult = ({ data }, index) => data.find.list[index - 1] ?? null;
  define("findResult(n)", 2, "e", getResult, NO_DISCARD);
  define("find()", 2, "e", (state) => getResult(state, 1), NO_DISCARD);
  define("findClosest(v)", 2, "e", (state, position) => {
    const { list } = state.data.find, point = toTriple(position);
    state.prf += list.length * 10;
    let closest = null, distance = Infinity;
    for (const ent of list) {
      const own = length(sub(ent.pos, point));
      if (own < distance) [closest, distance] = [ent, own];
    }
    return closest;
  }, NO_DISCARD);
  define("findToArray()", 2, "r", (state) => {
    const { list } = state.data.find;
    state.prf += list.length / 3;
    return toE2Array(list);
  }, NO_DISCARD);
  define("findSortByDistance(v)", 10, "n", (state, position) => {
    const { list } = state.data.find, point = toTriple(position);
    state.prf += list.length * 12;
    const distances = new Map(list.map((ent) => [ent, length(sub(ent.pos, point))]));
    list.sort((a, b) => distances.get(a) - distances.get(b));
    return list.length;
  });

  // Takes something out of it again: "To" keeps what fits, "From" the rest
  const clip = (state, isWanted) => {
    const { list } = state.data.find;
    state.prf += list.length * 5;
    return filterList(list, isWanted).length;
  };
  /** @param {(state: object, ...args: any[]) => ((ent: object) => boolean)|number} create a number: nothing is taken out, the function returns it */
  const defineClip = (name, types, create, directions = ["To", "From"]) => {
    for (const direction of directions) {
      define(`findClip${direction}${name}(${types})`, 5, "n", (state, ...args) => {
        const fits = create(state, ...args);
        return typeof fits === "number" ? fits : clip(state, direction === "To" ? fits : (ent) => !fits(ent));
      });
    }
  };
  const defineTextClip = (name, getText, directions) => defineClip(name, "s", (state, pattern) => {
    if (!checkPattern(state, pattern)) return 0;
    const matches = createMatcher(pattern);
    return (ent) => matches(getText(ent).toLowerCase());
  }, directions);
  // Only this one of them does not care about capital letters
  defineClip("Class", "s", (state, pattern) => {
    if (!checkPattern(state, pattern)) return 0;
    const matches = createMatcher(pattern.toLowerCase());
    return (ent) => matches(ent.className.toLowerCase());
  }, ["To"]);
  defineTextClip("Class", (ent) => ent.className, ["From"]);
  defineTextClip("Model", (ent) => ent.model);
  defineTextClip("Name", (ent) => ent.name);
  defineClip("Sphere", "vn", (_state, center, radius) => {
    const point = toTriple(center);
    return (ent) => length(sub(ent.pos, point)) <= radius;
  });
  defineClip("Region", "vv", (_state, origin, perpendicular) => {
    const axis = toTriple(perpendicular), start = dot(axis, toTriple(origin));
    return (ent) => start < dot(axis, ent.pos);
  }, ["To"]);
  defineClip("Box", "vv", (_state, corner1, corner2) => {
    const [a, b] = [toTriple(corner1), toTriple(corner2)];
    return (ent) => ent.pos.every((x, i) => x >= Math.min(a[i], b[i]) && x <= Math.max(a[i], b[i]));
  });
  defineClip("Entity", "e", (_state, wanted) => (isValidEntity(wanted) ? (ent) => ent === wanted : -1));
  defineClip("Entities", "r", (state, list) => {
    const wanted = new Set();
    for (let i = 1; list[i] !== undefined && list[i] !== null; i += 1) wanted.add(list[i]);
    state.prf += wanted.size / 3;
    return (ent) => wanted.has(ent);
  });
  defineClip("PlayerProps", "e", (state, ply) => (isValidEntity(ply) ? (ent) => getOwner(state)(ent) === ply : -1));
}
