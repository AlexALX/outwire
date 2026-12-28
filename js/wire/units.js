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

/** The table that has all of these units, undefined if there is none. */
export const findUnitTable = (...units) =>
  UNIT_TABLES.find((table) => units.every((unit) => Object.hasOwn(table, unit)));
