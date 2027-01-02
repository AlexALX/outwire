import { registerOperator } from "./init.js";
import { getHash } from "./string.js";
import { createE2Table } from "../../wire/types.js";

const NON_ALLOWED_TYPES = new Set(["xgt"]);

function getUid(state) {
  return String(
    state?.uid ??
      state?.ownerId ??
      state?.entity?.ownerId ??
      state?.chipId ??
      "default"
  );
}

function isGTable(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value) && value.__isGTable);
}

function makeGTable() {
  return Object.defineProperty(Object.create(null), "__isGTable", {
    value: true,
    enumerable: false
  });
}

function spendPrf(state, cost) {
  if (!state || !Number.isFinite(cost) || cost <= 0) return;
  if (typeof state.spendPrf === "function") state.spendPrf(cost);
  else if (typeof state.addPrf === "function") state.addPrf(cost);
}

export function createGlobalVarsStore() {
  return {
    byUid: new Map(), // uid -> Map(groupName -> gtable)
    shared: new Map(), // groupName -> gtable
    safe: new Map(), // hash -> gtable
    clearAll() {
      this.byUid.clear();
      this.shared.clear();
      this.safe.clear();
    }
  };
}

export function registerGTableLib(registry, options = {}) {
  const e2 = registry?.__e2;
  if (!e2) return null;

  const store = options.store ?? registry.__gvars ?? createGlobalVarsStore();
  registry.__gvars = store;

  const getUserGroups = (state) => {
    const uid = getUid(state);
    let groups = store.byUid.get(uid);
    if (!groups) {
      groups = new Map();
      store.byUid.set(uid, groups);
    }
    return groups;
  };

  const getOrCreateGroup = (map, key) => {
    const k = String(key ?? "default");
    let tbl = map.get(k);
    if (!tbl) {
      tbl = makeGTable();
      map.set(k, tbl);
    }
    return tbl;
  };

  const getLegacyState = (state) => {
    if (!state.data) state.data = Object.create(null);
    if (!state.data.gvars) {
      state.data.gvars = { group: "default", shared: 0 };
    }
    return state.data.gvars;
  };

  const getLegacyBucket = (state) => {
    const legacy = getLegacyState(state);
    if (legacy.shared === 1) {
      return getOrCreateGroup(store.shared, legacy.group);
    }
    return getOrCreateGroup(getUserGroups(state), legacy.group);
  };

  // Register gtable type (xgt)
  if (typeof e2.registerType === "function") {
    e2.registerType("gtable", "xgt", null, (v) => !isGTable(v));
  }
  registry.types?.add?.("gtable");

  registerOperator(registry, "is", "xgt", "n", (_state, tbl) => (isGTable(tbl) ? 1 : 0), 1);

  // gTable / gTableSafe
  e2.defineFunction({ signature: "gTable(s):xgt", ret: "xgt", cost: 1 }, (state, args) =>
    getOrCreateGroup(getUserGroups(state), args?.[0])
  );

  e2.defineFunction({ signature: "gTable(s,n):xgt", ret: "xgt", cost: 1 }, (state, args) => {
    const groupName = String(args?.[0] ?? "default");
    const shared = Number(args?.[1]) !== 0;
    if (!shared) return getOrCreateGroup(getUserGroups(state), groupName);
    return getOrCreateGroup(store.shared, groupName);
  });

  e2.defineFunction({ signature: "gTableSafe(n):xgt", ret: "xgt", cost: 1 }, (state, args) => {
    const shared = Number(args?.[0]) !== 0;
    const hash = String(getHash(state, state.source.buffer));
    if (!shared) return getOrCreateGroup(getUserGroups(state), hash);
    return getOrCreateGroup(store.safe, hash);
  });

  // gRemoveAll / gtable methods
  e2.setCost(5);
  e2.defineFunction({ signature: "gRemoveAll()", cost: 5 }, (state) => {
    const groups = getUserGroups(state);
    for (const tbl of groups.values()) {
      spendPrf(state, 0.3);
      for (const key of Object.keys(tbl)) {
        spendPrf(state, 0.3);
        delete tbl[key];
      }
    }
    groups.clear();
  });

  e2.defineFunction({ signature: "gtable:clear()", cost: 5 }, (state, args) => {
    const tbl = args?.[0];
    if (!isGTable(tbl)) return;
    for (const key of Object.keys(tbl)) {
      delete tbl[key];
      spendPrf(state, 0.3);
    }
  });

  e2.defineFunction({ signature: "gtable:count():n", ret: "n", cost: 5 }, (state, args) => {
    const tbl = args?.[0];
    if (!isGTable(tbl)) return 0;
    const keys = Object.keys(tbl);
    spendPrf(state, keys.length / 3);
    return keys.length;
  });

  e2.defineFunction({ signature: "gtable:toTable():t", ret: "t", cost: 5 }, (state, args) => {
    const tbl = args?.[0];
    const ret = createE2Table();
    if (!isGTable(tbl)) return ret;

    for (const key of Object.keys(tbl)) {
      spendPrf(state, 3);
      let typeId = key.slice(0, 1);
      let index = key.slice(1);
      if (typeId === "x") {
        typeId = key.slice(0, 3);
        index = key.slice(3);
      }
      ret.s[index] = tbl[key];
      ret.stypes[index] = typeId;
      ret.size += 1;
    }
    return ret;
  });

  const registerIndexOpsForType = (typeId, fallbackZero) => {
    const getf = (_state, gtable, key) => {
      if (!isGTable(gtable)) return fallbackZero();
      const k = `${typeId}${String(key)}`;
      return Object.prototype.hasOwnProperty.call(gtable, k) ? gtable[k] : fallbackZero();
    };

    const setf = (_state, gtable, key, value) => {
      if (!isGTable(gtable)) return value;
      gtable[`${typeId}${String(key)}`] = value;
      return value;
    };

    for (const keyType of ["s", "n"]) {
      registerOperator(registry, "indexget", `xgt,${keyType},${typeId}`, typeId, getf, 6);
      registerOperator(registry, "indexset", `xgt,${keyType},${typeId}`, "", setf, 6);
    }
  };

  // Keys are texts here, so there is only foreach(K:string, V:type = G). As in the original it
  // ends at the first value of another type.
  const registerIteratorForType = (typeId) => {
    registerOperator(registry, "iter", `s,${typeId},=,xgt`, "", (_state, tbl) => () => {
      const entries = Object.entries(tbl ?? {});
      const end = entries.findIndex(([key]) => !key.startsWith(typeId));
      return end < 0 ? entries : entries.slice(0, end);
    }, 2);
  };

  const registerHelpersForType = (typeId, typeLabel, fallbackZero) => {
    e2.defineFunction(
      { signature: `gtable:remove${typeLabel}(s):${typeId}`, ret: typeId, cost: 15 },
      (_state, args) => {
        const [tbl, key] = args || [];
        if (!isGTable(tbl)) return fallbackZero();
        const k = `${typeId}${String(key)}`;
        if (!Object.prototype.hasOwnProperty.call(tbl, k)) return fallbackZero();
        const val = tbl[k];
        delete tbl[k];
        return val;
      }
    );

    e2.defineFunction({ signature: `gRemoveAll${typeLabel}s()`, cost: 15 }, (state) => {
      const groups = getUserGroups(state);
      for (const tbl of groups.values()) {
        for (const k of Object.keys(tbl)) {
          spendPrf(state, 0.3);
          if (k.startsWith(typeId)) delete tbl[k];
        }
      }
    });

    e2.defineFunction({ signature: `gRemoveAll${typeLabel}s(s)`, cost: 15 }, (state, args) => {
      const groupName = String(args?.[0] ?? "");
      const tbl = getUserGroups(state).get(groupName);
      if (!tbl) return;
      for (const k of Object.keys(tbl)) {
        spendPrf(state, 0.3);
        if (k.startsWith(typeId)) delete tbl[k];
      }
    });
  };

  e2.registerCallback("postinit", () => {
    for (const { id, label } of e2.getTypes()) {
      if (NON_ALLOWED_TYPES.has(id)) continue;
      const fallbackZero = () => e2.createDefault(id);
      registerIndexOpsForType(id, fallbackZero);
      registerIteratorForType(id);
      registerHelpersForType(id, label, fallbackZero);
    }
  });

  // Deprecated compatibility helpers
  const legacyTypes = [
    ["Str", "s", ""],
    ["Num", "n", 0],
    ["Ent", "e", null],
    ["Vec", "v", [0, 0, 0]],
    ["Ang", "a", [0, 0, 0]]
  ];

  e2.defineFunction({ signature: "gSetGroup(s)", cost: 1, deprecated: true }, (state, args) => {
    getLegacyState(state).group = String(args?.[0] ?? "default");
  });
  e2.defineFunction({ signature: "gGetGroup():s", ret: "s", cost: 1, deprecated: true }, (state) =>
    getLegacyState(state).group
  );
  e2.defineFunction({ signature: "gShare(n)", cost: 1, deprecated: true }, (state, args) => {
    getLegacyState(state).shared = Math.max(0, Math.min(1, Number(args?.[0]) || 0));
  });
  e2.defineFunction({ signature: "gGetShare():n", ret: "n", cost: 1, deprecated: true }, (state) =>
    getLegacyState(state).shared
  );
  e2.defineFunction({ signature: "gResetGroup()", cost: 1, deprecated: true }, (state) => {
    getLegacyState(state).group = "default";
  });

  for (const [suffix, typeId, zero] of legacyTypes) {
    for (const keyType of ["s", "n"]) {
      e2.defineFunction(
        { signature: `gSet${suffix}(${keyType},${typeId})`, cost: 18, deprecated: true },
        (state, args) => {
          const tbl = getLegacyBucket(state);
          tbl[`${typeId}${String(args?.[0] ?? "")}`] = args?.[1];
        }
      );
      e2.defineFunction(
        { signature: `gGet${suffix}(${keyType}):${typeId}`, ret: typeId, cost: 18, deprecated: true },
        (state, args) => {
          const tbl = getLegacyBucket(state);
          const k = `${typeId}${String(args?.[0] ?? "")}`;
          return Object.prototype.hasOwnProperty.call(tbl, k) ? tbl[k] : zero;
        }
      );
      e2.defineFunction(
        { signature: `gDelete${suffix}(${keyType}):${typeId}`, ret: typeId, cost: 18, deprecated: true },
        (state, args) => {
          const tbl = getLegacyBucket(state);
          const k = `${typeId}${String(args?.[0] ?? "")}`;
          if (!Object.prototype.hasOwnProperty.call(tbl, k)) return zero;
          const val = tbl[k];
          delete tbl[k];
          return val;
        }
      );
    }
    e2.defineFunction({ signature: `gDeleteAll${suffix}()`, cost: 15, deprecated: true }, (state) => {
      const tbl = getLegacyBucket(state);
      for (const k of Object.keys(tbl)) {
        spendPrf(state, 0.3);
        if (k.startsWith(typeId)) delete tbl[k];
      }
    });
  }

  e2.registerCallback("construct", (state) => {
    getLegacyState(state);
    getUserGroups(state);
  });

  return store;
}
