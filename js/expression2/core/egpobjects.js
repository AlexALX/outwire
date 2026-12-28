// js/expression2/core/egpobjects.js
// The E2 "egpobject" type (xeo), ported from
// lua/entities/gmod_wire_expression2/core/egpobjects.lua.
//
// An egpobject value is the object stored in the screen's RenderTable, so
// changing it through its methods changes what the screen draws.

import { makeVec, makeVec2, makeVec4 } from "../../world/vector.js";
import { isE2Table } from "../../wire/types.js";
import {
  create,
  getGlobalPos,
  getGlobalVertices,
  hasObject,
  isAllowed,
  removeObject,
  resolveScreen,
  setOrder,
  setParent,
  unParent,
  validEGP
} from "../../wire/egp/egplib.js";
import { clamp, localToWorld2D } from "../../wire/egp/geometry.js";
import { EGP_OBJECT_CLASSES, NULL_EGPOBJECT, isEgpObject, isValidEgpObject } from "../../wire/egp/objects.js";
import {
  createEgpRegistrar,
  e2Array,
  markUpdate,
  materialToString,
  objectVertices,
  sendObject,
  v2,
  v3,
  v4,
  verticesFromArgs,
  verticesFromArray
} from "./egpfunctions.js";

export const EGP_OBJECT_TYPE_ID = "xeo";

export { NULL_EGPOBJECT, isEgpObject, isValidEgpObject };

/** Fields E2 code may read and write by name, with their E2 types. */
export const EGP_ALLOWED_ARGS = Object.freeze({
  x: "n",
  x2: "n",
  y: "n",
  y2: "n",
  z: "n",
  w: "n",
  h: "n",
  r: "n",
  g: "n",
  b: "n",
  a: "n",
  size: "n",
  angle: "n",
  fidelity: "n",
  radius: "n",
  valign: "n",
  halign: "n",
  text: "s",
  font: "s",
  material: "s"
});

/** Allowed fields of an E2 table, with the right types. */
function convertTable(tbl) {
  const converted = {};
  if (!isE2Table(tbl)) return converted;
  for (const [k, v] of Object.entries(tbl.s)) {
    if (EGP_ALLOWED_ARGS[k] !== undefined && EGP_ALLOWED_ARGS[k] === tbl.stypes[k]) converted[k] = v;
  }
  return converted;
}

