// js/ui/editor/starfall/signatures.js
// Which function of Starfall is called at the cursor, and which one of its arguments is written now. In the brackets of the function of a hook: what it gets.

import { readNames } from "./completion.js";
import { findCall, findValueType, replaceSelf } from "./lua_context.js";

const toEntry = ({ name, self, isMethod, params }) => ({
  kind: "function", name, self, isMethod, text: "", ret: "", returns: [], isHere: true, limit: "", realm: "shared",
  args: params.split(",").map((param) => param.trim()).filter(Boolean).map((param) => (param === "..." ? { name: "", type: "...", text: "" } : { name: param, type: "", text: "" }))
});

/** The functions that the call at the cursor can mean, see the one of E2 for its options and results: expression2/signatures.js. */
export function findSignatures({ code, position, reference, includes = null }) {
  const call = findCall(code, position);
  if (!call) return null;
  const { name, sign, isHook, args, start, nameStart } = call;
  const list = () => {
    if (isHook) return reference.hooks.filter((entry) => entry.name === name);
    const { own, included, self: table, known } = readNames(code, start, reference, includes), owner = replaceSelf(call.owner, table), self = owner.replace(/\s+/g, "");
    const user = [...own, ...included].filter((item) => item.name === name && (sign ? item.self === self : !item.self));
    if (user.length) return user.map(toEntry);
    const isFunction = (entry) => entry.kind === "function" && entry.name === name;
    if (sign !== ":") return (reference.members.get(self) ?? []).filter(isFunction);
    const type = findValueType(owner, known), methods = type ? reference.getMethods(type).filter(isFunction) : [];
    if (methods.length || type === "table") return methods;
    const all = reference.methods.filter(isFunction), fitting = all.filter((entry) => type && reference.getTypes(entry.self).includes(type));
    return fitting.length ? fitting : all;
  };
  const found = list(), here = found.filter(({ isHere }) => isHere), entries = here.length ? here : found;
  if (!entries.length) return null;
  const items = entries.map((entry) => {
    const isOpen = entry.args.at(-1)?.type.startsWith("..."), active = isOpen ? Math.min(args.length, entry.args.length - 1) : args.length;
    return { entry, active: active < entry.args.length ? active : -1 };
  });
  return { start, nameStart, items };
}
