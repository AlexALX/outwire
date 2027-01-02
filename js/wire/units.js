// js/wire/units.js
// WireLib.UnitConv: units of speed, length and weight.

const UNITS_IN_INCH = Object.freeze({
  u: 1 / 0.75,
  mm: 25.4,
  cm: 2.54,
  dm: 0.254,
  m: 0.0254,
  km: 0.0000254,
  in: 1,
  ft: 1 / 12,
  yd: 1 / 36,
  mi: 1 / 63360,
  nmi: 127 / 9260000
});
const SECONDS = Object.freeze({ s: 1, m: 60, h: 3600 });

/** How many of a unit are in the natural one: an inch per second, an inch, a kilogram. */
const UNIT_TABLES = Object.freeze([
  {
    ...Object.fromEntries(
      Object.entries(UNITS_IN_INCH).flatMap(([unit, count]) =>
        Object.entries(SECONDS).map(([time, seconds]) => [`${unit}/${time}`, seconds * count])
      )
    ),
    mph: 3600 / 63360,
    knots: (3600 * 127) / 9260000,
    mach: 0.0254 / 295
  },
  UNITS_IN_INCH,
  { g: 1000, kg: 1, t: 0.001, oz: 1 / 0.028349523125, lb: 1 / 0.45359237 }
]);

const WEIGHTS = UNIT_TABLES[2];
const INCHES_IN_SOURCE_UNIT = 0.75; // also of speeds, weights are kilograms in the game too

const findUnitTable = (...units) =>
  UNIT_TABLES.find((table) => units.every((unit) => Object.hasOwn(table, unit)));
const getScale = (table) => (table === WEIGHTS ? 1 : INCHES_IN_SOURCE_UNIT);

/** WireLib.ToUnit(): a length, speed or weight of the game in this unit, null: there is no such unit. */
export function toUnit(unit, value) {
  const table = findUnitTable(unit);
  return table ? value * getScale(table) * table[unit] : null;
}

/** WireLib.FromUnit(): the other way round. */
export function fromUnit(unit, value) {
  const table = findUnitTable(unit);
  return table ? value / getScale(table) / table[unit] : null;
}

/** WireLib.ConvertUnit(): how many of the second unit are in the first one, null: they do not fit together. */
export function convertUnit(from, to) {
  const table = findUnitTable(from, to);
  return table ? table[to] / table[from] : null;
}