export function registerEgpObjects(registry) {
  if (!registry?.__e2) return;
  const e2 = registry.__e2;
  const { reg } = createEgpRegistrar(registry);
  const invalid = "Invalid EGP Object";

  e2.registerType("egpobject", EGP_OBJECT_TYPE_ID, NULL_EGPOBJECT, (v) => !isEgpObject(v));

  e2.defineOperator({ name: "is", pars: "xeo", rets: "n", cost: 2 }, (_s, obj) => (isValidEgpObject(obj) ? 1 : 0));
  e2.defineOperator({ name: "eq", pars: "xeo,xeo", rets: "n", cost: 2 }, (_s, a, b) => (a === b ? 1 : 0));

  /**
   * Common prologue of most methods: the object must be valid and its screen
   * editable by the chip. Returns the screen or null.
   */
  const editable = (s, obj) => {
    if (!isValidEgpObject(obj)) {
      s.throw(invalid);
      return null;
    }
    const egp = obj.EGP;
    return isAllowed(s, egp) ? egp : null;
  };
  const apply = (s, obj, changed) => {
    if (changed) sendObject(s, obj.EGP, obj);
  };
  const method = (signature, ret, cost, fn) => reg(`xeo:${signature}`, ret, cost, fn);

  // ---------------------------------------------------------------- Table modification
  method("modify(t)", "xeo", 10, (s, [obj, tbl]) => {
    if (!isValidEgpObject(obj)) return obj;
    // Costs nothing more, as the action "Update" of the original does nothing
    if (isAllowed(s, obj.EGP) && obj.editObject(convertTable(tbl))) markUpdate(s, obj.EGP);
    return obj;
  });

  // ---------------------------------------------------------------- Order
  method("setOrder(n)", "", 15, (s, [obj, order]) => {
    const egp = obj?.EGP;
    if (!isAllowed(s, egp)) return;
    const [found, k] = hasObject(egp, obj.index);
    if (found && setOrder(egp, k, order)) apply(s, obj, true);
  });
  method("getOrder()", "n", 15, (s, [obj]) => {
    const egp = obj?.EGP;
    if (!isAllowed(s, egp)) return -1;
    const [found, k] = hasObject(egp, obj.index);
    return found ? k + 1 : -1;
  });
  for (const [name, dir] of [["setOrderAbove", 1], ["setOrderBelow", -1]]) {
    method(`${name}(xeo)`, "", 15, (s, [obj, other]) => {
      const egp = obj?.EGP;
      if (!isAllowed(s, egp)) return;
      if (!isValidEgpObject(obj) && !isValidEgpObject(other)) return s.throw(invalid);
      const [found, k] = hasObject(egp, obj.index);
      if (found && hasObject(egp, other?.index)[0] && setOrder(egp, k, other.index, dir)) apply(s, obj, true);
    });
  }

  // ---------------------------------------------------------------- Text
  method("setText(s)", "", 7, (s, [obj, text]) => {
    if (editable(s, obj)) apply(s, obj, obj.set("text", String(text)));
  });
  method("setText(s,s,n)", "", 7, (s, [obj, text, font, size]) => {
    if (editable(s, obj)) apply(s, obj, obj.editObject({ text: String(text), font: String(font), size }));
  });
  method("setAlign(n)", "", 7, (s, [obj, h]) => {
    if (editable(s, obj)) apply(s, obj, obj.set("halign", clamp(h, 0, 2)));
  });
  method("setAlign(n,n)", "", 7, (s, [obj, h, v]) => {
    if (editable(s, obj)) apply(s, obj, obj.editObject({ valign: clamp(v, 0, 2), halign: clamp(h, 0, 2) }));
  });
  method("setFiltering(n)", "", 7, (s, [obj, f]) => {
    if (editable(s, obj)) apply(s, obj, obj.set("filtering", clamp(f, 0, 3)));
  });
  const fontTooLong = (s, font) => {
    if (String(font).length > 30) {
      s.throw("Font string is too long!");
      return true;
    }
    return false;
  };
  method("setFont(s)", "", 7, (s, [obj, font]) => {
    if (!editable(s, obj) || fontTooLong(s, font)) return;
    apply(s, obj, obj.set("font", String(font)));
  });
  method("setFont(s,n)", "", 7, (s, [obj, font, size]) => {
    if (!editable(s, obj) || fontTooLong(s, font)) return;
    apply(s, obj, obj.editObject({ font: String(font), size }));
  });

  // ---------------------------------------------------------------- 3DTracker
  method("setPos(v)", "", 10, (s, [obj, pos]) => {
    const [target_x, target_y, target_z] = v3(pos);
    if (editable(s, obj)) apply(s, obj, obj.editObject({ target_x, target_y, target_z }));
  });

  // ---------------------------------------------------------------- Size & position
  method("setSize(xv2)", "", 7, (s, [obj, size]) => {
    const [w, h] = v2(size);
    if (editable(s, obj)) apply(s, obj, obj.editObject({ w, h }));
  });
  method("setSize(n,n)", "", 7, (s, [obj, w, h]) => {
    if (editable(s, obj)) apply(s, obj, obj.editObject({ w, h }));
  });
  method("setSize(n)", "", 7, (s, [obj, size]) => {
    if (editable(s, obj)) apply(s, obj, obj.set("size", size));
  });
  method("setPos(xv2)", "", 7, (s, [obj, pos]) => {
    const [x, y] = v2(pos);
    if (editable(s, obj)) apply(s, obj, obj.setPos(x, y));
  });
  method("setPos(n,n)", "", 7, (s, [obj, x, y]) => {
    if (editable(s, obj)) apply(s, obj, obj.setPos(x, y));
  });
  method("setPos(n,n,n,n)", "", 7, (s, [obj, x, y, x2, y2]) => {
    if (editable(s, obj)) apply(s, obj, obj.setPos(x, y, undefined, x2, y2));
  });
  method("setAngle(n)", "", 7, (s, [obj, angle]) => {
    if (editable(s, obj)) apply(s, obj, obj.set("angle", angle));
  });
  method("setPos(n,n,n)", "", 7, (s, [obj, x, y, angle]) => {
    if (editable(s, obj)) apply(s, obj, obj.setPos(x, y, angle));
  });
  method("rotateAroundAxis(xv2,xv2,n)", "", 7, (s, [obj, worldpos, axispos, angle]) => {
    if (!editable(s, obj) || obj.x === undefined || obj.y === undefined) return;
    const [wx, wy] = v2(worldpos);
    const [ax, ay] = v2(axispos);
    const w = localToWorld2D(ax, ay, 0, wx, wy, -angle);
    apply(s, obj, obj.setPos(w.x, w.y, -w.yaw));
  });

  // ---------------------------------------------------------------- Vertices
  const setVertices = (s, obj, vertices) => {
    if (!isValidEgpObject(obj)) return s.throw(invalid);
    if (!obj.vertices) return;
    if (obj.set("vertices", vertices)) markUpdate(s, obj.EGP);
  };
  method("setVertices(r)", "", 7, (s, [obj, arr]) => {
    if (!Array.isArray(arr) || arr.length - 1 < 3) {
      if (!isValidEgpObject(obj)) s.throw(invalid);
      return;
    }
    setVertices(s, obj, verticesFromArray(s, arr));
  });
  method("setVertices(...)", "", 7, (s, [obj, ...rest], types = []) => {
    if (rest.length < 3) {
      if (!isValidEgpObject(obj)) s.throw(invalid);
      return;
    }
    setVertices(s, obj, verticesFromArgs(s, rest, types));
  });

  // ---------------------------------------------------------------- Color & material
  method("setColor(xv4)", "", 7, (s, [obj, c]) => {
    const [r, g, b, a] = v4(c);
    if (editable(s, obj)) apply(s, obj, obj.editObject({ r, g, b, a }));
  });
  method("setColor(v)", "", 7, (s, [obj, c]) => {
    const [r, g, b] = v3(c);
    if (editable(s, obj)) apply(s, obj, obj.editObject({ r, g, b }));
  });
  method("setColor(n,n,n,n)", "", 7, (s, [obj, r, g, b, a]) => {
    if (editable(s, obj)) apply(s, obj, obj.editObject({ r, g, b, a }));
  });
  method("setAlpha(n)", "", 7, (s, [obj, a]) => {
    if (editable(s, obj)) apply(s, obj, obj.set("a", a));
  });
  method("setMaterial(s)", "", 7, (s, [obj, material]) => {
    if (editable(s, obj)) apply(s, obj, obj.set("material", String(material ?? "")));
  });
  method("setMaterialFromScreen(e)", "", 7, (s, [obj, gpu]) => {
    if (!editable(s, obj)) return;
    const target = resolveScreen(gpu);
    if (target) apply(s, obj, obj.set("material", target));
  });
  method("setFidelity(n)", "", 7, (s, [obj, f]) => {
    if (editable(s, obj)) apply(s, obj, obj.editObject({ fidelity: clamp(f, 3, 180) }));
  });
  method("getFidelity()", "n", 7, (_s, [obj]) => obj?.fidelity ?? -1);

  // ---------------------------------------------------------------- Parenting
  method("parentTo(xeo)", "", 7, (s, [obj, parent]) => {
    if (!isValidEgpObject(obj) || !isValidEgpObject(parent)) return s.throw(invalid);
    const egp = obj.EGP;
    if (egp !== parent.EGP) return s.throw(invalid);
    if (!isAllowed(s, egp)) return;
    apply(s, obj, setParent(egp, obj, parent)[0]);
  });
  method("parentTo(n)", "", 7, (s, [obj, parentIndex]) => {
    const egp = editable(s, obj);
    if (egp) apply(s, obj, setParent(egp, obj, parentIndex)[0]);
  });
  reg("xwl:egpParent(xeo,xeo)", "", 7, (s, [ref, child, parent]) => {
    const egp = resolveScreen(ref);
    if (!isAllowed(s, egp)) return;
    if (!validEGP(egp)) return s.throw("Invalid wirelink!");
    if (!isValidEgpObject(child) || !isValidEgpObject(parent) || child.EGP !== egp || parent.EGP !== egp) {
      return s.throw(invalid);
    }
    if (setParent(egp, child, parent)[0]) sendObject(s, egp, child);
  });
  method("trackerParent(e)", "", 7, (s, [obj, parent]) => {
    if (!isValidEgpObject(obj)) return s.throw(invalid);
    if (!parent || parent.valid === false) return;
    if (!isAllowed(s, obj.EGP)) return;
    if (obj.NeedsConstantUpdate && obj.parententity !== parent) {
      obj.parententity = parent;
      apply(s, obj, true);
    }
  });
  method("trackerParent()", "e", 7, (s, [obj]) => {
    if (!isValidEgpObject(obj)) return s.throw(invalid, null);
    const parent = obj.parententity;
    return parent && parent.valid !== false ? parent : null;
  });
  method("parentToCursor()", "", 7, (s, [obj]) => {
    const egp = editable(s, obj);
    if (egp) apply(s, obj, setParent(egp, obj, -1)[0]);
  });
  method("unparent()", "", 7, (s, [obj]) => {
    const egp = editable(s, obj);
    if (egp) apply(s, obj, unParent(egp, obj)[0]);
  });
  method("parentIndex()", "n", 7, (s, [obj]) => {
    if (!isValidEgpObject(obj)) return s.throw(invalid, 0);
    return obj.parent ?? 0;
  });
  method("parent()", "xeo", 7, (s, [obj]) => {
    if (!isValidEgpObject(obj)) return s.throw(invalid, NULL_EGPOBJECT);
    return hasObject(obj.EGP, obj.parent)[2] ?? NULL_EGPOBJECT;
  });

  // ---------------------------------------------------------------- Remove, hide, draw
  reg("xwl:egpRemove(xeo)", "", 7, (s, [ref, obj]) => {
    const egp = resolveScreen(ref);
    if (!isAllowed(s, egp) || !isValidEgpObject(obj)) return;
    removeObject(egp, obj.index, s);
    obj.empty();
    markUpdate(s, egp);
  });
  method("remove()", "", 7, (s, [obj]) => {
    if (!isValidEgpObject(obj)) return;
    const egp = obj.EGP;
    if (!isAllowed(s, egp)) return;
    removeObject(egp, obj.index, s);
    obj.empty();
    markUpdate(s, egp);
  });
  method("draw()", "", 7, (s, [obj]) => {
    if (!isValidEgpObject(obj) || !obj._nodraw) return;
    const egp = obj.EGP;
    delete obj._nodraw;
    if (!isAllowed(s, egp)) return;
    // The hidden object itself goes back on the screen, so references to it
    // keep working (Wiremod creates a new object here).
    const [found, k] = hasObject(egp, obj.index);
    if (found) egp.RenderTable[k] = obj;
    else egp.RenderTable.push(obj);
    sendObject(s, egp, obj);
  });
  method("hide()", "", 7, (s, [obj]) => {
    if (!isValidEgpObject(obj) || obj._nodraw) return;
    const egp = obj.EGP;
    if (!isAllowed(s, egp)) return;
    removeObject(egp, obj.index, s);
    obj._nodraw = true;
    markUpdate(s, egp);
  });
  method("isVisible()", "n", 7, (_s, [obj]) => (isValidEgpObject(obj) && !obj._nodraw ? 1 : 0));

  // ---------------------------------------------------------------- Getters
  method("globalPos()", "v", 20, (s, [obj]) => {
    if (!isValidEgpObject(obj)) return s.throw(invalid, makeVec(0, 0, 0));
    const [, pos] = getGlobalPos(obj.EGP, obj);
    return makeVec(pos.x, pos.y, pos.angle);
  });
  method("globalVertices()", "r", 20, (s, [obj]) => {
    if (!isValidEgpObject(obj)) return s.throw(invalid, e2Array([]));
    if (obj.verticesindex != null) {
      const data = getGlobalVertices(obj.EGP, obj);
      if (data.vertices) {
        s.spendPrf(0.1 * data.vertices.length);
        return e2Array(data.vertices.map((p) => makeVec2(p.x, p.y)));
      }
      if (data.x !== undefined && data.y !== undefined && data.x2 !== undefined && data.y2 !== undefined) {
        return e2Array([makeVec2(data.x, data.y), makeVec2(data.x2, data.y2)]);
      }
    }
    return e2Array([]);
  });
  reg("xwl:egpHasObject(xeo)", "n", 20, (_s, [ref, obj]) => {
    const egp = resolveScreen(ref);
    return egp && obj?.EGP === egp ? 1 : 0;
  });

  method("getPos()", "xv2", 3, (s, [obj]) => {
    if (!isValidEgpObject(obj)) return s.throw(invalid, makeVec2(-1, -1));
    return obj.x !== undefined && obj.y !== undefined ? makeVec2(obj.x, obj.y) : makeVec2(-1, -1);
  });
  method("getPosAng()", "v", 3, (s, [obj]) => {
    if (!isValidEgpObject(obj)) return s.throw(invalid, makeVec(-1, -1, -1));
    return obj.x !== undefined && obj.y !== undefined && obj.angle !== undefined
      ? makeVec(obj.x, obj.y, obj.angle)
      : makeVec(-1, -1, -1);
  });
  method("getSize()", "xv2", 3, (s, [obj]) => {
    if (!isValidEgpObject(obj)) return s.throw(invalid, makeVec2(-1, -1));
    return obj.w !== undefined && obj.h !== undefined ? makeVec2(obj.w, obj.h) : makeVec2(-1, -1);
  });
  method("getSizeNum()", "n", 3, (s, [obj]) => {
    if (!isValidEgpObject(obj)) return s.throw(invalid, -1);
    return obj.size ?? -1;
  });
  method("getColor4()", "xv4", 3, (s, [obj]) => {
    if (!isValidEgpObject(obj)) return s.throw(invalid, makeVec4(-1, -1, -1, -1));
    return obj.a !== undefined ? makeVec4(obj.r, obj.g, obj.b, obj.a) : makeVec4(-1, -1, -1, -1);
  });
  method("getColor()", "v", 3, (s, [obj]) => {
    if (!isValidEgpObject(obj)) return s.throw(invalid, makeVec(-1, -1, -1));
    return obj.r !== undefined ? makeVec(obj.r, obj.g, obj.b) : makeVec(-1, -1, -1);
  });
  method("getAlpha()", "n", 3, (s, [obj]) => {
    if (!isValidEgpObject(obj)) return s.throw(invalid, -1);
    return obj.a ?? -1;
  });
  method("getAngle()", "n", 3, (s, [obj]) => {
    if (!isValidEgpObject(obj)) return s.throw(invalid, -1);
    return obj.angle ?? -1;
  });
  method("getMaterial()", "s", 3, (s, [obj]) => {
    if (!isValidEgpObject(obj)) return s.throw(invalid, "");
    return materialToString(obj.material);
  });
  method("getRadius()", "n", 3, (s, [obj]) => {
    if (!isValidEgpObject(obj)) return s.throw(invalid, -1);
    return obj.radius ?? -1;
  });
  method("getVertices()", "r", 10, (_s, [obj]) => (isEgpObject(obj) ? objectVertices(obj) : e2Array([])));
  method("getObjectType()", "s", 4, (_s, [obj]) => obj?.Name ?? "Unknown");

  // ---------------------------------------------------------------- Copies
  reg("xwl:egpCopy(n,xeo)", "xeo", 15, (s, [ref, index, from]) => {
    const egp = resolveScreen(ref);
    if (!isAllowed(s, egp)) return NULL_EGPOBJECT;
    if (!validEGP(egp)) return s.throw("Invalid wirelink!", NULL_EGPOBJECT);
    if (!isValidEgpObject(from)) return s.throw("Invalid EGPObject", NULL_EGPOBJECT);
    const copy = from.toArgs();
    copy.index = index;
    const [changed, obj] = create(from.ID, copy, egp);
    if (!changed) return NULL_EGPOBJECT;
    sendObject(s, egp, obj);
    return obj;
  });
  method("copyFrom(xeo)", "", 15, (s, [obj, from]) => {
    if (!isEgpObject(obj) || !isAllowed(s, obj.EGP)) return;
    if (!isValidEgpObject(from)) return s.throw("Invalid EGPObject");
    const copy = from.toArgs();
    copy.index = obj.index;
    const [changed, created] = create(from.ID, copy, obj.EGP);
    if (changed) sendObject(s, obj.EGP, created);
  });

  method("containsPoint(xv2)", "n", 10, (_s, [obj, point]) => {
    const [x, y] = v2(point);
    return isValidEgpObject(obj) && obj.contains(x, y) ? 1 : 0;
  });

  reg("xwl:egpobject(n)", "xeo", 5, (s, [ref, index]) => {
    const egp = resolveScreen(ref);
    if (!isAllowed(s, egp)) return NULL_EGPOBJECT;
    return hasObject(egp, index)[2] ?? NULL_EGPOBJECT;
  });
  reg("noegpobject()", "xeo", 1, () => NULL_EGPOBJECT);
  reg("toString(xeo)", "s", 1, (_s, [obj]) => String(obj ?? NULL_EGPOBJECT));
  method("toString()", "s", 1, (_s, [obj]) => String(obj ?? NULL_EGPOBJECT));

  // ---------------------------------------------------------------- Index operators
  // Fields only hold numbers and strings, other types only matter for the "wrong type" error
  const registerFieldType = (id) => {
    const zero = () => e2.createDefault(id);
    e2.defineOperator({ name: "indexget", pars: `xeo,s,${id}`, rets: id, cost: 6 }, (_s, obj, key) => {
      const indexType = EGP_ALLOWED_ARGS[key];
      if (!indexType || id !== indexType || !isEgpObject(obj)) return zero();
      const value = obj[key];
      return value === undefined || value === null ? zero() : value;
    });
    e2.defineOperator({ name: "indexset", pars: `xeo,s,${id}`, rets: "", cost: 6 }, (s, obj, key, value) => {
      const indexType = EGP_ALLOWED_ARGS[key];
      if (!indexType) return;
      if (indexType !== id) return s.throw(`EGP Object expected '${indexType}' type but got '${id}'!`);
      if (!isValidEgpObject(obj)) return s.throw("Tried to acces invalid EGP Object");
      const egp = obj.EGP;
      if (!isAllowed(s, egp)) return;
      if (obj.set(key, value)) sendObject(s, egp, obj);
    });
  };
  e2.registerCallback("postinit", () => {
    for (const { id } of e2.getTypes()) registerFieldType(id);
  });
  // ---------------------------------------------------------------- Table constructors
  for (const Cls of EGP_OBJECT_CLASSES) {
    const name = Cls.Name;
    reg(`xwl:egp${name}(n,t)`, "xeo", 10, (s, [ref, index, tbl]) => {
      const egp = resolveScreen(ref);
      if (!isAllowed(s, egp)) return NULL_EGPOBJECT;
      const converted = convertTable(tbl);
      converted.index = index;
      const [changed, obj] = create(name, converted, egp);
      if (changed) sendObject(s, egp, obj);
      return obj;
    });
  }
}
