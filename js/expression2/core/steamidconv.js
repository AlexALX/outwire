// js/expression2/core/steamidconv.js
// Port of steamidconv.lua: util.SteamIDFrom64() and util.SteamIDTo64() of the game.
import { registerFunction } from "./init.js";

const FIRST_ID = 76561197960265728n; // of a player in the public universe

function toSteamId(communityId) {
  const id = /^\d{1,20}$/.test(communityId) ? BigInt(communityId) - FIRST_ID : -1n;
  return id < 0n ? "STEAM_0:0:0" : `STEAM_0:${id % 2n}:${id / 2n}`;
}

function toCommunityId(steamId) {
  const [, last, half] = /^STEAM_[0-5]:([01]):(\d{1,10})$/.exec(steamId) ?? [];
  return half === undefined ? "0" : String(FIRST_ID + BigInt(half) * 2n + BigInt(last));
}

export function registerSteamIdConversion(registry) {
  registerFunction(registry, "steamIDFrom64(s)", (_state, [id]) => toSteamId(id), 5, "s");
  registerFunction(registry, "steamIDTo64(s)", (_state, [id]) => toCommunityId(id), 5, "s");
}
