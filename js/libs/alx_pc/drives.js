// js/libs/alx_pc/drives.js
// ALX PC: ready-made CD drives and disc types for the E2 firmware in
// samples/expression2/alx_pc/CD_Drive.txt. Nothing here is a part of Wiremod or of the drive node:
// these are only settings for them. Models, positions, angles and attachment points
// are the ones of the original dupes.

import { PART_MODELS } from "../cd/models.js";
import { toPart } from "../cd/layout.js";

const disc = (name, size, precision, iradius, color, sectors) => ({
  name,
  sectors,
  settings: { model: `models/venompapa/wirecd_${size}.mdl`, precision, iradius, color }
});

/**
 * Disc types that the firmware knows (DiskTypes in alx_pc/cd/_main_). `sectors` is how many of
 * them are really available on all stacks. They were counted in the game: a part of the
 * layout may be out of reach there, and the outermost track, which Wiremod does not count, works.
 */
export const ALX_DISC_TYPES = [
  disc("LaserDisc", "huge", 16, 16, "#c9b98a", 69),
  disc("CD", "medium", 16, 10, "#b4c0ca", 18),
  disc("Mini-CD", "small", 16, 10, "#b4c0ca", 7),
  disc("DVD", "medium", 8, 10, "#a58fd6", 65),
  disc("Mini-DVD", "small", 6, 10, "#a58fd6", 22),
  disc("HD-DVD", "medium", 4, 10, "#cf8a8a", 223),
  disc("BD", "medium", 3, 10, "#5f97e6", 400),
  disc("Mini-BD", "small", 3, 10, "#5f97e6", 115),
  disc("BDXL", "medium", 2, 10, "#4a6fe0", 862),
  disc("M-BDXL", "small", 2, 10, "#4a6fe0", 288)
];

/** The firmware formats discs with this skin as write-once ones (alx_pc/cd/wcd_fs). */
export const ALX_WRITE_ONCE_SKIN = 3;

/** The type of a disc for the firmware, or null: it only looks at the layout. */
export function findAlxDiscType({ model, precision, sectors }, getGeometry) {
  return (
    ALX_DISC_TYPES.find((type) => {
      const known = getGeometry(type.settings);
      return known.model === model && known.precision === precision && known.sectors === sectors;
    }) ?? null
  );
}

const cube = (size) => `models/hunter/blocks/cube025x${size}x025.mdl`;

function prop(label, size, pos, angles = [0, 0, 0], config = {}) {
  return { id: label, className: "prop_physics", label, config: { model: cube(size), pos, angles, ...config } };
}

function gear(y, z) {
  return {
    id: "Gear",
    className: "prop_physics",
    label: "Gear",
    config: { model: PART_MODELS.gear, pos: [-5.93, y, z], angles: [0, 0, 0] }
  };
}

function lock(y, z) {
  return {
    id: "CD Lock",
    className: "gmod_wire_cd_lock",
    label: "CD Lock",
    config: { model: PART_MODELS.lock, pos: [-5.93, y, z], angles: [0, 0, 0] }
  };
}

function ray(label, pos, track, angles = [0, 0, 0]) {
  return {
    id: label,
    className: "gmod_wire_cd_ray",
    label,
    config: { model: PART_MODELS.ray, pos, angles, range: 38, track }
  };
}

/** @param {object} stand prop that holds the other end, at the point `end` of the drive */
function hydraulic(label, reader, stand, lpos1, end, negate = false) {
  const lpos2 = toPart(stand, end).map((v) => Math.round(v * 100) / 100);
  return {
    id: label,
    className: "gmod_wire_hydraulic",
    label,
    config: {
      model: PART_MODELS.hydraulic,
      ent1: reader,
      ent2: stand.id,
      lpos1,
      lpos2,
      speed: 4,
      fixed: true,
      negate
    }
  };
}

const WITH_OUTPUT = { entityOutput: true };

const createStand = () => prop("Stand", "05", [-11.96, -41.62, 23.71], [0, 180, 270]);
// The back of the big drives
const createRear = (stand) => [
  prop("Base", "150", [0, 0, 0], [0, 0, 0], WITH_OUTPUT),
  stand,
  prop("Foot", "075", [11.87, -53.34, -11.85], [0, -90, 0])
];
const createSpindle = () => [gear(-47.4, 35.79), lock(-47.4, 41.91)];
const createLowerRay = (track) => ray("CD Ray", [-6, -38, 12], track);
const createLowerHydraulic = (stand) =>
  hydraulic("Hydraulic", "CD Ray", stand, [0, 3.91, 1.3], [-5.84, -53.42, 12.35]);

