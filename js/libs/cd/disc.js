// js/libs/cd/disc.js
// How data lies on a CD Disk: tracks, sectors and stacks as computed by
// ENT:Setup() in lua/entities/gmod_wire_cd_disk.lua.

/** The value of 2 * pi that Wiremod uses; sector numbers depend on it. */
export const TAU = 2 * 3.1415926;
export const BYTES_PER_BLOCK = 512;

/** Models offered by the CD Disk tool. Radii are in units. */
export const DISC_MODELS = [
  { model: "models/venompapa/wirecd_small.mdl", label: "Small", radius: 20.5 },
  { model: "models/venompapa/wirecd_medium.mdl", label: "Medium", radius: 35 },
  { model: "models/venompapa/wirecd_large.mdl", label: "Large", radius: 68 },
  { model: "models/venompapa/wirecd_huge.mdl", label: "Huge", radius: 104 }
];

/** Defaults of the CD Disk tool. Skins are not drawn, a disc has a colour of its own. */
export const DISC_DEFAULTS = Object.freeze({
  model: DISC_MODELS[1].model,
  precision: 4,
  iradius: 10,
  skin: 0,
  color: "#b4c0ca"
});

// Along the axis: the bounding box, and the surface that a beam hits
export const DISC_BOX_Z = Object.freeze([0.8, 3.2]);
export const DISC_SURFACE_Z = Object.freeze([1, 3]);
// Radius of the hole. The CD Lock, which stands in it, is as large.
export const DISC_HOLE = 6.5;

export const DISC_SKINS = 9; // of the standard models

export function getDiscModel(model) {
  return DISC_MODELS.find((m) => m.model === model) ?? DISC_MODELS[1];
}

/** Tool settings brought into the limits of ENT:Setup(). */
export function normalizeDiscSettings(settings = {}) {
  const precision = Number(settings.precision ?? DISC_DEFAULTS.precision);
  const iradius = Number(settings.iradius ?? DISC_DEFAULTS.iradius);
  const skin = Math.trunc(Number(settings.skin ?? DISC_DEFAULTS.skin));
  const color = String(settings.color ?? "");
  return {
    model: getDiscModel(settings.model).model,
    precision: Math.floor(Math.max(1, Math.min(64, precision || 1))),
    iradius: Math.max(0, iradius || 0),
    skin: Math.max(0, Math.min(DISC_SKINS - 1, skin || 0)),
    color: /^#[0-9a-f]{6}$/i.test(color) ? color : DISC_DEFAULTS.color
  };
}

/** Sectors on one track; the last one is shorter than the others. */
export function sectorsOnTrack(track) {
  return Math.floor(TAU * track) + 1;
}

/** Radii between which a track has a surface: the hole and the edge of the disc cut it. */
export function getTrackEdges({ precision, radius }, track) {
  return [Math.max(track * precision, DISC_HOLE), Math.min((track + 1) * precision, radius)];
}

/** Everything ENT:Setup() computes from the size of the model and two settings. */
export function getDiscGeometry(settings) {
  const { model, precision, iradius } = normalizeDiscSettings(settings);
  const { radius } = getDiscModel(model);
  const [minZ, maxZ] = DISC_BOX_Z;
  const stacks = Math.max(1, Math.floor((maxZ - minZ) / precision) + 1);
  const tracks = Math.floor(radius / precision);
  const firstTrack = Math.floor(iradius / precision);

  const trackSectors = new Map(); // track -> number of its first sector
  let sectors = 0;
  for (let track = firstTrack; track < tracks; track += 1) {
    trackSectors.set(track, sectors);
    sectors += sectorsOnTrack(track);
  }
  return {
    model,
    radius,
    precision,
    iradius,
    stacks,
    tracks,
    firstTrack,
    // Tracks a beam can stand on. Wiremod also counts the ones inside of the hole. The
    // outermost one may be outside of `tracks`, because the CD Ray does not check the
    // upper limit.
    firstUsable: Math.max(1, firstTrack, Math.floor(DISC_HOLE / precision)),
    lastUsable: Math.ceil(radius / precision) - 1,
    trackSectors,
    sectors,
    size: sectors * BYTES_PER_BLOCK,
    volume: sectors * stacks,
    stackStartHeight: -minZ
  };
}

/** Text shown over the disc in the game (ENT:ShowOutput). */
export function getDiscSummary(geometry) {
  const { size, tracks, sectors, stacks } = geometry;
  return (
    `Effective size (per stack): ${size} bytes (${Math.floor(size / 1024)} kb)\n` +
    `Tracks: ${tracks}\nSectors: ${sectors}\nStacks: ${stacks}`
  );
}

/** Raw position under a beam that hits the disc at `lpos` (disc axes). */
export function getRawPosition(geometry, lpos) {
  return {
    radius: Math.hypot(lpos[0], lpos[1]),
    angle: (3.1415926 + Math.atan2(lpos[0], lpos[1])) % TAU,
    height: lpos[2] - geometry.stackStartHeight
  };
}

/** Sector, track and stack of a raw position, or null outside of the data area. */
export function getSector(geometry, { radius, angle, height }) {
  const { precision, stacks, firstTrack } = geometry;
  const track = Math.floor(radius / precision);
  const sector = Math.floor(angle * track);
  const stack = stacks === 1 ? 0 : Math.floor(height / precision);
  if (track < firstTrack || stack < 0 || stack >= stacks || sector < 0) return null;
  return { sector, track, stack };
}

/**
 * Stacks that a beam from below or from above can hit, and the number of sectors in each.
 * @returns {{ stacks: number[], sectors: number }}
 */
export function getReachableSectors(geometry) {
  const { precision, firstUsable, lastUsable, stackStartHeight } = geometry;
  let sectors = 0;
  for (let track = firstUsable; track <= lastUsable; track += 1) sectors += sectorsOnTrack(track);
  const radius = firstUsable * precision;
  const spots = DISC_SURFACE_Z.map((z) =>
    getSector(geometry, { radius, angle: 0, height: z - stackStartHeight })
  );
  const stacks = [...new Set(spots.filter(Boolean).map((spot) => spot.stack))];
  return { sectors, stacks };
}

export const sectorKey = (sector, track, stack) => `${sector}.${track}.${stack}`;

/** Copy of a data block without the empty end. */
function trimBlock(block) {
  let end = block.length;
  while (end > 0 && !block[end - 1]) end -= 1;
  return Array.from({ length: end }, (_, i) => Number(block[i]) || 0);
}

/** Is anything but zeros written on a disc? */
export const hasDiscData = (memory) => Array.from(memory.values()).some((block) => block.some(Boolean));

/** Map of sectors <-> plain object for JSON (DiskMemory and DiskData in the dupe). */
export function packSectors(memory) {
  return Object.fromEntries(Array.from(memory, ([key, block]) => [key, trimBlock(block)]));
}

export function unpackSectors(sectors) {
  const memory = new Map();
  for (const [key, block] of Object.entries(sectors ?? {})) {
    if (!/^\d+\.\d+\.\d+$/.test(key) || !Array.isArray(block)) continue;
    memory.set(key, trimBlock(block.slice(0, BYTES_PER_BLOCK)));
  }
  return memory;
}
