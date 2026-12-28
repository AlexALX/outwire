// js/expression2/core/damage.js
// The type and the event of damage.lua. Nothing does damage in our world, but chips made for the
// game have to compile.

export function registerDamageEvents(registry) {
  registry.__e2.registerType("damage", "xdm");
  registry.__e2.registerEvent("entityDamage", [
    { name: "Victim", type: "e" },
    { name: "Damage", type: "xdm" }
  ]);
}
