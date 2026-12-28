// js/expression2/core/bone.js
// The type of bone.lua. Our world has no ragdolls, but chips can have variables of this type.

export function registerBoneType(registry) {
  registry.__e2.registerType("bone", "b");
}