/** Drives: the frame, the disc to try them with and the constants of their firmware. */
export const ALX_DRIVES = [
  {
    name: "Mini-BD-ROM",
    disc: "Mini-BD",
    deviceName: "Wire Mini-BD-ROM Drive",
    supportedDiscs: "Mini-CD=0,Mini-DVD=0,Mini-BD=0",
    createParts() {
      const stand = prop("Stand", "05", [-0.03, 0.02, 11.94], [0, 0, 270]);
      return [
        prop("Base", "075", [0, 0, 0], [0, 0, 0], WITH_OUTPUT),
        stand,
        gear(-30.35, 12.1),
        lock(-30.35, 18.2),
        ray("CD Ray", [-6, -21, 12], 15),
        hydraulic("Hydraulic", "CD Ray", stand, [0, 3.91, 1.15], [-5.96, 0.02, 16.25], true)
      ];
    }
  },
  {
    name: "LaserDisc-CD-RW",
    disc: "LaserDisc",
    deviceName: "Wire LaserDisc-CD-RW Drive",
    supportedDiscs: "LaserDisc=1,CD=1,Mini-CD=1",
    createParts() {
      const stand = createStand();
      return [
        ...createRear(stand),
        prop("Base 2", "1", [0, 41.52, 0]),
        prop("Foot 2", "075", [-23.73, 65.24, -11.86], [0, 90, 0]),
        ...createSpindle(),
        createLowerRay(100),
        createLowerHydraulic(stand)
      ];
    }
  },
  {
    name: "BDXL-RE",
    disc: "BDXL",
    deviceName: "Wire BDXL-RE Drive",
    supportedDiscs: "CD=1,Mini-CD=1,DVD=1,Mini-DVD=1,HD-DVD=1,BD=1,Mini-BD=1,BDXL=1,M-BDXL=1",
    createParts() {
      const stand = createStand();
      const column = prop("Column", "125", [-0.01, 5.82, 23.76], [0, 0, 270]);
      return [
        ...createRear(stand),
        prop("Foot 2", "075", [-23.71, 17.77, -11.86], [0, 90, 0]),
        column,
        prop("Top", "125", [-11.89, 5.77, 82.99], [0, 180, 180], WITH_OUTPUT),
        ...createSpindle(),
        createLowerRay(34),
        ray("CD Ray 2", [-5.89, -37.23, 70.99], 34, [0, 180, 180]),
        createLowerHydraulic(stand),
        hydraulic("Hydraulic 2", "CD Ray 2", column, [0, 3.91, 0.14], [-5.95, 17.68, 69.09])
      ];
    }
  }
];

/** Record of the Constant Value with what the firmware has to know about a drive, empty for one of the user. */
export function createAlxValue({ deviceName = "", supportedDiscs = "" } = {}) {
  const values = [
    { name: "Device_Name", type: "s", value: deviceName },
    // Without spaces: the firmware splits the text at the commas and does not trim it
    { name: "SupportedDiscs", type: "s", value: supportedDiscs }
  ];
  return { id: "Constant Value", className: "gmod_wire_value", label: "Constant Value", config: { values } };
}

/**
 * The firmware makes the Length of the lower ray longer and of the upper one shorter
 * when they move outwards. Does the Negate setting of a hydraulic fit that?
 */
export function isAlxNegateWrong(layout, hydraulic) {
  const isUpper = layout.rays.findIndex((ray) => ray.id === hydraulic.config.ent1) === 1;
  return (layout.pullsOutwards(hydraulic) !== isUpper) !== Boolean(hydraulic.config.negate);
}

/**
 * How to wire the ports of CD_Drive.txt to the parts of a drive.
 * @param {object|null} value record of the Constant Value in the drive
 * @returns {{ port: string, target: string, output?: boolean, warning?: string }[]}
 */
export function getAlxWiring(layout, value) {
  const { gear: wheel, lock: holder, hydraulics } = layout;
  const getLabel = (part) => (part ? layout.getLabel(part) : "-");
  const rays = layout.rays.slice(0, 2);
  const suffix = (i) => (i ? "Up" : "");
  const getConstant = (port, note) => {
    if (value?.config.values.some(({ name }) => name === port)) return `${layout.getLabel(value)}: ${port}`;
    return `Constant Value: ${note}`;
  };
  const rows = rays.flatMap((part, i) => [
    { port: `DriveBase${suffix(i)}`, target: `${getLabel(layout.getBase(part))}: Entity` },
    { port: `Reader${suffix(i)}`, target: `${getLabel(part)}: Wirelink` },
    { port: `ReaderPos${suffix(i)}`, target: `${getLabel(part)}: LocalPos` }
  ]);
  if (rays.length) rows.push({ port: "MaxPos", target: "This drive: MaxPos" });
  if (wheel) rows.push({ port: "Wheel", target: `${getLabel(wheel)}: Entity` });
  if (holder) {
    rows.push({ port: "Holder", target: `${getLabel(holder)}: Wirelink` });
    rows.push({ port: "Locked", target: `${getLabel(holder)}: Locked` });
  }
  rays.forEach((part, i) => {
    const spring = layout.getHydraulic(part);
    if (!spring) return;
    rows.push({ port: `DefLength${suffix(i)}`, target: `${getLabel(spring)}: HomeLength` });
    rows.push({
      port: `Length${suffix(i)}`,
      target: `${getLabel(spring)}: Length`,
      output: true,
      warning: isAlxNegateWrong(layout, spring) ? "switch Negate" : ""
    });
  });
  if (hydraulics.length) rows.push({ port: "UseHydraulics", target: getConstant("UseHydraulics", "1 to move the rays with hydraulics") });
  rows.push({ port: "PlugSocket", target: "Socket: Wirelink" }, { port: "InA", target: "Socket: A" });
  rows.push({ port: "Device_Name", target: getConstant("Device_Name", "name of the drive") });
  rows.push({ port: "SupportedDiscs", target: getConstant("SupportedDiscs", "discs that it takes") });
  return rows;
}
