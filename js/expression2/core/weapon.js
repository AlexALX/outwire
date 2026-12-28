// js/expression2/core/weapon.js
// The events of weapon.lua. Our world has no weapons, but chips made for the game have to compile.

export function registerWeaponEvents(registry) {
  registry.__e2.registerEvent("weaponPickup", [
    { name: "Weapon", type: "e" },
    { name: "Owner", type: "e" }
  ]);
  registry.__e2.registerEvent("weaponSwitched", [
    { name: "Player", type: "e" },
    { name: "OldWeapon", type: "e" },
    { name: "NewWeapon", type: "e" }
  ]);
}
