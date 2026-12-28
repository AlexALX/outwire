import { registerFunction } from "./init.js";

export function registerConsoleCore(registry) {
  const { convars } = registry.world;
  registerFunction(registry, "concmd(s)", () => 0, 5, "n");
  registerFunction(registry, "convar(s)", (_state, args) => {
    const name = Array.isArray(args) ? args[0] : args;
    if (!convars?.has(name)) return "";
    return convars.getString(name);
  }, 5, "s");
  registerFunction(registry, "convarnum(s)", (_state, args) => {
    const name = Array.isArray(args) ? args[0] : args;
    if (!convars?.has(name)) return 0;
    return convars.getNumber(name);
  }, 5, "n");

  registerFunction(registry, "maxOfType(s)", (_state, args) => {
    const typename = Array.isArray(args) ? args[0] : args;
    return typename === "wire_holograms" ? 0 : 0;
  }, 5, "n");

  registerFunction(registry, "playerDamage()", () => 0, 5, "n");
}