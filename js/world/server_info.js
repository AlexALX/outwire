// js/world/server_info.js
// What a server of the game tells about itself: GetHostName(), game.GetMap() and so on.

/** @param {object} [options] values that are different, by the same names */
export const createServerInfo = (options = {}) => Object.freeze({
  dedicated: options.dedicated ? 1 : 0,
  gamemode: String(options.gamemode ?? "Sandbox"),
  map: String(options.map ?? "e2js_sandbox"),
  maxPlayers: Number.isFinite(Number(options.maxPlayers)) ? Number(options.maxPlayers) : 1,
  hostname: String(options.hostname ?? "e2js"),
  hostip: String(options.hostip ?? "127.0.0.1"),
  isLan: options.isLan === false ? 0 : 1,
  serverUUID: String(options.serverUUID ?? "00000000-0000-0000-0000-000000000000"),
  singleplayer: options.singleplayer === false ? 0 : 1
});
