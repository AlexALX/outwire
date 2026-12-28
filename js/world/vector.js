// js/world/vector.js
// Vectors of three numbers as in the game, and those of two and four numbers that Wiremod adds.

export function makeVec(x = 0, y = 0, z = 0) {
  return { __type: "vector", x: Number(x), y: Number(y), z: Number(z) };
}

export function makeVec2(x = 0, y = 0) {
  return { __type: "vector2", x: Number(x), y: Number(y) };
}

export function makeVec4(x = 0, y = 0, z = 0, w = 0) {
  return { __type: "vector4", x: Number(x), y: Number(y), z: Number(z), w: Number(w) };
}

export const isVec = (value) => value?.__type === "vector";
export const isVec2 = (value) => value?.__type === "vector2";
export const isVec4 = (value) => value?.__type === "vector4";
