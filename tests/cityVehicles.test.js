import { describe, expect, it } from 'vitest';
import { CARS } from '../src/render/city/furniture.js';
import { hongkong } from '../src/render/city/looks/hongkong.js';
import { tokyo } from '../src/render/city/looks/tokyo.js';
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

// What is in sight from one side: the part in each cell, or -1. axis: along which one looks
const CELL = 0.02, WIDE = 330, HIGH = 140, NEARBY = 3;
function seenFrom({ position: p, part }, axis, way) {
  const parts = new Int8Array(WIDE * HIGH).fill(-1), depth = new Float32Array(WIDE * HIGH).fill(-Infinity), across = axis ? 0 : 2;
  for (let n = 0; n < p.length; n += 9) {
    const [a, b, c] = [0, 3, 6].map(k => [p[n + k + across] / CELL + WIDE / 2, p[n + k + 1] / CELL + 4, p[n + k + axis] * way]), all = [a, b, c], area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(area) < 1e-9) continue;
    const [left, low] = [0, 1].map(k => Math.ceil(Math.min(...all.map(v => v[k])))), [right, high] = [0, 1].map(k => Math.floor(Math.max(...all.map(v => v[k]))));
    for (let y = low; y <= high; y++) for (let x = left; x <= right; x++) {
      const s = ((b[0] - x) * (c[1] - y) - (c[0] - x) * (b[1] - y)) / area, t = ((c[0] - x) * (a[1] - y) - (a[0] - x) * (c[1] - y)) / area, z = s * a[2] + t * b[2] + (1 - s - t) * c[2], at = y * WIDE + x;
      if (s >= 0 && t >= 0 && s + t <= 1 && z > depth[at]) { depth[at] = z; parts[at] = part[n / 3]; }
    }
  }
  return parts;
}
// How much of a part lies further than a few cells from the same part in another picture
function strays(one, other, id) {
  let all = 0, far = 0;
  one.forEach((v, at) => {
    if (v !== id) return;
    all++;
    for (let y = -NEARBY; y <= NEARBY; y++) for (let x = -NEARBY; x <= NEARBY; x++) if (other[at + y * WIDE + x] === id) return;
    far++;
  });
  return far / Math.max(all, 1);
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

describe.each([...Object.keys(CARS).map(kind => [kind, kind]), ['taxi', 'tallTaxi']])('the shape of a %s (%s)', (kind, shape) => {
  const { length, width } = CARS[kind], near = shapeOf(kind, shape), far = shapeOf(kind, shape, true);
  const size = ({ position }) => [0, 1, 2].map(k => { const list = position.filter((_, n) => n % 3 === k); return [list.reduce((a, b) => Math.min(a, b)), list.reduce((a, b) => Math.max(a, b))]; });

  it('is finite, fits its place and stands on the ground', () => {
    for (const one of [near, far]) {
      expect([one.position, one.normal, one.mark].every(list => list.every(Number.isFinite))).toBe(true);
      const [, [low], [back, front]] = size(one);
      expect(low).toBeCloseTo(0, 2);
      expect(front - back).toBeLessThanOrEqual(length + 0.05);
      expect(front - back).toBeGreaterThan(length - 0.2);
      const paint = one.position.filter((_, n) => one.part[Math.floor(n / 3)] === PART.paint && n % 3 === 0 && one.position[n + 1] < 0.9);
      expect(paint.reduce((most, x) => Math.max(most, x), 0)).toBeLessThanOrEqual(width / 2 + 0.03);
    }
  });

  it('keeps its size when it is drawn with fewer corners', () => {
    expect(far.part.length).toBeLessThan(near.part.length / 3);
    size(near).forEach((range, k) => range.forEach((v, n) => expect(Math.abs(v - size(far)[k][n])).toBeLessThan(0.035)));
  });

  it('has the same outlines when it is drawn with fewer corners', () => {
    for (const [axis, way] of [[0, 1], [2, -1], [2, 1]]) {
      const [full, less] = [near, far].map(one => seenFrom(one, axis, way));
      for (const [id, most] of [[PART.glass, 0.035], [PART.paint, 0.055]]) expect(Math.max(strays(full, less, id), strays(less, full, id)), `part ${id} from ${axis} ${way}`).toBeLessThan(most);
    }
    // and so has the strip along its side
    const strip = one => seenFrom(one, 0, 1).slice(Math.round(0.62 / CELL + 4) * WIDE).slice(0, WIDE).filter(v => v === PART.dark).length;
    expect(Math.abs(strip(near) - strip(far))).toBeLessThan(26); // half a metre
  });

  it('shows its plate from behind and from in front', () => {
    for (const one of [near, far]) for (const way of [-1, 1]) expect(seenFrom(one, 2, way).filter(v => v === PART.plate).length * CELL ** 2, `from ${way}`).toBeGreaterThan(0.33 * 0.165 * 0.8);
  });

  it('has lamps at both ends for the traffic to light', () => {
    for (const [id, way] of [[PART.front, 1], [PART.back, -1]]) {
      const lamps = near.position.filter((_, n) => near.part[Math.floor(n / 3)] === id), ahead = lamps.filter((_, n) => n % 3 === 2);
      expect(ahead.every(z => z * way > length / 2 - 0.35)).toBe(true);
    }
  });
});

describe('what is written on them', () => {
  // See the top of hongkongSigns.js for what these mean there.
  it('has nothing in Hong Kong that stands for funerals, bad omens or protest', () => {
    const { names, signs } = hongkong.vehicles;
    expect([...names, ...signs].map(({ text, small, drawing }) => [text, small, drawing].join(' ')).filter(all => /船|舟|燈籠|鶴|貓頭鷹|傘|遮|雨衣|boat|ferry|ship|lantern|crane|owl|umbrella|raincoat/i.test(all))).toEqual([]);
  });

  it('names only firms that the looks invent, and points at one that is there', () => {
    for (const { vehicles } of [tokyo, hongkong]) {
      const known = Object.values(vehicles.coats).flat().map(coat => coat.name ?? 0);
      expect(Math.max(...known)).toBeLessThanOrEqual(vehicles.names.length);
      expect(vehicles.names.length).toBeLessThan(6); // see dress in vehicles.js
      const words = JSON.stringify(vehicles).toLowerCase();
      for (const real of ['toyota', 'nissan', 'honda', 'mazda', 'suzuki', 'daihatsu', 'subaru', 'mitsubishi', 'isuzu', 'yamato', 'ヤマト', '佐川', 'sagawa', '日本交通', '日の丸', '国際自動車', '帝都', 'dhl', 'fedex', 'ups"', '順豐', 'gogovan', 'lalamove']) expect(words).not.toContain(real);
    }
  });
});
