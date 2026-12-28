// js/expression2/core/easings.js
// Port of easings.lua: easeInSine(X) and so on, math.ease of the game. The formulas are those
// of https://easings.net.

import { registerFunction } from "./init.js";

const { PI, cos, sin, sqrt } = Math;
const BACK = 1.70158;
const BACK_IN_OUT = BACK * 1.525;

/** The bounce at the end of the way. */
function bounce(x) {
  const [k, d] = [7.5625, 2.75];
  if (x < 1 / d) return k * x * x;
  if (x < 2 / d) return k * (x - 1.5 / d) ** 2 + 0.75;
  if (x < 2.5 / d) return k * (x - 2.25 / d) ** 2 + 0.9375;
  return k * (x - 2.625 / d) ** 2 + 0.984375;
}

/** x^power as [in, out, in and out] */
const power = (n) => [
  (x) => x ** n,
  (x) => 1 - (1 - x) ** n,
  (x) => (x < 0.5 ? 2 ** (n - 1) * x ** n : 1 - (-2 * x + 2) ** n / 2)
];

/** The formulas of the exponential ones are not exactly 0 and 1 at the ends. */
const withEnds = (ease) => (x) => (x === 0 || x === 1 ? x : ease(x));

const EASINGS = Object.freeze({
  Sine: [(x) => 1 - cos((x * PI) / 2), (x) => sin((x * PI) / 2), (x) => -(cos(PI * x) - 1) / 2],
  Quad: power(2),
  Cubic: power(3),
  Quart: power(4),
  Quint: power(5),
  Expo: [
    (x) => (x === 0 ? 0 : 2 ** (10 * x - 10)),
    (x) => (x === 1 ? 1 : 1 - 2 ** (-10 * x)),
    withEnds((x) => (x < 0.5 ? 2 ** (20 * x - 10) / 2 : (2 - 2 ** (-20 * x + 10)) / 2))
  ],
  Circ: [
    (x) => 1 - sqrt(1 - x ** 2),
    (x) => sqrt(1 - (x - 1) ** 2),
    (x) => (x < 0.5 ? (1 - sqrt(1 - (2 * x) ** 2)) / 2 : (sqrt(1 - (-2 * x + 2) ** 2) + 1) / 2)
  ],
  Back: [
    (x) => (BACK + 1) * x ** 3 - BACK * x ** 2,
    (x) => 1 + (BACK + 1) * (x - 1) ** 3 + BACK * (x - 1) ** 2,
    (x) =>
      x < 0.5
        ? ((2 * x) ** 2 * ((BACK_IN_OUT + 1) * 2 * x - BACK_IN_OUT)) / 2
        : ((2 * x - 2) ** 2 * ((BACK_IN_OUT + 1) * (x * 2 - 2) + BACK_IN_OUT) + 2) / 2
  ],
  Elastic: [
    withEnds((x) => -(2 ** (10 * x - 10)) * sin((x * 10 - 10.75) * ((2 * PI) / 3))),
    withEnds((x) => 2 ** (-10 * x) * sin((x * 10 - 0.75) * ((2 * PI) / 3)) + 1),
    withEnds((x) => {
      const wave = sin((20 * x - 11.125) * ((2 * PI) / 4.5));
      return x < 0.5 ? -(2 ** (20 * x - 10) * wave) / 2 : (2 ** (-20 * x + 10) * wave) / 2 + 1;
    })
  ],
  Bounce: [
    (x) => 1 - bounce(1 - x),
    bounce,
    (x) => (x < 0.5 ? (1 - bounce(1 - 2 * x)) / 2 : (1 + bounce(2 * x - 1)) / 2)
  ]
});

export function registerEasings(registry) {
  for (const [name, eases] of Object.entries(EASINGS)) {
    ["In", "Out", "InOut"].forEach((direction, i) => {
      registerFunction(registry, `ease${direction}${name}(n)`, (_state, [x]) => eases[i](x), 12, "n");
    });
  }
}
