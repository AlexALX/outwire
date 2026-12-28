// js/expression2/chip/quotas.js
// How much a chip may do: the quotas from the convars, and the load of a chip measured against them.

import { describeOverload } from "./places.js";

const CONVARS = Object.freeze({
  wire_expression2_unlimited: {
    value: 1, type: "integer", min: 0, max: 1,
    description: "1 = use fixed unlimited quotas (soft/hard 1000000, tick 100000, no time quota)"
  },
  wire_expression2_quotasoft: { value: 10000, min: 1 },
  wire_expression2_quotahard: { value: 100000, min: 1 },
  wire_expression2_quotatick: { value: 25000, min: 1 },
  wire_expression2_quotatime: {
    value: -1, min: -1, description: "Time in ms that all E2s of one player can consume (-1 is infinite)"
  },
  wire_expression2_quota_global: {
    value: -1, min: -1, description: "Time in ms that the E2s of all players can consume together (-1 is infinite)"
  },
  wire_expression2_quota_average: {
    value: 100, min: 1, description: "Chip load window width in ticks (prfbench averaging)"
  }
});

// These replace the convars, which keep their values, while wire_expression2_unlimited is on
const UNLIMITED = Object.freeze({ soft: 1000000, hard: 1000000, tick: 100000, time: -1, globalTime: -1 });

/** e2_softquota, e2_hardquota, e2_tickquota, e2_timequota, e2_globalmax and e2_timeaverage of the original. */
export class Quotas {
  constructor(convars) {
    for (const [name, { value, ...options }] of Object.entries(CONVARS)) {
      convars.define(name, value, { type: "number", ...options });
    }
    this.convars = convars;
    this.update();
    convars.onChange((name) => {
      if (name in CONVARS) this.update();
    });
  }

  update() {
    const get = (name) => this.convars.getNumber(`wire_expression2_${name}`);
    const { soft, hard, tick, time, globalTime } = get("unlimited") !== 0 ? UNLIMITED : {
      soft: get("quotasoft"),
      hard: get("quotahard"),
      tick: get("quotatick"),
      time: get("quotatime") * 0.001,
      globalTime: get("quota_global") * 0.001
    };
    this.soft = soft;
    this.hard = hard;
    this.tick = tick; // of prf in one tick
    this.time = time; // of all chips of a player in a tick, in seconds, less than 0: there is no limit
    this.globalTime = globalTime; // the same for all chips
    this.averageWeight = 1 / get("quota_average");
  }
}

/**
 * The quotas for all chips of a registry. They and their convars exist since the first call, so pages
 * with a console make it at the start.
 * @returns {Quotas}
 */
export function getQuotas(registry) {
  if (!registry.quotas) {
    registry.quotas = new Quotas(registry.world.convars);
    registry.world.clock.onThink(() => limitCpuTime(registry));
  }
  return registry.quotas;
}

/** The hook "E2_Think": stops the slowest chips while the chips of a player, or all together, need too much time. */
function limitCpuTime({ __e2: e2, quotas }) {
  const { globalTime, time } = quotas;
  if (time <= 0 && globalTime <= 0) return;

  const players = [...new Set(e2.getContexts().map(({ entity }) => entity.ownerId))];
  const stopSlowest = (ownerId, message) => {
    const contexts = e2.getContexts().filter(({ entity }) => entity.ownerId === ownerId);
    const [slowest] = contexts.sort((a, b) => b.timebench - a.timebench);
    slowest.chip.fail(describeOverload(message, slowest));
  };
  if (time > 0) {
    for (const ownerId of players) {
      while (e2.getTotalTime(ownerId) > time) stopSlowest(ownerId, "Per-player time quota exceeded");
    }
  }
  if (globalTime <= 0) return;
  const loads = players.map((ownerId) => ({ ownerId, time: e2.getTotalTime(ownerId) }));
  if (loads.reduce((total, load) => total + load.time, 0) <= globalTime) return;
  loads.sort((a, b) => b.time - a.time);
  stopSlowest(loads[0].ownerId, "Global time quota exceeded");
}

/** How often a chip thinks, in ms: what it uses until then counts together. */
export const THINK_INTERVAL = 30.303;

/** ENT:UpdatePerf(), in ENT:Think(): the average load, and what is over the soft quota adds up for the hard one. */
export function updatePerf(context) {
  const { averageWeight: weight, soft } = context.quotas;
  context.prfbench = context.prfbench * (1 - weight) + context.prf * weight;
  context.prfcount = Math.max(0, context.prfcount + context.prf - soft);
  context.timebench = context.timebench * (1 - weight) + context.time * weight;
  context.startTick();
}

/**
 * The load of a chip as the tip in cl_init.lua says it. Like there this uses the convars themselves (GetConVar(...):GetInt()), not
 * the values that wire_expression2_unlimited enforces.
 * @returns {{ ops: string, cpu: string, used: number }} used: how much of its bar is dark, from 0 to 1
 */
export function describeLoad({ prfbench, prfcount, quotas, timebench }) {
  const getQuota = (name) => Math.trunc(quotas.convars.getNumber(name));
  const softRatio = prfbench / getQuota("wire_expression2_quotasoft");
  const hardRatio = prfcount / getQuota("wire_expression2_quotahard");
  const hardText = hardRatio > 0.33 ? ` (+${Math.round(hardRatio * 100)}%)` : "";
  const softShare = 0.7; // of the bar
  return {
    ops: `${Math.trunc(prfbench)} ops, ${Math.trunc(softRatio * 100)}%${hardText}`,
    cpu: `cpu time: ${Math.trunc(timebench * 1000000)}us`,
    used: Math.max(0, Math.min(softShare * Math.min(softRatio, 1) + (1 - softShare) * hardRatio, 1))
  };
}

/** What is left of earlier ticks counts too. */
export function isOverHardQuota({ prf, prfcount, quotas }) {
  return prfcount + prf - quotas.soft > quotas.hard;
}
