// js/world/tostring.js
// Lua / Garry's Mod tostring() for values the E2 runtime shows as text
// (print, table:toString(), toString(array), toString(entity) ...).
import { isAngle } from "./angle.js";
import { Entity } from "./entities.js";
import { isVec } from "./vector.js";
import { luaFormat } from "../libs/lua/format.js";
import { luaNumberToString, luaTableAddress } from "../libs/lua/tostring.js";

export function isEntityValue(ent) {
  return ent instanceof Entity;
}

export function isLuaValidEntity(ent) {
  return isEntityValue(ent) && ent.valid !== false && !ent.isWorld;
}

// GMod tostring(Entity): "Player [1][Nick]", "Entity [5][prop_physics]",
// "Entity [0][worldspawn]" for the world, "[NULL Entity]" for invalid ones.
export function luaEntityToString(ent) {
  if (!isEntityValue(ent) || !ent.valid) return "[NULL Entity]";
  const { className, entIndex: id } = ent;
  if (ent.isWorld) return `Entity [${id}][worldspawn]`;
  if (ent.isPlayer) return `Player [${id}][${ent.name}]`;
  if (ent.isVehicle === true) return `Vehicle [${id}][${className}]`;
  if (className.startsWith("npc_")) return `NPC [${id}][${className}]`;
  if (className.startsWith("weapon_")) return `Weapon [${id}][${className}]`;
  return `Entity [${id}][${className}]`;
}

export function luaValueToString(val) {
  if (val === undefined) return "nil";
  if (val === null) return "[NULL Entity]"; // noentity()
  if (typeof val === "number") return luaNumberToString(val);
  if (typeof val === "string") return val;
  if (typeof val === "boolean") return String(val);
  if (isAngle(val)) return luaFormat("%.3f %.3f %.3f", [val.p, val.y, val.r]);
  if (isVec(val)) return luaFormat("%f %f %f", [val.x, val.y, val.z]);
  if (isEntityValue(val)) return luaEntityToString(val);
  return luaTableAddress(val);
}
