import { getConstraintType } from "../../world/constraints.js";
import { isValidEntity } from "../../world/entities.js";
import { getWiredEntities, toE2Array } from "../../wire/wirelib.js";

function buildFilter(filters = []) {
  const lookup = Object.create(null);
  const list = Array.isArray(filters) ? filters : [];

  if (list.length === 0 || (list.length === 1 && list[0] === "")) {
    lookup.Constraints = true;
    lookup.Parented = true;
    lookup.Wires = true;
    return lookup;
  }

  for (let raw of list) {
    if (typeof raw !== "string") continue;
    let bool = true;
    if (raw.startsWith("-") || raw.startsWith("!")) {
      bool = false;
      raw = raw.slice(1);
    }
    let key = getConstraintType(raw);
    if (key === "Constraint") key = "Constraints";
    else if (key === "Parent" || key === "Parents") key = "Parented";
    else if (key === "Wire") key = "Wires";

    if (key === "All") {
      if (bool) {
        lookup.Constraints = true;
        lookup.Parented = true;
        lookup.Wires = true;
      }
    } else {
      lookup[key] = bool;
    }
  }
  return lookup;
}

function ent1or2(ent, con, num = null) {
  if (!con) return null;
  const target = num != null ? con[num - 1] : con;
  if (!target) return null;
  if (target.ent1 && target.ent1 === ent) return target.ent2 || null;
  return target.ent1 || null;
}

/** The entity and all that it is connected to: only by constraints, or by everything in the lookup of buildFilter(). */
export function collectConnected(registry, ent, lookup = null, out = [], seen = new Set()) {
  if (!isValidEntity(ent) || seen.has(ent)) return out;
  const { constraints: graph, entities: world } = registry.world;
  seen.add(ent);
  out.push(ent);
  const others = graph.getConstraintsFor(ent, lookup).flatMap((con) => con.ents);
  if (lookup?.Wires) others.unshift(...getWiredEntities(registry, ent));
  if (lookup?.Parented) others.unshift(graph.getParent(ent, world), ...graph.getChildren(ent, world));
  for (const other of others) collectConnected(registry, other, lookup, out, seen);
  return out;
}

