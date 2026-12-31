// A wheel round the X axis, its face towards +X: tyre, alloy and brake disc.

import { WHEEL_RADIUS as R } from '../drive/car.js';
import { block, plane, rounded, slab, turned } from './carShapes.js';

export const TYRE = { half: 0.094, rim: 0.222 };
const SPOKES = 5;
const face = plane([0, 0, 0], [0, 1, 0], [0, 0, 1]);
const around = (n, make, from = 0) => Array.from({ length: n }, (_, i) => {
  const angle = from + i * 2 * Math.PI / n, c = Math.cos(angle), s = Math.sin(angle);
  return make((a, b, h) => face(a * c - b * s, a * s + b * c, h)); // a runs out from the hub
});

export function wheelParts() {
  const { half, rim } = TYRE, wall = [[rim, -0.084], [rim + 0.012, -0.093], [0.262, -half - 0.004], [0.29, -half - 0.002], [R - 0.022, -half + 0.006], [R - 0.008, -half + 0.014], [R - 0.0015, -half + 0.026]];
  const grooves = [-0.042, 0, 0.042].flatMap(x => [[R, x - 0.007], [R - 0.007, x - 0.005], [R - 0.007, x + 0.005], [R, x + 0.007]]);
  const dish = r => 0.05 + 0.028 * ((r - 0.05) / 0.16) ** 1.5; // how far out a spoke's front is
  const spoke = way => at => slab((a, b, h) => at(a, b, dish(Math.max(0.05, a)) + h), rounded([[0.045, way * 0.004], [0.13, way * 0.016 - 0.0115], [0.214, way * 0.036 - 0.014], [0.214, way * 0.036 + 0.014], [0.13, way * 0.016 + 0.0115], [0.045, way * 0.004 + 0.014 * way]], 0.004, 2), -0.024, 0, 0.003);
  return {
    tyre: [
      turned(face, [...wall, ...grooves, ...wall.map(([r, x]) => [r, -x]).reverse()], 44),
      turned(face, [[0, -0.088], [rim, -0.088]], 20), // closed behind
    ],
    rim: [
      turned(face, [[rim - 0.004, 0.083], [rim + 0.004, 0.0905], [rim - 0.003, 0.0935], [rim - 0.009, 0.089], [rim - 0.012, 0.07], [rim - 0.02, 0.05], [rim - 0.022, -0.06]], 44),
      turned(face, [[0.05, 0.02], [0.05, 0.05], [0.044, 0.058], [0.031, 0.06], [0.029, 0.066], [0.024, 0.069], [0, 0.07]], 20),
      ...around(SPOKES, spoke(1)), ...around(SPOKES, spoke(-1)),
      ...around(4, at => turned((a, b, h) => at(a + 0.038, b, h), [[0.007, 0.05], [0.007, 0.064], [0.005, 0.067], [0, 0.067]], 6), 0.6),
    ],
    disc: [turned(face, [[0.132, -0.012], [0.132, 0.01], [0.13, 0.012], [0.078, 0.012], [0.076, 0.016], [0.07, 0.03], [0, 0.03]], 32)],
    // Doesn't turn with the wheel
    caliper: [block([[-0.02, 0.05, 0.075], [0.034, 0.05, 0.075], [0.034, 0.06, 0.14], [-0.02, 0.06, 0.14], [-0.02, -0.05, 0.075], [0.034, -0.05, 0.075], [0.034, -0.06, 0.14], [-0.02, -0.06, 0.14]])],
  };
}
