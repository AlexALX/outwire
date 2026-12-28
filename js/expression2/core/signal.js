// js/expression2/core/signal.js
// Port of signal.lua: a chip executes other chips that wait for a signal of its group.
import { registerFunction } from "./init.js";

const SCOPE_OWN = 0; // chips of the same player
const SCOPE_ANYONE = 1;
const SCOPE_OTHERS = 2;
const DELAY_MS = 10;
const SENDER_COST = 80; // of each chip that a signal executes

export function registerSignalLib(registry) {
  const { __e2: e2 } = registry;
  /** What chips wait for: entity of the chip -> Set of keys, see getKey() */
  const handlers = new Map();
  /** Signals that were sent: key -> receiver -> signal. The same one is not sent twice. */
  let queue = new Map();

  // In the scope "own" the original has a list for each player
  const getKey = (scope, ownerId, group, name) => JSON.stringify([scope === SCOPE_OWN ? ownerId : scope, group, name]);

  const flush = () => {
    const signals = queue;
    queue = new Map();
    for (const receivers of signals.values()) {
      for (const [receiver, signal] of receivers) {
        const { context } = receiver;
        if (!receiver.valid || !context) continue;
        context.data.currentSignal = signal;
        context.chip.execute();
        delete context.data.currentSignal;
        if (signal.sender.valid && signal.sender.context) signal.sender.context.prf += SENDER_COST;
      }
    }
  };

  const post = (receiver, signal) => {
    if (receiver === signal.sender) return;
    if (queue.size === 0) registry.world.clock.createTimer(DELAY_MS, flush);
    const key = JSON.stringify([signal.group, signal.name]);
    if (!queue.has(key)) queue.set(key, new Map());
    queue.get(key).set(receiver, signal);
  };

  const createSignal = (sender, group, name, scope) => ({ group, name, scope, sender, senderId: sender.entIndex });

  /** @param {string|null} receiverOwner only chips of this player */
  const broadcast = (sender, group, name, scope, receiverOwner = null) => {
    const key = getKey(scope, sender.ownerId, group, name);
    for (const [receiver, keys] of handlers) {
      const { ownerId } = receiver;
      if (!keys.has(key) || (receiverOwner !== null && ownerId !== receiverOwner)) continue;
      if (scope === SCOPE_OTHERS && ownerId === sender.ownerId) continue;
      post(receiver, createSignal(sender, group, name, scope));
    }
  };

  const define = (sig, cost, ret, fn) => registerFunction(registry, sig, fn, cost, ret);

  define("signalSetGroup(s)", 5, "", (state, [group]) => {
    state.data.signalGroup = group;
  });
  define("signalGetGroup()", 5, "s", (state) => state.data.signalGroup);
  define("runOnSignal(s,n,n)", 5, "", ({ data, entity }, [name, anyScope, activate]) => {
    const scope = Math.min(Math.max(Math.floor(anyScope), SCOPE_OWN), SCOPE_OTHERS);
    const key = getKey(scope, entity.ownerId, data.signalGroup, name);
    if (!handlers.has(entity)) handlers.set(entity, new Set());
    if (activate !== 0) handlers.get(entity).add(key);
    else handlers.get(entity).delete(key);
  });

  const defineClk = (params, matches) =>
    define(`signalClk(${params})`, 1, "n", (state, args) => {
      const signal = state.data.currentSignal;
      return signal && matches(signal, ...args) ? 1 : 0;
    });
  defineClk("", () => true);
  defineClk("s", (signal, name) => signal.name === name);
  defineClk("s,n", (signal, name, scope) => signal.name === name && signal.scope === scope);
  defineClk("s,s", (signal, group, name) => signal.group === group && signal.name === name);
  defineClk("s,s,n", (signal, group, name, scope) =>
    signal.group === group && signal.name === name && signal.scope === scope);

  define("signalName()", 4, "s", (state) => state.data.currentSignal?.name ?? "");
  define("signalGroup()", 4, "s", (state) => state.data.currentSignal?.group ?? "");
  define("signalSender()", 4, "e", (state) => state.data.currentSignal?.sender ?? null);
  define("signalSenderId()", 4, "n", (state) => state.data.currentSignal?.senderId ?? 0);

  define("signalSetOnRemove(s,n)", 10, "", (state, [name, scope]) => {
    state.data.removeSignal = { group: state.data.signalGroup, name, scope };
  });
  define("signalClearOnRemove()", 10, "", (state) => {
    delete state.data.removeSignal;
  });

  define("signalSend(s,n)", 20, "", ({ data, entity }, [name, scope]) =>
    broadcast(entity, data.signalGroup, name, scope));
  define("signalSendDirect(s,e)", 10, "", ({ data, entity }, [name, receiver]) => {
    const { signalGroup: group } = data;
    // The other chip has to accept signals from anyone
    if (!receiver?.valid || !handlers.get(receiver)?.has(getKey(SCOPE_ANYONE, null, group, name))) return;
    post(receiver, createSignal(entity, group, name, SCOPE_ANYONE));
  });
  define("signalSendToPlayer(s,e)", 20, "", (state, [name, ply]) => {
    if (!ply?.valid || !ply.isPlayer) return;
    const ownerId = ply === registry.world.localPlayer ? "local" : ply.steamId;
    broadcast(state.entity, state.data.signalGroup, name, SCOPE_ANYONE, ownerId);
  });

  e2.registerCallback("construct", (state) => {
    state.data.signalGroup = "default";
  });
  e2.registerCallback("destruct", ({ data: { removeSignal }, entity }) => {
    handlers.delete(entity);
    if (removeSignal) broadcast(entity, removeSignal.group, removeSignal.name, removeSignal.scope);
  });
}