export function registerConstraintLib(registry) {
  const { constraints: graph, entities: world } = registry.world;
  const fns = registry?.functions;
  if (!fns) return;

  const regFn = (sig, entry) => {
    if (fns instanceof Map) fns.set(sig, entry);
    else fns[sig] = entry;
  };

  const regMethod = (name, params, entry) => {
    const p = String(params || "").trim();
    const methodSig = `e:${name}(${p})`;
    regFn(methodSig, entry);
    if (typeof registry?.__e2?.defineFunction === "function") {
      registry.__e2.defineFunction(
        { signature: methodSig, ret: entry.ret ?? "", rets: entry.ret ?? "", cost: entry.cost ?? 5 },
        entry.fn
      );
    }
  };

  const throwInvalid = (state, fallback) => {
    if (typeof state?.throw === "function") return state.throw("Invalid entity!", fallback);
    if (typeof state?.forceThrow === "function") state.forceThrow("Invalid entity!");
    return fallback;
  };

  regMethod("getConstraints", "", {
    fn: (s, [ent]) => {
      if (!isValidEntity(ent)) return throwInvalid(s, []);
      if (!graph.hasConstraints(ent)) return [];
      const res = collectConnected(registry, ent);
      res.shift();
      if (typeof s?.spendPrf === "function") s.spendPrf(res.length * 30);
      return toE2Array(res);
    },
    ret: "r",
    cost: 20,
    attrs: { deprecated: true, nodiscard: true }
  });

  const getConnectedFn = (s, [ent, ...filters]) => {
    if (!isValidEntity(ent)) return throwInvalid(s, []);
    const flatFilters = filters.length === 1 && Array.isArray(filters[0]) ? filters[0].slice(1) : filters;
    const res = collectConnected(registry, ent, buildFilter(flatFilters));
    if (typeof s?.spendPrf === "function") s.spendPrf(res.length * 30);
    return toE2Array(res);
  };
  regMethod("getConnectedEntities", "...", { fn: getConnectedFn, ret: "r", cost: 20, attrs: { nodiscard: true } });
  regMethod("getConnectedEntities", "r", { fn: getConnectedFn, ret: "r", cost: 20, attrs: { nodiscard: true } });

  regMethod("hasConstraints", "", {
    fn: (s, [ent]) => (!isValidEntity(ent) ? throwInvalid(s, 0) : graph.getConstraintsFor(ent).length),
    ret: "n",
    cost: 5
  });
  regMethod("hasConstraints", "s", {
    fn: (s, [ent, type]) => (!isValidEntity(ent) ? 0 : graph.getConstraintsFor(ent, buildFilter([type])).length),
    ret: "n",
    cost: 5
  });
  regMethod("isConstrained", "", {
    fn: (s, [ent]) => (!isValidEntity(ent) ? throwInvalid(s, 0) : graph.hasConstraints(ent) ? 1 : 0),
    ret: "n",
    cost: 5
  });

  regMethod("isWeldedTo", "", {
    fn: (s, [ent]) => {
      if (!isValidEntity(ent)) return throwInvalid(s, null);
      const list = graph.getConstraintsFor(ent, { Weld: true });
      return ent1or2(ent, list[0]);
    },
    ret: "e",
    cost: 5
  });
  regMethod("isWeldedTo", "n", {
    fn: (s, [ent, idx]) => {
      if (!isValidEntity(ent)) return throwInvalid(s, null);
      const list = graph.getConstraintsFor(ent, { Weld: true });
      return ent1or2(ent, list, Math.floor(Number(idx) || 0));
    },
    ret: "e",
    cost: 5
  });

  regMethod("isConstrainedTo", "", {
    fn: (s, [ent]) => (!isValidEntity(ent) ? throwInvalid(s, null) : ent1or2(ent, graph.getConstraintsFor(ent), 1)),
    ret: "e",
    cost: 5
  });
  regMethod("isConstrainedTo", "n", {
    fn: (s, [ent, idx]) =>
      !isValidEntity(ent) ? throwInvalid(s, null) : ent1or2(ent, graph.getConstraintsFor(ent), Math.floor(Number(idx) || 0)),
    ret: "e",
    cost: 5
  });
  regMethod("isConstrainedTo", "s", {
    fn: (s, [ent, type]) => {
      if (!isValidEntity(ent)) return throwInvalid(s, null);
      const list = graph.getConstraintsFor(ent, buildFilter([type]));
      return ent1or2(ent, list[0]);
    },
    ret: "e",
    cost: 5
  });
  regMethod("isConstrainedTo", "s,n", {
    fn: (s, [ent, type, idx]) => {
      if (!isValidEntity(ent)) return throwInvalid(s, null);
      const list = graph.getConstraintsFor(ent, buildFilter([type]));
      return ent1or2(ent, list, Math.floor(Number(idx) || 0));
    },
    ret: "e",
    cost: 5
  });

  regMethod("parent", "", {
    fn: (s, [ent]) => (!isValidEntity(ent) ? throwInvalid(s, null) : graph.getParent(ent, world)),
    ret: "e",
    cost: 5
  });
  regMethod("parentBone", "", {
    fn: (s, [ent]) => {
      if (!isValidEntity(ent)) return null;
      const parent = graph.getParent(ent, world);
      return parent ? (parent.bones?.[0] ?? null) : null;
    },
    ret: "b",
    cost: 5
  });
  regMethod("children", "", {
    fn: (s, [ent]) => (!isValidEntity(ent) ? [] : toE2Array(graph.getChildren(ent, world))),
    ret: "r",
    cost: 20
  });
}
