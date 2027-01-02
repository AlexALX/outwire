// js/world/constraints.js
// What holds entities together: welds, ropes and other constraints, and parents.

import { hasPhysics } from "./entity_methods.js";

const ONLY_ONCE = new Set(["Weld", "NoCollide"]);

/** The name of a type of constraints as the game writes it. */
export function getConstraintType(text) {
  const s = String(text ?? "");
  if (!s) return "";
  const cap = s.slice(0, 1).toUpperCase() + s.slice(1).toLowerCase();
  if (cap === "Nocollide") return "NoCollide";
  if (cap === "Advballsocket") return "AdvBallsocket";
  return cap;
}

/** Parents and children can be entities that only the side of the player knows, see EntityWorld.addLocal(). */
const findEntity = (world, id) => (id < 0 ? world.locals.get(id) ?? null : world.getById(id));

function checkFilter(constraintType, lookup) {
  if (!lookup) return true;
  if (lookup.Constraints && lookup[constraintType] !== false) return true;
  return lookup[constraintType] === true;
}

/**
 * What the module "constraint" of the game keeps of a constraint. A type can have more fields, as those of a rope are
 * in the original: length (in units) and color.
 * @typedef {{ id: number, type: string, ent1: object|null, ent2: object|null, ents: object[], valid: boolean }} Constraint
 */

export class ConstraintGraph {
  constructor() {
    this.constraints = []; // Constraint[]
    // Called with the constraint after it was made, has got other fields or was removed
    this.onAdd = new Set();
    this.onChange = new Set();
    this.onRemove = new Set();
    this.parentOf = new Map(); // childId -> parentId
    this.childrenOf = new Map(); // parentId -> Set(childId)
    this.nextId = 1;
  }

  /**
   * @param {object} [fields] what this type has in addition, see Constraint
   * @returns {Constraint}
   */
  addConstraint(type, ent1, ent2, fields = {}) {
    const con = {
      ...fields,
      id: this.nextId++,
      type: getConstraintType(type || "Weld"),
      ent1: ent1 || null,
      ent2: ent2 || null,
      ents: [ent1, ent2].filter(Boolean),
      valid: true
    };
    this.constraints.push(con);
    for (const cb of this.onAdd) cb(con);
    return con;
  }

  /**
   * constraint.Weld() and the others: both need physics or are the world, and a second weld or a second NoCollide of the same two does nothing.
   * @returns {Constraint|null} null: it is not possible
   */
  constrain(type, ent1, ent2, fields = {}) {
    if (ent1 === ent2 || ![ent1, ent2].every((ent) => ent?.isWorld || hasPhysics(ent))) return null;
    const isThere = ({ type: other, ents }) => other === type && ents.includes(ent1) && ents.includes(ent2);
    return ONLY_ONCE.has(type) && this.constraints.some(isThere) ? null : this.addConstraint(type, ent1, ent2, fields);
  }

  changeConstraint(con, fields) {
    Object.assign(con, fields);
    for (const cb of this.onChange) cb(con);
  }

  removeConstraint(con) {
    const index = this.constraints.indexOf(con);
    if (index === -1) return;
    con.valid = false;
    this.constraints.splice(index, 1);
    for (const cb of this.onRemove) cb(con);
  }

  /** constraint.RemoveAll(): constraints do not outlive their entities. */
  removeAll(ent) {
    for (const con of this.constraints.filter(({ ents }) => ents.includes(ent))) this.removeConstraint(con);
  }

  /** Nothing holds on to an entity that has gone. Those that chips have parented to it go with it, as in the game. */
  forget(ent, world) {
    this.removeAll(ent);
    this.removeParent(ent);
    for (const child of this.getChildren(ent, world, true)) {
      this.removeParent(child);
      if (child.isSpawned) world.remove(child);
    }
    this.childrenOf.delete(ent.entIndex);
  }

  setParent(child, parent) {
    if (!child?.entIndex) return;
    this.removeParent(child);
    if (!parent?.entIndex) return;
    for (let id = parent.entIndex; id !== undefined; id = this.parentOf.get(id)) if (id === child.entIndex) return; // no circles
    this.parentOf.set(child.entIndex, parent.entIndex);
    let set = this.childrenOf.get(parent.entIndex);
    if (!set) {
      set = new Set();
      this.childrenOf.set(parent.entIndex, set);
    }
    set.add(child.entIndex);
  }

  removeParent(child) {
    if (!child?.entIndex) return;
    const prevParent = this.parentOf.get(child.entIndex);
    if (prevParent !== undefined) {
      this.parentOf.delete(child.entIndex);
      this.childrenOf.get(prevParent)?.delete(child.entIndex);
    }
  }

  getParent(ent, world) {
    if (!ent?.entIndex || !world?.getById) return null;
    const pid = this.parentOf.get(ent.entIndex);
    return pid !== undefined ? findEntity(world, pid) : null;
  }

  /** @param {boolean} [withLocal] also those that only the side of the player knows */
  getChildren(ent, world, withLocal = false) {
    if (!ent?.entIndex || !world?.getById) return [];
    const set = this.childrenOf.get(ent.entIndex);
    if (!set) return [];
    const out = [];
    for (const id of set) {
      const e = id > 0 || withLocal ? findEntity(world, id) : null;
      if (e) out.push(e);
    }
    return out;
  }

  getConstraintsFor(ent, lookup = null) {
    if (!ent?.entIndex) return [];
    return this.constraints.filter((con) => {
      if (!con.valid) return false;
      const involved = con.ents.some((e) => e && e.entIndex === ent.entIndex);
      if (!involved) return false;
      if (lookup && !checkFilter(con.type, lookup)) return false;
      return true;
    });
  }

  hasConstraints(ent) {
    return this.getConstraintsFor(ent).length > 0;
  }
}
