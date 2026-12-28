// js/expression2/core/datasignal.js
// Port of datasignal.lua: values that chips send to each other. The receiver runs its main code for each of them.

import { toE2Array } from "../../wire/wirelib.js";
import { isValidEntity } from "../../world/entities.js";
import { registerFunction } from "./init.js";
import { getHash } from "./string.js";

// Who can get a signal and from whom a chip takes them
const SCOPE_OWN = 0; // only chips of the same player
const SCOPE_ANYONE = 2; // 1 is for friends, and there are none in our world
const SIGNAL_COST = 80;

const toScope = (scope) => Math.max(SCOPE_OWN, Math.min(SCOPE_ANYONE, Math.trunc(scope) || 0));
const isChip = (ent) => isValidEntity(ent) && Boolean(ent.context);

/** IsAllowed(): a signal to a group does not come back to its sender. */
function isAllowed(from, to, scope, isDirect) {
  if (!isChip(from) || !isChip(to) || (!isDirect && from === to)) return false;
  return from.ownerId === to.ownerId || (scope === SCOPE_ANYONE && to.context.data.datasignal.scope === SCOPE_ANYONE);
}

export function registerDataSignalLib(registry) {
  const { __e2: e2 } = registry;
  const groups = new Map(); // name -> Set of the entities of its chips
  let queue = [];

  const leaveGroup = ({ entity, data }, name) => {
    data.datasignal.groups.delete(name);
    groups.get(name)?.delete(entity);
    if (groups.get(name)?.size === 0) groups.delete(name);
  };
  const leaveAllGroups = (state) => {
    for (const name of [...state.data.datasignal.groups]) leaveGroup(state, name);
  };

  /** processQueue() */
  const flush = () => {
    const signals = queue;
    queue = [];
    for (const signal of signals) {
      if (!isChip(signal.from) || !isChip(signal.to)) continue;
      const { context } = signal.to;
      const previous = context.data.currentsignal;
      context.data.currentsignal = signal;
      context.chip.execute();
      context.data.currentsignal = previous;
    }
  };

  e2.registerCallback("construct", (state) => {
    state.data.datasignal = { groups: new Set(), scope: SCOPE_OWN };
  });
  e2.registerCallback("postexecute", (state) => {
    // The last execution of a chip: its signals go out now, later there is no sender any more
    if (state.entity.removing) flush();
  });
  e2.registerCallback("destruct", leaveAllGroups);

  /** @param {string|null} group null: the signal goes to one chip */
  const send = (state, to, scope, name, group, value, type) => {
    if (!isAllowed(state.entity, to, scope, group === null)) return false;
    state.spendPrf(SIGNAL_COST);
    if (queue.length === 0) registry.world.clock.createTimer(0, flush); // in the next tick
    queue.push({
      from: state.entity,
      to,
      name,
      group: group ?? "",
      value,
      type,
      hash: getHash(state, state.source.buffer)
    });
    return true;
  };

  /** 1 if all of them have got it */
  const sendToEach = (targets, sendTo) => (targets.map(sendTo).every(Boolean) ? 1 : 0);
  const sendToGroup = (state, scope, name, group, value, type) => {
    const targets = [...(groups.get(group) ?? [])];
    if (targets.length === 0) return 0;
    return sendToEach(targets, (ent) => send(state, ent, scope, name, group, value, type));
  };

  const define = (signature, cost, ret, fn) =>
    registerFunction(registry, signature, (state, args) => fn(state, ...args), cost, ret);
  const getScope = (state) => state.data.datasignal.scope;
  const getSignal = (state) => state.data.currentsignal ?? null;

  e2.registerCallback("postinit", () => {
    for (const { id, label } of e2.getTypes()) {
      if (id === "xgt") continue;
      define(`dsSendDirect(s,e,${id})`, 20, "n", (state, name, ent, value) =>
        sendToEach([ent], (to) => send(state, to, SCOPE_ANYONE, name, null, value, id)));
      define(`dsSendDirect(s,r,${id})`, 25, "n", (state, name, entities, value) =>
        sendToEach([...entities.slice(1)], (to) => send(state, to, SCOPE_ANYONE, name, null, value, id)));
      define(`dsSend(s,s,${id})`, 30, "n", (state, name, group, value) =>
        sendToGroup(state, getScope(state), name, group, value, id));
      define(`dsSend(s,s,n,${id})`, 30, "n", (state, name, group, scope, value) =>
        sendToGroup(state, toScope(scope), name, group, value, id));
      define(`dsGet${label}()`, 15, id, (state) => {
        const signal = getSignal(state);
        return signal?.type === id ? signal.value : e2.createDefault(id);
      });
    }
  });

  define("dsJoinGroup(s)", 10, "", (state, name) => {
    if (name === "") return;
    state.data.datasignal.groups.add(name);
    if (!groups.has(name)) groups.set(name, new Set());
    groups.get(name).add(state.entity);
  });
  define("dsLeaveGroup(s)", 10, "", leaveGroup);
  define("dsClearGroups()", 10, "", leaveAllGroups);
  define("dsGetGroups()", 5, "r", (state) => toE2Array([...state.data.datasignal.groups]));

  define("dsSetScope(n)", 5, "", (state, scope) => {
    state.data.datasignal.scope = toScope(scope);
  });
  define("dsGetScope()", 5, "n", getScope);

  define("dsClk()", 1, "n", (state) => (getSignal(state) ? 1 : 0));
  define("dsClk(s)", 1, "n", (state, name) => (getSignal(state)?.name === name ? 1 : 0));
  define("dsClkName()", 1, "s", (state) => getSignal(state)?.name ?? "");
  define("dsGetType()", 1, "s", (state) =>
    e2.getTypes().find(({ id }) => id === getSignal(state)?.type)?.label.toLowerCase() ?? "");
  define("dsGetSender()", 1, "e", (state) => getSignal(state)?.from ?? null);
  define("dsGetGroup()", 1, "s", (state) => getSignal(state)?.group ?? "");
  define("dsGetHash()", 1, "n", (state) => getSignal(state)?.hash ?? 0);

  const probe = (state, group, scope) =>
    toE2Array([...(groups.get(group) ?? [])].filter((ent) => isAllowed(state.entity, ent, scope, false)));
  define("dsProbe(s)", 20, "r", (state, group) => probe(state, group, getScope(state)));
  define("dsProbe(s,n)", 20, "r", (state, group, scope) => probe(state, group, toScope(scope)));
}
