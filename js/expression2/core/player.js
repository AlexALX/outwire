import { toTriple } from "../../libs/transform.js";
import { isValidEntity } from "../../world/entities.js";
import { normalizeTypeId } from "../../wire/types.js";
import { IN_BINDS } from "../../world/keys.js";
import { isMoveData, isUserCmd, isValidPlayer, TEAM_NAMES } from "../../world/players.js";
import { toE2Array } from "../../wire/wirelib.js";

function throwPly(state, msg, fallback) {
  // Mirrors RuntimeContext:throw: raises only under @strict, otherwise returns the fallback.
  if (typeof state?.throw === "function") return state.throw(msg, fallback);
  return fallback;
}

export function registerPlayerLib(registry) {
  const { players: playerWorld } = registry.world;
  const NO_ENTITY = null;

  // Per-chip subscriptions, keyed by the chip's runtime context like the
  // Lua tables are keyed by self.entity.
  const keyAlert = new Map(); // ctx -> Map(entIndex of a player -> true | Set<key or bind>)
  const useChips = new Set();
  const spawnAlert = new Set();
  const leaveAlert = new Set();
  const deathAlert = new Set();
  const respawnAlert = new Set();

  const teamScores = new Map();
  const teamDeaths = new Map();
  const teamFrags = new Map();
  const teamColors = new Map();

  const e2 = registry?.__e2;
  if (e2?.registerCallback) {
    e2.registerCallback("destruct", (self) => {
      keyAlert.delete(self);
      useChips.delete(self);
      spawnAlert.delete(self);
      leaveAlert.delete(self);
      deathAlert.delete(self);
      respawnAlert.delete(self);
    });
  }

  if (typeof e2?.registerType === "function") {
    e2.registerType("usercmd", "xuc", null, (v) => !isUserCmd(v));
    e2.registerType("movedata", "xmv", null, (v) => !isMoveData(v));
  }

  if (typeof e2?.registerEvent === "function") {
    e2.registerEvent("keyPressed", [
      { name: "Player", type: "e" },
      { name: "Key", type: "s" },
      { name: "Down", type: "n" },
      { name: "KeyBind", type: "s" }
    ]);
    e2.registerEvent("chipUsed", [{ name: "Player", type: "e" }]);
    e2.registerEvent("playerConnected", [{ name: "Player", type: "e" }]);
    e2.registerEvent("playerDisconnected", [{ name: "Player", type: "e" }]);
    e2.registerEvent("playerSpawn", [{ name: "Player", type: "e" }]);
    e2.registerEvent("playerDeath", [
      { name: "Victim", type: "e" },
      { name: "Inflictor", type: "e" },
      { name: "Attacker", type: "e" }
    ]);
    e2.registerEvent("playerUse", [
      { name: "Player", type: "e" },
      { name: "Entity", type: "e" }
    ]);
    e2.registerEvent("playerChangedTeam", [
      { name: "Player", type: "e" },
      { name: "OldTeam", type: "n" },
      { name: "NewTeam", type: "n" }
    ]);
    e2.registerEvent("playerMove", [
      { name: "Player", type: "e" },
      { name: "MoveData", type: "xmv" },
      { name: "Command", type: "xuc" }
    ]);
  }

  const triggerEvent = (name, args) => e2?.triggerEvent?.(name, args);

  // chip.context.data[key] = value; chip:Execute(); chip.context.data[key] = nil
  const executeWith = (ctx, key, value) => {
    if (ctx.entity.removing) return;
    ctx.data[key] = value;
    ctx.chip.execute();
    ctx.data[key] = null;
  };

  // --- Hooks (PlayerBindDown/Up, PlayerUse, PlayerInitialSpawn, ...) ---
  playerWorld.on("key", (ply, key, down, bind) => {
    triggerEvent("keyPressed", [ply, key, down ? 1 : 0, bind || ""]);

    if (keyAlert.size === 0) return;
    const keystate = {
      runByKey: ply,
      KeyWasReleased: !down,
      pressedKey: key || "",
      pressedBind: bind || ""
    };
    for (const [ctx, plys] of Array.from(keyAlert.entries())) {
      const filter = plys.get(ply.entIndex);
      if (filter === true || (filter instanceof Set &&
        (filter.has(keystate.pressedKey) || filter.has(keystate.pressedBind)))) {
        executeWith(ctx, "runOnKeys", keystate);
      }
    }
  });

  playerWorld.on("use", (ply, ent) => {
    triggerEvent("playerUse", [ply, ent]);

    // ENT:Use of an E2 chip: the chipUsed event or the legacy runOnUse.
    const ctx = ent?.context;
    if (!ctx) return;
    if (e2.hasEventHandler(ctx, "chipUsed")) {
      ctx.chip.executeEvent("chipUsed", [ply]);
    } else if (useChips.has(ctx)) {
      executeWith(ctx, "runByUse", ply);
    }
  });

  playerWorld.on("connected", (ply) => {
    triggerEvent("playerConnected", [ply]);
    for (const ctx of Array.from(spawnAlert)) executeWith(ctx, "runBySpawn", true);
  });

  playerWorld.on("disconnected", (ply) => {
    triggerEvent("playerDisconnected", [ply]);
    for (const ctx of Array.from(leaveAlert)) executeWith(ctx, "runByLeave", true);
  });

  playerWorld.on("death", (victim, inflictor, attacker) => {
    triggerEvent("playerDeath", [victim, inflictor ?? NO_ENTITY, attacker ?? NO_ENTITY]);
    for (const ctx of Array.from(deathAlert)) executeWith(ctx, "runByDeath", true);
  });

  playerWorld.on("spawn", (ply) => {
    triggerEvent("playerSpawn", [ply]);
    for (const ctx of Array.from(respawnAlert)) executeWith(ctx, "runByRespawned", true);
  });

  playerWorld.on("changedTeam", (ply, oldTeam, newTeam) => {
    triggerEvent("playerChangedTeam", [ply, oldTeam, newTeam]);
  });

  playerWorld.on("move", (ply, moveData, cmd) => {
    triggerEvent("playerMove", [ply, moveData, cmd]);
  });

  const fns = registry?.functions;
  if (!fns) return;

  const regFn = (sig, entry) => {
    const normEntry = {
      ...entry,
      ret: entry.ret == null ? "" : normalizeTypeId(entry.ret)
    };
    if (fns instanceof Map) fns.set(sig, normEntry);
    else fns[sig] = normEntry;

    if (typeof e2?.defineFunction === "function") {
      e2.defineFunction(
        {
          signature: sig,
          ret: normEntry.ret,
          rets: normEntry.ret,
          cost: normEntry.cost ?? 1,
          nodiscard: Boolean(normEntry.nodiscard),
          deprecated: normEntry.deprecated || null
        },
        normEntry.fn
      );
    }
  };

  const regMethodFn = (name, params, entry) => regFn(`e:${name}(${params})`, entry);

  // --- runOnKeys (all signatures from player.lua) ---
  const toggleRunOnKeys = (state, ply, on, filter = null) => {
    if (!isValidPlayer(ply)) return throwPly(state, "Invalid player for runOnKeys!", null);

    if (Number(on) !== 0) {
      if (!keyAlert.has(state)) keyAlert.set(state, new Map());
      // No filter (or an empty array) allows all keys.
      const values = Array.isArray(filter) ? filter.slice(1).filter((v) => v !== undefined) : [];
      const filterSet = values.length > 0 ? new Set(values.map((k) => String(k))) : true;
      keyAlert.get(state).set(ply.entIndex, filterSet);
    } else if (keyAlert.has(state)) {
      const plys = keyAlert.get(state);
      plys.delete(ply.entIndex);
      if (plys.size === 0) keyAlert.delete(state);
    }
    return null;
  };

  const runOnKeysPly = {
    fn: (state, [ply, on, filter]) => toggleRunOnKeys(state, ply, on, filter),
    ret: null,
    cost: 20
  };
  const runOnKeysArray = {
    fn: (state, [plys, on, filter]) => {
      const list = Array.isArray(plys) ? plys.slice(1) : [];
      for (const ply of list) toggleRunOnKeys(state, ply, on, filter);
    },
    ret: null,
    cost: 20
  };

  regFn("runOnKeys(e,n)", runOnKeysPly);
  regFn("runOnKeys(en)", runOnKeysPly);
  regFn("runOnKeys(e,n,r)", runOnKeysPly);
  regFn("runOnKeys(enr)", runOnKeysPly);
  regFn("runOnKeys(r,n)", runOnKeysArray);
  regFn("runOnKeys(rn)", runOnKeysArray);
  regFn("runOnKeys(r,n,r)", runOnKeysArray);
  regFn("runOnKeys(rnr)", runOnKeysArray);

  // keyClk / keyClkPressed / keyClkPressedBind
  const keyClkEntry = {
    fn: (state) => state?.data?.runOnKeys?.runByKey || NO_ENTITY,
    ret: "e",
    cost: 1,
    nodiscard: true,
    deprecated: "Use the keyPressed event instead"
  };
  regFn("keyClk()", keyClkEntry);

  const keyClkPlyEntry = {
    fn: (state, [ply]) => {
      const ks = state?.data?.runOnKeys;
      if (!ks || !isValidEntity(ply) || ks.runByKey !== ply) return 0;
      return ks.KeyWasReleased ? -1 : 1;
    },
    ret: "n",
    cost: 1,
    nodiscard: true,
    deprecated: "Use the keyPressed event instead"
  };
  regFn("keyClk(e)", keyClkPlyEntry);

  regFn("keyClkPressed()", {
    fn: (state) => state?.data?.runOnKeys?.pressedKey || "",
    ret: "s",
    cost: 1,
    nodiscard: true,
    deprecated: "Use the keyPressed event instead"
  });

  regFn("keyClkPressedBind()", {
    fn: (state) => state?.data?.runOnKeys?.pressedBind || "",
    ret: "s",
    cost: 1,
    nodiscard: true,
    deprecated: "Use the keyPressed event instead"
  });

  // --- Use Support ---
  regFn("runOnUse(n)", {
    fn: (state, [val]) => {
      if (Number(val) !== 0) useChips.add(state);
      else useChips.delete(state);
    },
    ret: null,
    cost: 50,
    nodiscard: true,
    deprecated: "Use the chipUsed event instead"
  });

  regFn("useClk()", {
    fn: (state) => state?.data?.runByUse || NO_ENTITY,
    ret: "e",
    cost: 1,
    nodiscard: true,
    deprecated: "Use the chipUsed event instead"
  });

  // --- Player info & queries ---
  regFn("player(n)", {
    fn: (_s, [userId]) =>
      playerWorld.getAll().find((p) => p.userId === Number(userId)) || NO_ENTITY,
    ret: "e",
    cost: 5
  });

  regFn("players()", {
    fn: () => toE2Array(playerWorld.getAll()),
    ret: "r",
    cost: 10
  });

  regFn("playersAdmins()", {
    fn: () => toE2Array(playerWorld.getAll().filter((p) => p.admin || p.superAdmin)),
    ret: "r",
    cost: 10
  });

  regFn("playersSuperAdmins()", {
    fn: () => toE2Array(playerWorld.getAll().filter((p) => p.superAdmin)),
    ret: "r",
    cost: 10
  });

  regMethodFn("getUserGroup", "", {
    fn: (s, [ply]) => (!isValidPlayer(ply) ? throwPly(s, "Expected a Player!", "") : ply.userGroup),
    ret: "s",
    cost: 5
  });

  regMethodFn("isAdmin", "", {
    fn: (s, [ply]) => (!isValidPlayer(ply) ? 0 : ply.admin || ply.superAdmin ? 1 : 0),
    ret: "n",
    cost: 5
  });

  regMethodFn("isSuperAdmin", "", {
    fn: (s, [ply]) => (!isValidPlayer(ply) ? 0 : ply.superAdmin ? 1 : 0),
    ret: "n",
    cost: 5
  });

  regMethodFn("shootPos", "", {
    fn: (s, [ply]) => (!isValidPlayer(ply) ? throwPly(s, "Expected a Player!", [0, 0, 0]) : toTriple(ply.eyePos)),
    ret: "v",
    cost: 8
  });

  regMethodFn("eye", "", {
    fn: (s, [ply]) => (!isValidPlayer(ply) ? throwPly(s, "Expected a Player!", [0, 0, 0]) : [1, 0, 0]),
    ret: "v",
    cost: 8
  });

  regMethodFn("eyeAngles", "", {
    fn: (s, [ply]) => (!isValidPlayer(ply) ? throwPly(s, "Expected a Player!", [0, 0, 0]) : toTriple(ply.eyeAngles)),
    ret: "a",
    cost: 8
  });

  regMethodFn("eyeAnglesVehicle", "", {
    fn: (s, [ply]) => (!isValidPlayer(ply) ? throwPly(s, "Expected a Player!", [0, 0, 0]) : toTriple(ply.eyeAngles)),
    ret: "a",
    cost: 8
  });

  regMethodFn("steamID", "", {
    fn: (s, [ply]) => (!isValidPlayer(ply) ? throwPly(s, "Expected a Player!", "") : ply.steamId),
    ret: "s",
    cost: 5
  });

  regMethodFn("steamID64", "", {
    fn: (s, [ply]) => (!isValidPlayer(ply) ? throwPly(s, "Expected a Player!", "") : ply.steamId64),
    ret: "s",
    cost: 5
  });

  regMethodFn("accountID", "", {
    fn: (s, [ply]) => (!isValidPlayer(ply) ? throwPly(s, "Expected a Player!", -1) : ply.accountId),
    ret: "n",
    cost: 5
  });

  regMethodFn("userID", "", {
    fn: (s, [ply]) => (!isValidPlayer(ply) ? throwPly(s, "Expected a Player!", -1) : ply.userId),
    ret: "n",
    cost: 5
  });

  regMethodFn("armor", "", {
    fn: (s, [ply]) => (!isValidPlayer(ply) ? throwPly(s, "Expected a Player!", 0) : ply.armor),
    ret: "n",
    cost: 5
  });

  regMethodFn("isCrouch", "", {
    fn: (_s, [ply]) => (isValidPlayer(ply) && ply.crouching ? 1 : 0),
    ret: "n",
    cost: 5
  });

  regMethodFn("isFlashlightOn", "", {
    fn: (_s, [ply]) => (isValidPlayer(ply) && ply.flashlight ? 1 : 0),
    ret: "n",
    cost: 5
  });

  regMethodFn("isSpeaking", "", {
    fn: (_s, [ply]) => (isValidPlayer(ply) && ply.speaking ? 1 : 0),
    ret: "n",
    cost: 5
  });

  regMethodFn("isTyping", "", {
    fn: (_s, [ply]) => (isValidPlayer(ply) && ply.typing ? 1 : 0),
    ret: "n",
    cost: 1
  });

  regMethodFn("isBot", "", {
    fn: (_s, [ply]) => (isValidPlayer(ply) && ply.bot ? 1 : 0),
    ret: "n",
    cost: 5
  });

  regMethodFn("frags", "", {
    fn: (_s, [ply]) => (isValidPlayer(ply) ? ply.frags : 0),
    ret: "n",
    cost: 5
  });

  regMethodFn("deaths", "", {
    fn: (_s, [ply]) => (isValidPlayer(ply) ? ply.deaths : 0),
    ret: "n",
    cost: 5
  });

  regMethodFn("team", "", {
    fn: (_s, [ply]) => (isValidPlayer(ply) ? ply.team : 0),
    ret: "n",
    cost: 5
  });

  regMethodFn("keyPressed", "s", {
    fn: (_s, [ply, key]) => {
      if (!isValidPlayer(ply) || !ply.keystate) return 0;
      return ply.keystate[String(key || "").toLowerCase()] ? 1 : 0;
    },
    ret: "n",
    cost: 2
  });

  // entity:keyForward() ... entity:keyRightTurn(): ply:KeyDown(IN_*)
  const IN_KEY_FUNCTIONS = {
    keyForward: IN_BINDS.forward,
    keyLeft: IN_BINDS.moveleft,
    keyBack: IN_BINDS.back,
    keyRight: IN_BINDS.moveright,
    keyJump: IN_BINDS.jump,
    keyAttack1: IN_BINDS.attack,
    keyAttack2: IN_BINDS.attack2,
    keyUse: IN_BINDS.use,
    keyReload: IN_BINDS.reload,
    keyZoom: IN_BINDS.zoom,
    keyWalk: IN_BINDS.walk,
    keySprint: IN_BINDS.speed,
    keyDuck: IN_BINDS.duck,
    keyLeftTurn: IN_BINDS.left,
    keyRightTurn: IN_BINDS.right
  };
  for (const [name, bind] of Object.entries(IN_KEY_FUNCTIONS)) {
    regMethodFn(name, "", {
      fn: (_s, [ply]) => (playerWorld.isBindDown(ply, bind) ? 1 : 0),
      ret: "n",
      cost: 2
    });
  }

  regMethodFn("ping", "", {
    fn: (_s, [ply]) => (isValidPlayer(ply) ? ply.ping : 0),
    ret: "n",
    cost: 5
  });

  regMethodFn("timeConnected", "", {
    fn: (_s, [ply]) => (isValidPlayer(ply) ? playerWorld.getTimeConnected(ply) : 0),
    ret: "n",
    cost: 5
  });

  regMethodFn("vehicle", "", {
    fn: (_s, [ply]) => (isValidPlayer(ply) ? ply.vehicle || NO_ENTITY : NO_ENTITY),
    ret: "e",
    cost: 5
  });

  regMethodFn("inVehicle", "", {
    fn: (_s, [ply]) => (isValidPlayer(ply) && ply.inVehicle ? 1 : 0),
    ret: "n",
    cost: 5
  });

  regMethodFn("inNoclip", "", {
    fn: (_s, [ply]) => (isValidPlayer(ply) && ply.noclip ? 1 : 0),
    ret: "n",
    cost: 5
  });

  regMethodFn("inGodMode", "", {
    fn: (_s, [ply]) => (isValidPlayer(ply) && ply.godMode ? 1 : 0),
    ret: "n",
    cost: 5
  });

  regMethodFn("aimEntity", "", {
    fn: (_s, [ply]) => (isValidPlayer(ply) ? ply.aimEntity || NO_ENTITY : NO_ENTITY),
    ret: "e",
    cost: 10
  });

  regMethodFn("aimPos", "", {
    fn: (_s, [ply]) => (isValidPlayer(ply) ? toTriple(ply.aimPos) : [0, 0, 0]),
    ret: "v",
    cost: 10
  });

  regMethodFn("aimNormal", "", {
    fn: (_s, [ply]) => (isValidPlayer(ply) ? toTriple(ply.aimNormal) : [0, 0, 0]),
    ret: "v",
    cost: 10
  });

  // --- Teams ---
  regFn("teamName(n)", { fn: (_s, [t]) => TEAM_NAMES.get(Number(t)) || "", ret: "s", cost: 5 });
  regFn("teamScore(n)", { fn: (_s, [t]) => teamScores.get(Number(t)) || 0, ret: "n", cost: 5 });
  regFn("teamDeaths(n)", { fn: (_s, [t]) => teamDeaths.get(Number(t)) || 0, ret: "n", cost: 5 });
  regFn("teamFrags(n)", { fn: (_s, [t]) => teamFrags.get(Number(t)) || 0, ret: "n", cost: 5 });
  regFn("teamColor(n)", { fn: (_s, [t]) => toTriple(teamColors.get(Number(t)) || [255, 255, 255]), ret: "v", cost: 5 });
  regFn("teamMembers(n)", {
    fn: (_s, [t]) => toE2Array(playerWorld.getAll().filter((p) => p.team === Number(t))),
    ret: "r",
    cost: 5
  });
  regFn("teamMemberCount(n)", {
    fn: (_s, [t]) => playerWorld.getAll().filter((p) => p.team === Number(t)).length,
    ret: "n",
    cost: 5
  });
  regFn("teamPlayers(n)", {
    fn: (_s, [t]) => playerWorld.getAll().filter((p) => p.team === Number(t)).length,
    ret: "n",
    cost: 5,
    deprecated: "Use function teamMemberCount instead"
  });
  regFn("teams()", {
    fn: () => toE2Array(Array.from(TEAM_NAMES.keys()).sort((a, b) => a - b)),
    ret: "r",
    cost: 10
  });

  // --- Connect / Disconnect / Death / Respawn helpers ---
  const legacyToggle = (set) => (state, [v]) => {
    if (Number(v) !== 0) set.add(state);
    else set.delete(state);
  };
  const deprecatedEvent = (name) => `Use the ${name} event instead`;
  const legacyClk = (key, name) => ({
    fn: (s) => (s?.data?.[key] ? 1 : 0),
    ret: "n",
    cost: 3,
    nodiscard: true,
    deprecated: deprecatedEvent(name)
  });

  const deathEntry = (state, ply, key) => {
    if (!isValidEntity(ply)) return throwPly(state, "Invalid player!", null);
    if (!isValidPlayer(ply)) return throwPly(state, "Expected a Player, got Entity", null);
    return playerWorld.deathList.get(ply.entIndex)?.[key] ?? null;
  };
  const spawnEntry = (state, ply, key) => {
    if (!isValidEntity(ply)) return throwPly(state, "Invalid player!", null);
    if (!isValidPlayer(ply)) return throwPly(state, "Expected a Player, got Entity", null);
    return playerWorld.spawnList.get(ply.entIndex)?.[key] ?? null;
  };

  regFn("runOnPlayerConnect(n)", {
    fn: legacyToggle(spawnAlert),
    ret: null,
    cost: 3,
    deprecated: deprecatedEvent("playerConnected")
  });
  regFn("playerConnectClk()", legacyClk("runBySpawn", "playerConnected"));
  regFn("lastConnectedPlayer()", {
    fn: () => playerWorld.lastJoined || NO_ENTITY,
    ret: "e",
    cost: 3,
    nodiscard: true,
    deprecated: deprecatedEvent("playerConnected")
  });

  regFn("runOnPlayerDisconnect(n)", {
    fn: legacyToggle(leaveAlert),
    ret: null,
    cost: 3,
    deprecated: deprecatedEvent("playerDisconnected")
  });
  regFn("playerDisconnectClk()", legacyClk("runByLeave", "playerDisconnected"));
  regFn("lastDisconnectedPlayer()", {
    fn: () => playerWorld.lastLeft || NO_ENTITY,
    ret: "e",
    cost: 3,
    nodiscard: true,
    deprecated: deprecatedEvent("playerDisconnected")
  });

  const deathInfo = (fn, ret) => ({
    fn,
    ret,
    cost: 5,
    nodiscard: true,
    deprecated: deprecatedEvent("playerDeath")
  });
  regFn("runOnDeath(n)", {
    fn: legacyToggle(deathAlert),
    ret: null,
    cost: 5,
    deprecated: deprecatedEvent("playerDeath")
  });
  regFn("deathClk()", { ...legacyClk("runByDeath", "playerDeath"), cost: 5 });
  regFn("lastDeathTime()", deathInfo(() => playerWorld.lastDeath.timestamp || 0, "n"));
  regFn("lastDeathTime(e)", deathInfo((s, [ply]) => deathEntry(s, ply, "timestamp") || 0, "n"));
  regFn("lastDeathVictim()", deathInfo(() => playerWorld.lastDeath.victim || NO_ENTITY, "e"));
  regFn("lastDeathInflictor()", deathInfo(() => playerWorld.lastDeath.inflictor || NO_ENTITY, "e"));
  regFn("lastDeathInflictor(e)", deathInfo((s, [ply]) => deathEntry(s, ply, "inflictor") || NO_ENTITY, "e"));
  regFn("lastDeathAttacker()", deathInfo(() => playerWorld.lastDeath.attacker || NO_ENTITY, "e"));
  regFn("lastDeathAttacker(e)", deathInfo((s, [ply]) => deathEntry(s, ply, "attacker") || NO_ENTITY, "e"));

  const spawnInfo = (fn, ret) => ({
    fn,
    ret,
    cost: 5,
    nodiscard: true,
    deprecated: deprecatedEvent("playerSpawn")
  });
  regFn("runOnSpawn(n)", {
    fn: legacyToggle(respawnAlert),
    ret: null,
    cost: 5,
    deprecated: deprecatedEvent("playerSpawn")
  });
  regFn("spawnClk()", { ...legacyClk("runByRespawned", "playerSpawn"), cost: 5 });
  regFn("lastSpawnTime()", spawnInfo(() => playerWorld.lastSpawn.timestamp || 0, "n"));
  regFn("lastSpawnTime(e)", spawnInfo((s, [ply]) => spawnEntry(s, ply, "timestamp") || 0, "n"));
  regFn("lastSpawnedPlayer()", spawnInfo(() => playerWorld.lastSpawn.ply || NO_ENTITY, "e"));

  // --- usercmd / movedata ---
  const num = (v) => Number(v) || 0;
  regFn("xuc:getMouseDeltaX()", { fn: (_s, [cmd]) => (isUserCmd(cmd) ? num(cmd.mouseX) : 0), ret: "n", cost: 1 });
  regFn("xuc:getMouseDeltaY()", { fn: (_s, [cmd]) => (isUserCmd(cmd) ? num(cmd.mouseY) : 0), ret: "n", cost: 1 });
  regFn("xuc:getForwardMove()", { fn: (_s, [cmd]) => (isUserCmd(cmd) ? num(cmd.forwardMove) : 0), ret: "n", cost: 1 });
  regFn("xuc:getSideMove()", { fn: (_s, [cmd]) => (isUserCmd(cmd) ? num(cmd.sideMove) : 0), ret: "n", cost: 1 });
  regFn("xuc:getUpMove()", { fn: (_s, [cmd]) => (isUserCmd(cmd) ? num(cmd.upMove) : 0), ret: "n", cost: 1 });
  regFn("xmv:getForwardSpeed()", { fn: (_s, [mv]) => (isMoveData(mv) ? num(mv.forwardSpeed) : 0), ret: "n", cost: 1 });
  regFn("xmv:getSideSpeed()", { fn: (_s, [mv]) => (isMoveData(mv) ? num(mv.sideSpeed) : 0), ret: "n", cost: 1 });
  regFn("xmv:getUpSpeed()", { fn: (_s, [mv]) => (isMoveData(mv) ? num(mv.upSpeed) : 0), ret: "n", cost: 1 });
  regFn("xmv:getMaxSpeed()", { fn: (_s, [mv]) => (isMoveData(mv) ? num(mv.maxSpeed) : 0), ret: "n", cost: 1 });
  regFn("xmv:getMoveAngles()", {
    fn: (_s, [mv]) => (isMoveData(mv) ? toTriple(mv.moveAngles) : [0, 0, 0]),
    ret: "a",
    cost: 1
  });

  // Friends / permissions safe stubs
  regMethodFn("friends", "", { fn: () => [], ret: "r", cost: 2 });
  regMethodFn("trusts", "e", { fn: (_s, [ply, whom]) => (ply === whom ? 1 : 0), ret: "n", cost: 2 });
  regMethodFn("steamFriends", "", { fn: () => [], ret: "r", cost: 15 });
  regMethodFn("isSteamFriend", "e", { fn: () => 0, ret: "n", cost: 15 });
}
