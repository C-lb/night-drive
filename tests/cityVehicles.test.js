import { describe, expect, it } from 'vitest';
import { CARS } from '../src/render/city/furniture.js';
import { PART, shapeOf } from '../src/render/city/vehicles.js';

// Every triangle of a shape: its part, middle, area and the way it faces
function trianglesOf(kind) {
  const { position, part } = shapeOf(kind), list = [];
  for (let n = 0; n < position.length; n += 9) {
    const [a, b, c] = [0, 3, 6].map(k => position.slice(n + k, n + k + 3)), u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
    const cross = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], size = Math.hypot(...cross);
    if (size > 1e-9) list.push({ part: part[n / 3], middle: a.map((v, k) => (v + b[k] + c[k]) / 3), area: size / 2, facing: cross.map(v => v / size) });
  }
  return list;
}

describe.each(Object.keys(CARS))('a parked %s', kind => {
  const all = trianglesOf(kind), { length, width } = CARS[kind];

  it('has glass all round that faces outwards', () => {
    const glass = all.filter(t => t.part === PART.glass), mid = [0, 1, 2].map(k => glass.reduce((s, t) => s + t.middle[k] * t.area, 0) / glass.reduce((s, t) => s + t.area, 0));
    const out = glass.filter(({ middle, facing }) => facing.reduce((s, v, k) => s + v * (middle[k] - mid[k]), 0) > 0), sum = list => list.reduce((s, t) => s + t.area, 0);
    expect(sum(out)).toBeGreaterThan(2);
    expect(sum(out)).toBeCloseTo(sum(glass), 6);
  });

  // Straight down, and in from each side: the first thing met has to face the eye.
  it('has no surface that can be seen through from outside', () => {
    const { position, part } = shapeOf(kind), wrong = [];
    const cast = (origin, dir) => {
      let best = Infinity, face = 0, of;
      for (let n = 0; n < position.length; n += 9) {
        const [a, b, c] = [0, 3, 6].map(k => position.slice(n + k, n + k + 3)), e1 = b.map((v, k) => v - a[k]), e2 = c.map((v, k) => v - a[k]);
        const x = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], d = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
        const h = x(dir, e2), det = d(e1, h); if (Math.abs(det) < 1e-10) continue;
        const s = origin.map((v, k) => v - a[k]), u = d(s, h) / det; if (u < 0 || u > 1) continue;
        const q = x(s, e1), v = d(dir, q) / det; if (v < 0 || u + v > 1) continue;
        const t = d(e2, q) / det; if (t > 0 && t < best - 1e-6) { best = t; face = det > 0 ? 1 : -1; of = Object.keys(PART)[part[n / 3]]; }
      }
      return { met: best < Infinity, front: face > 0, of };
    };
    for (let a = -0.43; a <= 0.43; a += 0.0617) for (let b = -0.4; b <= 0.4; b += 0.1613) {
      const rays = [[[b * width * 0.9, 9, a * length], [0, -1, 0]]];
      for (const y of [0.55, 0.8, 1.0, 1.25]) for (const s of [-1, 1]) rays.push([[s * 9, y, a * length], [-s, 0, 0]], [[b * width * 0.8, y, s * 9], [0, 0, -s]]);
      for (const [from, dir] of rays) { const hit = cast(from, dir); if (hit.met && !hit.front) wrong.push(`${hit.of} from ${from.map(v => v.toFixed(2))} towards ${dir}`); }
    }
    expect(wrong.slice(0, 6)).toEqual([]);
  });
});
