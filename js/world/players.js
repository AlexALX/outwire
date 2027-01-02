// js/world/players.js
// The players of the world: who they are, what they hold and what happens to them.

import { toTriple } from "../libs/transform.js";
import { Entity, EntityWorld, isValidEntity } from "./entities.js";
import { getDefaultBind } from "./keys.js";

const EMPTY_VEC = Object.freeze([0, 0, 0]);
const EMPTY_ANG = Object.freeze([0, 0, 0]);

// Binds that still reach the game while a Wire Keyboard locks player controls
// (see wire_keyboard_blockinput in gmod_wire_keyboard/cl_init.lua).
const UNBLOCKED_BINDS = new Set(["attack", "attack2"]);

/** team.GetAllTeams() */
export const TEAM_NAMES = new Map([[0, "Unassigned"], [1, "Spectator"]]);

export function isValidPlayer(ply) {
  return Boolean(ply && typeof ply === "object" && ply.isPlayer && isValidEntity(ply));
}

export class PlayerWorld {
  /** @param {import("./clock.js").Clock|null} [clock] without it no time goes by */
  constructor(entityWorld = null, clock = null) {
    this.entityWorld = entityWorld instanceof EntityWorld ? entityWorld : null;
    this.clock = clock;
    this.players = new Map(); // entIndex -> Entity with the fields of a player
    this.lastJoined = null;
    this.lastLeft = null;
    this.lastDeath = { timestamp: 0, victim: null, inflictor: null, attacker: null };
    this.lastSpawn = { timestamp: 0, ply: null };
    this.deathList = new Map(); // entIndex -> last death entry of that player
    this.spawnList = new Map(); // entIndex -> last spawn entry of that player
    this.steamFriends = new Map(); // plyId -> Set(friendId)
    this.hooks = new Map(); // hook name -> Set(listener), like GMod's hook.Add
  }

  /** Player:TimeConnected() in seconds */
  getTimeConnected(ply) {
    return ply.timeConnected + (this.clock?.nowSec() ?? 0) - ply.createdAt;
  }

  /** Subscribe to a player hook: key, use, connected, disconnected, death, spawn, changedTeam, move,
   * enteredVehicle, leftVehicle. */
  on(name, listener) {
    if (typeof listener !== "function") return () => {};
    if (!this.hooks.has(name)) this.hooks.set(name, new Set());
    this.hooks.get(name).add(listener);
    return () => this.hooks.get(name)?.delete(listener);
  }

  runHook(name, ...args) {
    for (const listener of Array.from(this.hooks.get(name) ?? [])) {
      try {
        listener(...args);
      } catch (err) {
        console.error(`[PlayerWorld hook ${name}]`, err);
      }
    }
  }

  createPlayer({
    entIndex = null,
    name = "Player",
    steamId = "STEAM_0:0:0",
    steamId64 = "76561197960265728",
    accountId = 0,
    userId = 1,
    userGroup = "user",
    admin = false,
    superAdmin = false,
    bot = false,
    team = 0,
    pos = EMPTY_VEC,
    eyePos = null,
    eyeAngles = EMPTY_ANG,
    aimPos = EMPTY_VEC,
    aimNormal = [0, 0, 1],
    aimEntity = null,
    vehicle = null,
    inVehicle = false,
    noclip = false,
    godMode = false,
    crouching = false,
    flashlight = false,
    speaking = false,
    typing = false,
    armor = 0,
    frags = 0,
    deaths = 0,
    ping = 0,
    timeConnected = 0, // before the player was created here
    keystate = null
  } = {}) {
    const options = {
      entIndex: entIndex ?? (this.entityWorld ? null : this.players.size + 1),
      className: "player",
      name,
      model: "models/player/kleiner.mdl",
      ownerId: steamId,
      pos,
      angles: eyeAngles
    };

    const ply = Object.assign(this.entityWorld?.createEntity(options) ?? new Entity(options), {
      isPlayer: true,
      steamId: String(steamId),
      steamId64: String(steamId64),
      accountId: Number(accountId) || 0,
      userId: Number(userId) || 1,
      userGroup: String(userGroup),
      admin: Boolean(admin),
      superAdmin: Boolean(superAdmin),
      bot: Boolean(bot),
      team: Number(team) || 0,
      eyePos: eyePos ? toTriple(eyePos) : toTriple([pos[0], pos[1], (pos[2] || 0) + 64]),
      eyeAngles: toTriple(eyeAngles),
      aimPos: toTriple(aimPos),
      aimNormal: toTriple(aimNormal),
      aimEntity,
      vehicle,
      inVehicle: Boolean(inVehicle),
      noclip: Boolean(noclip),
      godMode: Boolean(godMode),
      crouching: Boolean(crouching),
      flashlight: Boolean(flashlight),
      speaking: Boolean(speaking),
      typing: Boolean(typing),
      armor: Number(armor) || 0,
      frags: Number(frags) || 0,
      deaths: Number(deaths) || 0,
      ping: Number(ping) || 0,
      timeConnected: Number(timeConnected) || 0,
      keystate: keystate && typeof keystate === "object" ? { ...keystate } : Object.create(null),
      keybinds: Object.create(null), // held key name -> bind it was pressed with
      bindsBlocked: false // set while a Wire Keyboard locks player controls
    });

    // The box of a standing player
    ply.boundsMin = [-16, -16, 0];
    ply.boundsMax = [16, 16, 72];

    this.players.set(ply.entIndex, ply);
    this.lastJoined = ply;
    this.runHook("connected", ply);
    return ply;
  }

  getById(id) {
    const ply = this.players.get(Number(id));
    return ply && isValidEntity(ply) ? ply : null;
  }

