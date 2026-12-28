// js/world/constraints.js
// What holds entities together: welds, ropes and other constraints, and parents.

/** The name of a type of constraints as the game writes it. */
export function getConstraintType(text) {
  const s = String(text ?? "");
  if (!s) return "";
  const cap = s.slice(0, 1).toUpperCase() + s.slice(1).toLowerCase();
  if (cap === "Nocollide") return "NoCollide";
  if (cap === "Advballsocket") return "AdvBallsocket";
  return cap;
}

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

  setParent(child, parent) {
    if (!child?.entIndex) return;
    this.removeParent(child);
    if (!parent?.entIndex || child.entIndex === parent.entIndex) return;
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
    return pid !== undefined ? world.getById(pid) : null;
  }

  getChildren(ent, world) {
    if (!ent?.entIndex || !world?.getById) return [];
    const set = this.childrenOf.get(ent.entIndex);
    if (!set) return [];
    const out = [];
    for (const id of set) {
      const e = world.getById(id);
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
