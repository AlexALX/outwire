import { registerFunction, registerMethod, registerOperator } from "./init.js";
import { toE2Array } from "../../wire/wirelib.js";

function isE2Function(val) {
  if (!val) return false;
  if (typeof val === "function") return true;
  return typeof val === "object" && typeof val.fn === "function";
}

function splitTypeSignature(sig) {
  const str = String(sig || "");
  const out = [];
  let i = 0;
  while (i < str.length) {
    if (str[i] === "x" && i + 2 < str.length) {
      out.push(str.slice(i, i + 3));
      i += 3;
    } else {
      out.push(str[i]);
      i += 1;
    }
  }
  return out;
}

function functionToString(fnVal) {
  if (!isE2Function(fnVal)) return "function(null)";
  if (typeof fnVal === "object") {
    if (typeof fnVal.name === "string" && fnVal.name) {
      return `function(${fnVal.name})`;
    }
    if (typeof fnVal.sig === "string" && fnVal.sig) {
      return `function(${fnVal.sig})`;
    }
  }
  return "function";
}

export function registerFunctionsCore(registry) {
  const e2 = registry?.__e2;
  if (e2?.registerType) {
    e2.registerType("function", "f", null, (v) => !isE2Function(v));
  }

  // Operator is (needed for assert(!!T2[5, function]) and similar checks)
  registerOperator(registry, "is", "f", "n", (_state, fnVal) => (isE2Function(fnVal) ? 1 : 0), 1);

  // Methods and functions of the function type
  registerMethod(registry, "function", "getParameterTypes()", (_state, args) => {
    const fnVal = args?.[0];
    if (!fnVal || typeof fnVal !== "object") return [];
    const sig = fnVal.arg_sig ?? fnVal.argSig ?? "";
    return toE2Array(splitTypeSignature(sig));
  }, 5, "r");

  registerMethod(registry, "function", "getReturnType()", (_state, args) => {
    const fnVal = args?.[0];
    if (!fnVal || typeof fnVal !== "object") return "";
    return String(fnVal.ret ?? fnVal.returnType ?? "");
  }, 1, "s");

  registerFunction(registry, "toString(f)", (_state, args) => functionToString(args?.[0]), 1, "s");
  registerMethod(registry, "function", "toString()", (_state, args) => functionToString(args?.[0]), 1, "s");
}