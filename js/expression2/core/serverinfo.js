export function registerServerInfoLib(registry, options = {}) {
  const fns = registry?.functions;
  if (!fns) return;

  const regFn = (sig, entry) => {
    if (fns instanceof Map) fns.set(sig, entry);
    else fns[sig] = entry;
  };

  const convars = options.convars;
  const convarNumber = (name, fallback) => convars?.has(name) ? convars.getNumber(name) : fallback;
  const tickInterval = convarNumber("e2js_tick_interval_ms", 15) / 1000;
  const gravity = () => convarNumber("sv_gravity", 600);
  const propGravityVec = Array.isArray(options.propGravity)
    ? options.propGravity.slice(0, 3)
    : null;

  const info = {
    ...registry.world.serverInfo,
    numPlayers: Number.isFinite(Number(options.numPlayers)) ? Number(options.numPlayers) : 1,
    tickInterval,
    airDensity: Number.isFinite(Number(options.airDensity)) ? Number(options.airDensity) : 1.2,
    maxFrictionMass: Number.isFinite(Number(options.maxFrictionMass)) ? Number(options.maxFrictionMass) : 2500,
    minFrictionMass: Number.isFinite(Number(options.minFrictionMass)) ? Number(options.minFrictionMass) : 5,
    speedLimit: Number.isFinite(Number(options.speedLimit)) ? Number(options.speedLimit) : 3500,
    angSpeedLimit: Number.isFinite(Number(options.angSpeedLimit)) ? Number(options.angSpeedLimit) : 3600
  };

  if (typeof registry?.__e2?.registerConstant === "function") {
    registry.__e2.registerConstant("DEDICATED", info.dedicated, "n");
    registry.__e2.registerConstant("GAMEMODE", info.gamemode, "s");
    registry.__e2.registerConstant("MAP", info.map, "s");
    registry.__e2.registerConstant("MAXPLAYERS", info.maxPlayers, "n");
    registry.__e2.registerConstant("SERVERUUID", info.serverUUID, "s");
    registry.__e2.registerConstant("SINGLEPLAYER", info.singleplayer, "n");
    registry.__e2.registerConstant("TICKINTERVAL", info.tickInterval, "n");
  }

  regFn("map()", { fn: () => info.map, ret: "s", cost: 1, attrs: { deprecated: "Use the constant MAP instead" } });
  regFn("hostname()", { fn: () => info.hostname, ret: "s", cost: 1 });
  regFn("hostip()", { fn: () => info.hostip, ret: "s", cost: 1 });
  regFn("isLan()", { fn: () => info.isLan, ret: "n", cost: 1 });
  regFn("gamemode()", { fn: () => info.gamemode, ret: "s", cost: 1, attrs: { deprecated: "Use the constant GAMEMODE instead" } });
  regFn("serverUUID()", { fn: () => info.serverUUID, ret: "s", cost: 1, attrs: { deprecated: "Use the constant SERVERUUID instead" } });
  regFn("isSinglePlayer()", { fn: () => info.singleplayer, ret: "n", cost: 1, attrs: { deprecated: "Use the constant SINGLEPLAYER instead" } });
  regFn("isDedicated()", { fn: () => info.dedicated, ret: "n", cost: 1, attrs: { deprecated: "Use the constant DEDICATED instead" } });
  regFn("numPlayers()", { fn: () => info.numPlayers, ret: "n", cost: 1 });
  regFn("maxPlayers()", { fn: () => info.maxPlayers, ret: "n", cost: 1, attrs: { deprecated: "Use the constant MAXPLAYERS instead" } });
  regFn("gravity()", { fn: gravity, ret: "n", cost: 1 });
  regFn("propGravity()", { fn: () => propGravityVec ? propGravityVec.slice() : [0, 0, -gravity()], ret: "v", cost: 1 });
  regFn("airDensity()", { fn: () => convarNumber("sv_air_density", info.airDensity), ret: "n", cost: 1 });
  regFn("maxFrictionMass()", { fn: () => convarNumber("sv_max_friction_mass", info.maxFrictionMass), ret: "n", cost: 1 });
  regFn("minFrictionMass()", { fn: () => convarNumber("sv_min_friction_mass", info.minFrictionMass), ret: "n", cost: 1 });
  regFn("speedLimit()", { fn: () => convarNumber("sv_speed_limit", info.speedLimit), ret: "n", cost: 1 });
  regFn("angSpeedLimit()", { fn: () => convarNumber("sv_ang_speed_limit", info.angSpeedLimit), ret: "n", cost: 1 });
  regFn("tickInterval()", { fn: () => info.tickInterval, ret: "n", cost: 1, attrs: { deprecated: "Use the constant TICKINTERVAL instead" } });

  regFn("tickRealInterval()", {
    // engine.AbsoluteFrameTime() in Wiremod: the server frame time, not the chip's CPU time.
    fn: () => (Number(options.frameTime) > 0 ? Number(options.frameTime) : info.tickInterval),
    ret: "n",
    cost: 1
  });

  return info;
}