  getAll() {
    return Array.from(this.players.values()).filter((p) => isValidEntity(p));
  }

  remove(ply) {
    if (this.players.get(ply.entIndex) !== ply) return false;
    this.lastLeft = ply;
    this.runHook("disconnected", ply);
    this.players.delete(ply.entIndex);
    if (this.entityWorld) this.entityWorld.remove(ply);
    else ply.valid = false;
    return true;
  }

  // --- Input (PlayerButtonDown / PlayerBindDown) ---

  /** Press GMod key `key` ("w", "lshift", "mouse_left", ...) for `ply`. */
  pressKey(ply, key, bind = getDefaultBind(key)) {
    const name = String(key ?? "").toLowerCase();
    if (!isValidPlayer(ply) || !name || ply.keystate[name]) return false;
    ply.keystate[name] = true;
    ply.keybinds[name] = String(bind ?? "");
    this.runHook("key", ply, name, true, ply.keybinds[name]);
    return true;
  }

  releaseKey(ply, key) {
    const name = String(key ?? "").toLowerCase();
    if (!isValidPlayer(ply) || !ply.keystate[name]) return false;
    const bind = ply.keybinds[name] ?? "";
    delete ply.keystate[name];
    delete ply.keybinds[name];
    this.runHook("key", ply, name, false, bind);
    return true;
  }

  releaseAllKeys(ply) {
    if (!isValidPlayer(ply)) return false;
    let released = false;
    for (const name of Object.keys(ply.keystate)) {
      released = this.releaseKey(ply, name) || released;
    }
    return released;
  }

  /** ply:KeyDown(IN_*) — true while a key bound to `bind` is held. */
  isBindDown(ply, bind) {
    if (!isValidPlayer(ply)) return false;
    if (ply.bindsBlocked && !UNBLOCKED_BINDS.has(bind)) return false;
    for (const [name, keyBind] of Object.entries(ply.keybinds)) {
      if (keyBind === bind && ply.keystate[name]) return true;
    }
    return false;
  }

  // --- World events ---

  /** The player presses Use on `ent` (PlayerUse / ENT:Use). */
  useEntity(ply, ent) {
    if (!isValidPlayer(ply) || !ent) return false;
    this.runHook("use", ply, ent);
    if (ent.isVehicle) this.enterVehicle(ply, ent);
    return true;
  }

  /** Player:EnterVehicle(): only one can sit there, and nobody in a locked one. */
  enterVehicle(ply, seat) {
    if (!isValidPlayer(ply) || !seat?.isVehicle || seat.isLocked || ply.vehicle === seat || this.getDriver(seat)) return false;
    this.leaveVehicle(ply);
    Object.assign(ply, { vehicle: seat, inVehicle: true });
    this.runHook("enteredVehicle", ply, seat);
    return true;
  }

  /** Player:ExitVehicle() */
  leaveVehicle(ply) {
    const { vehicle } = ply;
    if (!vehicle) return false;
    Object.assign(ply, { vehicle: null, inVehicle: false });
    this.runHook("leftVehicle", ply, vehicle);
    return true;
  }

  getDriver(seat) {
    return this.getAll().find(({ vehicle }) => vehicle && vehicle === seat) ?? null;
  }

  killPlayer(victim, inflictor = null, attacker = null) {
    if (!isValidPlayer(victim)) return null;
    const entry = { timestamp: this.clock?.nowSec() ?? 0, victim, inflictor, attacker };
    this.deathList.set(victim.entIndex, entry);
    this.lastDeath = entry;
    this.runHook("death", victim, inflictor, attacker);
    return entry;
  }

  spawnPlayer(ply) {
    if (!isValidPlayer(ply)) return null;
    const entry = { timestamp: this.clock?.nowSec() ?? 0, ply };
    this.spawnList.set(ply.entIndex, entry);
    this.lastSpawn = entry;
    this.runHook("spawn", ply);
    return entry;
  }

  setTeam(ply, team) {
    if (!isValidPlayer(ply)) return false;
    const oldTeam = ply.team;
    const newTeam = Number(team) || 0;
    if (oldTeam === newTeam) return false;
    ply.team = newTeam;
    this.runHook("changedTeam", ply, oldTeam, newTeam);
    return true;
  }

  /** SetupMove: `moveData` and `cmd` are the movedata / usercmd values for the event. */
  movePlayer(ply, moveData = createMoveData(), cmd = createUserCmd()) {
    if (!isValidPlayer(ply)) return false;
    this.runHook("move", ply, moveData, cmd);
    return true;
  }
}

// --- usercmd / movedata values (CUserCmd / CMoveData) ---

const USERCMD_TAG = "usercmd";
const MOVEDATA_TAG = "movedata";

export function createUserCmd({ mouseX = 0, mouseY = 0, forwardMove = 0, sideMove = 0, upMove = 0 } = {}) {
  return { __type: USERCMD_TAG, mouseX, mouseY, forwardMove, sideMove, upMove };
}

export function createMoveData({
  forwardSpeed = 0,
  sideSpeed = 0,
  upSpeed = 0,
  maxSpeed = 0,
  moveAngles = EMPTY_ANG
} = {}) {
  return { __type: MOVEDATA_TAG, forwardSpeed, sideSpeed, upSpeed, maxSpeed, moveAngles: toTriple(moveAngles) };
}

export const isUserCmd = (v) => Boolean(v && typeof v === "object" && v.__type === USERCMD_TAG);
export const isMoveData = (v) => Boolean(v && typeof v === "object" && v.__type === MOVEDATA_TAG);
