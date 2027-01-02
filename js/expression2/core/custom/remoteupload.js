// js/expression2/core/custom/remoteupload.js
// Port of custom/remoteupload.lua: a chip gives other chips of its player new code.
import { getEntityOwner } from "../entity.js";
import { isValidEntity } from "../../../world/entities.js";
import { createE2Table } from "../../../wire/types.js";
import { registerFunction, registerMethod } from "../init.js";
import { getChipOwner } from "../selfaware.js";

const UPLOAD_INTERVAL = 1; // seconds
const INCLUDE_COST = 0.3;

export function registerRemoteUpload(registry) {
  const { clock, entities } = registry.world;
  const nextUploads = new Map(); // player -> when the next upload is possible

  const canUpload = (state, ent) => {
    const refuse = (message) => {
      state.throw(message);
      return false;
    };
    if (!isValidEntity(ent)) return refuse("Invalid entity!");
    if (ent.className !== "gmod_wire_expression2") return refuse("Cannot remoteSetCode non-expression2 chips!");
    const player = getChipOwner(registry, state);
    if (getEntityOwner(registry, state, ent) !== player) return refuse("You do not own this chip!");

    const now = clock.nowSec();
    if (now < (nextUploads.get(player) ?? 0)) return false;
    nextUploads.set(player, now + UPLOAD_INTERVAL);
    return true;
  };

  /** In the next tick: the chip may change its own code. Only chips of a circuit can get a new one. */
  const uploadLater = (upload) => clock.createTimer(0, () => upload(entities.circuit));

  registerMethod(registry, "entity", "remoteUpload(s)", (state, [ent, path]) => {
    if (canUpload(state, ent)) uploadLater((circuit) => circuit?.uploadFile(ent, path));
  }, 1000, "");

  registerMethod(registry, "entity", "remoteSetCode(s)", (state, [ent, code]) => {
    if (canUpload(state, ent)) uploadLater((circuit) => circuit?.upload(ent, code, {}));
  }, 250, "");

  registerMethod(registry, "entity", "remoteSetCode(s,t)", (state, [ent, code, { s, stypes }]) => {
    if (!canUpload(state, ent)) return;
    for (const path of Object.keys(s)) {
      state.prf += INCLUDE_COST;
      if (stypes[path] !== "s") state.forceThrow("Non-string value given to remoteSetCode");
    }
    const includeFiles = { ...s };
    uploadLater((circuit) => circuit?.upload(ent, code, includeFiles));
  }, 250, "");

  registerFunction(registry, "getCode()", (state) => state.source.code, 20, "s");

  registerFunction(registry, "getCodeIncludes()", (state) => {
    // By the paths of #include, which have no extension
    const files = Object.entries(state.source.includeFiles).map(([path, code]) => [path.replace(/\.txt$/i, ""), code]);
    state.prf += files.length * INCLUDE_COST;
    const table = createE2Table();
    for (const [path, code] of files) {
      table.s[path] = code;
      table.stypes[path] = "s";
    }
    table.size = files.length;
    return table;
  }, 20, "t");
}
