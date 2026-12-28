// js/libs/cd/models.js
// Models that CD drives are built of: their size and solid shape in local axes.

/** Models of the parts that are not plain props. */
export const PART_MODELS = Object.freeze({
  gear: "models/props_phx/gears/spur9.mdl",
  lock: "models/venompapa/wirecdlock.mdl",
  ray: "models/jaanus/wiretool/wiretool_range.mdl",
  hydraulic: "models/beer/wiremod/hydraulic_mini.mdl"
});

/** Height of the gear: a CD Lock stands on top of it. */
export const GEAR_HEIGHT = 6.1;

// "PHX" cubes 0.25 x N x 0.25. The origin is not in the middle of the model:
// length along Y and the distance from the origin to the far -Y side.
const CUBE = 11.8625;
const CUBES = [
  ["05", 23.725, 11.8625],
  ["075", 35.5875, 35.5875],
  ["1", 47.45, 23.725],
  ["125", 59.3125, 47.45],
  ["150", 71.175, 53.38125]
];

/** Props offered for the frame of a drive. */
export const PROP_MODELS = CUBES.map(([name, size, back]) => ({
  model: `models/hunter/blocks/cube025x${name}x025.mdl`,
  label: `cube025x${name}x025`,
  mass: 50,
  collider: {
    type: "box",
    min: [-CUBE, -back, 0],
    max: [0, size - back, CUBE]
  }
}));

const ROUND_MODELS = [
  {
    model: PART_MODELS.gear,
    label: "spur9",
    mass: 200,
    collider: { type: "ring", radius: 7.3, hole: 0, z0: 0, z1: GEAR_HEIGHT }
  },
  {
    model: PART_MODELS.lock,
    label: "wirecdlock",
    mass: 50,
    collider: { type: "ring", radius: 6.45, hole: 0, z0: 0, z1: 5.4 }
  }
];

const BY_MODEL = new Map([...PROP_MODELS, ...ROUND_MODELS].map((m) => [m.model, m]));

/** @returns {{ model: string, label: string, mass: number, collider: object|null }} */
export function getPartModel(model) {
  const path = String(model ?? "").trim();
  return BY_MODEL.get(path) ?? {
    model: path,
    label: path.split("/").pop().replace(/\.mdl$/i, ""),
    mass: 10,
    collider: null
  };
}

/** Bounding box of a collider in local axes. */
export function getColliderBounds(collider) {
  if (!collider) return null;
  if (collider.type === "box") return { min: [...collider.min], max: [...collider.max] };
  const { radius, z0, z1 } = collider;
  return { min: [-radius, -radius, z0], max: [radius, radius, z1] };
}
