// js/wire/gates/serverinfo.js
// Port of wire/gates/serverinfo.lua.
import { makeVec } from "../../world/vector.js";

export const SERVER_GATES = {
  sv_hostname: {
    name: "Hostname",
    description: "Returns the server's hostname.",
    inputs: {},
    out: "s",
    output: (gate) => gate.world.serverInfo.hostname,
    label: (out) => `hostname = "${out}"`
  },
  sv_hostip: {
    name: "Host IP",
    description: "Returns the server's IP address.",
    inputs: {},
    out: "s",
    output: (gate) => gate.world.serverInfo.hostip,
    label: (out) => `hostip = "${out}"`
  },
  sv_map: {
    name: "Map",
    description: "Returns the current map name.",
    inputs: {},
    out: "s",
    output: (gate) => gate.world.serverInfo.map,
    label: (out) => `map = "${out}"`
  },
  sv_maxplayers: {
    name: "Max Players",
    description: "Returns the maximum number of players allowed on the server.",
    inputs: {},
    output: (gate) => gate.world.serverInfo.maxPlayers,
    label: (out) => `maxPlayers = ${out}`
  },
  sv_numplayers: {
    name: "Num Players",
    description: "Returns the current number of players on the server.",
    inputs: {},
    timed: true,
    output: (gate) => gate.world.players.getAll().length,
    label: (out) => `numPlayers = ${out}`
  },
  sv_airdensity: {
    name: "Air Density",
    description: "Returns the air density of the physics environment.",
    inputs: {},
    output: (gate) => gate.world.convars.getNumber("sv_air_density"),
    label: (out) => `airDensity = ${out}`
  },
  sv_propgravity: {
    name: "Prop Gravity",
    description: "Returns the gravity vector of the physics environment.",
    inputs: {},
    out: "v",
    output: (gate) => makeVec(0, 0, -gate.world.convars.getNumber("sv_gravity")),
    label: (out) => `propGravity = ${out}`
  },
  sv_tickinterval: {
    name: "Tick Interval",
    description: "Returns the server's tick interval in seconds.",
    inputs: {},
    timed: true,
    output: (gate) => gate.world.convars.getNumber("e2js_tick_interval_ms") / 1000,
    label: (out) => `tickInterval = ${out}`
  }
};
